const { test } = require('node:test');
const assert = require('node:assert/strict');
const { run } = require('../src/services/policy');

async function setup() {
  const db = new Map();
  const comments = [];
  const store = {
    async get(key) { return structuredClone(db.get(key)); },
    async set(key, value, options) {
      if (options && db.has(key)) throw Error('busy');
      if (store.breakReceipt && value.state === 'POSTED') throw Error('receipt');
      db.set(key, structuredClone(value));
    },
    delete: key => db.delete(key),
    sources: id => [...db.values()].filter(v => v.targetIssueId === id).map(v => v.policyId),
    transact() {
      const writes = [];
      return {
        set(k,v) { writes.push([k,v]); return this; },
        async execute() { for (const args of writes) await store.set(...args); }
      };
    }
  };
  const jira = {
    async issue(ref) {
      const id = ref.replace('AI-', '');
      if (id === jira.hidden) throw Error('hidden');
      return { id, key: 'AI-' + id, assignee: 'Unassigned' };
    },
    requireEdit(id) { if (jira.denied === id) throw Error('denied'); },
    postNotice(id, body) {
      if (jira.failed === id) return { state: 'FAILED' };
      comments.push({ id, body });
      if (jira.timeout === id) throw Error('timeout');
      return { state: 'POSTED', commentId: String(comments.length) };
    },
    findNotice(id, marker) { return comments.find(c => c.id === id && c.body.includes(marker))?.id; }
  };
  const call = (method, payload = {}, id = '1') => run(method, {
    context: { accountId: 'owner', extension: { issue: { id } } }, payload
  }, jira, store);
  const save = (id, days) => call('registerDependency',{ key: 'AI-' + id, confirmedId: id, stage:'DEVELOPMENT', days });
  await call('initializePolicy',{ limit:90 });
  for (const [i,d] of [60,90,7,null].entries()) await save(String(i+2),d);
  const proposal = async (limit = 30) => ({ limit, token:(await call('previewImpact',{limit})).token, confirm:true, reason:'private reason' });
  const publish = async limit => call('publish',await proposal(limit));
  return { call, save, proposal, publish, comments, jira, store };
}

test('one concurrent publication wins, preserves v1 and excludes finance', async () => {
  const { call, proposal } = await setup();
  const input = await proposal();
  const results = await Promise.allSettled([call('publish',input),call('publish',input)]);
  assert.equal(results.filter(r => r.status === 'fulfilled').length,1);
  await assert.rejects(call('publish',input),/Stale/);
  const panel = await call('getPolicyPanel');
  assert.deepEqual(panel.history.map(h => [h.version,h.limit]),[[1,90],[2,30]]);
  assert.deepEqual(panel.reviews.map(r => r.targetIssueId),['2','3','5']);
  assert.match(panel.reviews[2].instruction,/Clarification/);
});

test('changed declarations, unchanged maximum and missing reason block publication',async () => {
  const { call, proposal, publish, save } = await setup();
  await assert.rejects(publish(90),/different/);
  const input = await proposal();
  await assert.rejects(call('publish',{...input,reason:' '}),/reason/);
  await save('2',45);
  await assert.rejects(call('publish',input),/Stale/);
  assert.equal((await call('getPolicyPanel')).version,1);
});

test('existing open conflicts and resolved conflicts generate no repeated obligations',async () => {
  const { publish } = await setup();
  await publish();
  assert.deepEqual((await publish(20)).notices,[]);
  assert.deepEqual((await publish(100)).notices,[]);
});

test('partial failure, retry and ambiguous delivery reconciliation',async () => {
  const { publish, call, jira, comments } = await setup();
  const { notices } = await publish();
  jira.failed = '3';
  jira.timeout = '5';
  for (const reviewId of notices) await call('deliver',{reviewId});
  const states = async () => (await call('getPolicyPanel')).reviews.map(r => r.notice.state);
  assert.deepEqual(await states(),['POSTED','FAILED','DELIVERY_UNCERTAIN']);
  jira.failed = null;
  for (const reviewId of notices) await call('deliver',{reviewId,retry:true});
  assert.deepEqual(await states(),['POSTED','POSTED','POSTED']);
  assert.deepEqual(comments.map(c => c.id).sort(),['2','3','5']);
  assert.ok(comments.every(c => !c.body.includes('private reason')));
});

test('lost receipt survives refresh without a second comment',async () => {
  const { publish, call, store, comments } = await setup();
  const reviewId = (await publish()).notices[0];
  store.breakReceipt = true;
  await assert.rejects(call('deliver',{reviewId}),/receipt/);
  store.breakReceipt = false;
  await call('deliver',{reviewId,retry:true});
  assert.equal(comments.length,1);
  assert.equal((await call('getPolicyPanel')).reviews[0].notice.state,'POSTED');
});

test('only authorized target editors can acknowledge and resolve with a valid declaration',async () => {
  const { publish, call, jira } = await setup();
  const params = { policyId:'1',reviewId:(await publish()).notices[0],days:30,notes:'Reduced retention' };
  const run = (method, extra={}) => call(method,{...params,...extra},'2');
  await assert.rejects(run('resolve'));
  jira.denied = '2';
  await assert.rejects(run('acknowledge'),/denied/);
  jira.denied = null;
  await run('acknowledge');
  assert.equal((await run('getPolicyPanel')).linked[0].reviews[0].status,'ACKNOWLEDGED');
  await assert.rejects(run('resolve',{days:31}));
  await assert.rejects(run('resolve',{notes:''}));
  await run('resolve');
  const panel = await call('getPolicyPanel');
  assert.equal(panel.reviews[0].status,'RESOLVED');
  assert.equal(panel.rows[0].declaredRetentionDays,30);
  assert.equal(panel.reviews[0].declared,60);
  await assert.rejects(run('resolve'));
});

test('source and target access fail closed',async () => {
  const { publish, call, jira, proposal } = await setup();
  jira.denied = '1';
  await assert.rejects(publish(),/denied/);
  jira.denied = null;
  const input = await proposal();
  jira.hidden = '2';
  await assert.rejects(call('publish',input));
  jira.hidden = null;
  await publish();
  jira.hidden = '2';
  assert.equal((await call('getPolicyPanel')).reviews.length,2);
  jira.hidden = '1';
  assert.deepEqual((await call('getPolicyPanel',{},'2')).linked,[]);
});

test('fresh installation initializes an arbitrary policy independently of other installations', async () => {
  const site = () => {
    const db = new Map();
    const store = { get:k => db.get(k), set:(k,v) => db.set(k,v), sources:async () => [] };
    const jira = { issue:async id => ({ id, key:'TEAMX-937' }), requireEdit() {} };
    return (method,payload) => run(method, { context:{accountId:'new-editor',extension:{issue:{id:'54321'}}},payload },jira,store);
  };
  const first = site();
  const second = site();
  assert.equal((await first('getPolicyPanel')).version,undefined);
  await first('initializePolicy',{limit:90});
  assert.equal((await first('getPolicyPanel')).baseline,90);
  assert.equal((await second('getPolicyPanel')).version,undefined);
});
