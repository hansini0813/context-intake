const test = require('node:test');
const assert = require('node:assert/strict');
const { answer } = require('../src/services/assistant');

function fixture() {
  const policy = { policyId:'1', version:2, conditions:{ maxRetentionDays:30 },
    history:[{version:1,limit:90},{version:2,limit:30,reason:'Minimize logs'}],
    reviews:[{ id:'1-2-2', targetIssueId:'2', version:2, status:'PENDING',
      declared:90, classification:'NEWLY_AFFECTED', marker:'private-marker' }] };
  const db = new Map([['contextintake:policy:1', policy],['notice:1-2-2',{state:'POSTED'}]]);
  [90,7,null,60].forEach((value,index) => db.set('contextintake:dependencies:1:'+index,{
    targetIssueId:String(index+2), declaredRetentionDays:value, lifecycleStage:index?'DEVELOPMENT':'RELEASED'
  }));
  const jira = { async issue(key) {
    const id = key.replace('ABC-','');
    if (id === jira.hidden) throw Error('secret');
    return { id, self: jira.self, key:'ABC-'+id, summary:'Project '+id, assignee:'Owner '+id };
  }, postNotice: () => assert.fail('write') };
  const store = { get: async key => db.get(key), sources: async () => ['1'], set: () => assert.fail('write') };
  const ask = (kind,input={},ctx={accountId:'viewer'}) => answer(kind,{issueKey:'ABC-1',...input},ctx,jira,store);
  return { db, jira, ask };
}

test('live history, pending review and receipt without private fields',async () => {
  const { ask } = fixture();
  const result = await ask('status');
  const [policy] = result.policies;
  assert.equal(policy.previous.maximumDays,90);
  assert.equal(policy.current.reason,'Minimize logs');
  assert.equal(policy.projects[0].reviews[0].status,'PENDING');
  assert.equal(policy.projects[0].reviews[0].comment,'POSTED');
  assert.doesNotMatch(JSON.stringify(result),/private-marker/);
});

test('preview uses the existing engine and leaves records unchanged',async () => {
  const { ask, db } = fixture();
  db.get('contextintake:policy:1').conditions.maxRetentionDays = 90;
  const before = structuredClone(db);
  const result = await ask('preview',{limit:30,method:'publish',confirm:true});
  assert.deepEqual(result.policies[0].projects.map(p => p.classification),
    ['NEWLY_AFFECTED','UNAFFECTED','INSUFFICIENT_DATA','NEWLY_AFFECTED']);
  assert.equal((await ask('preview',{limit:0})).policies[0].proposedDays,0);
  assert.deepEqual(db,before);
});

test('rejects invalid keys, spoofed identity, invalid limits and unsupported actions',async () => {
  const { ask } = fixture();
  for (const issueKey of ['BADKEY','../ABC-1',12,null]) assert.equal((await ask('status',{issueKey})).ok,false);
  for (const limit of [null,'',-1,1.2,{},3651]) assert.equal((await ask('preview',{limit})).ok,false);
  assert.equal((await ask('status',{accountId:'fake'},{})).ok,false);
  assert.equal((await ask('publish')).ok,false);
});

test('obligations include only the selected project and fail closed for hidden sources',async () => {
  const { ask, jira } = fixture();
  const result = await ask('obligations',{issueKey:'ABC-2'});
  assert.equal(result.policies[0].projects.length,1);
  assert.equal(result.policies[0].projects[0].lifecycle,'RELEASED');
  jira.hidden = '1';
  assert.equal((await ask('obligations',{issueKey:'ABC-2'})).ok,false);
  assert.equal((await ask('status')).ok,false);
});

test('inaccessible targets never include owner, key or review',async () => {
  const { ask, jira } = fixture();
  jira.hidden = '2';
  const result = await ask('status');
  assert.deepEqual(result.policies[0].projects[0],{classification:'UNAVAILABLE'});
  assert.doesNotMatch(JSON.stringify(result),/ABC-2|Owner 2|PENDING|secret/);
});

test('Forge function principal authorizes reads, simulated payload context cannot', async () => {
  const { ask } = fixture();
  const principal = { accountId:'viewer' };
  assert.equal((await ask('status',{}, {principal})).ok,true);
  assert.equal((await ask('status',{context:{principal}}, {})).ok,false);
});

test('Jira supplies the current tenant for all Rovo links and missing origins fail closed', async () => {
  const { ask, jira } = fixture();
  for (const site of ['north-test','south-test']) {
    jira.self = 'https://' + site + '.atlassian.net/rest/api/3/issue/1';
    const result = await ask('status',{siteUrl:'https://other.example'});
    assert.equal(result.issue.url,'https://' + site + '.atlassian.net/browse/ABC-1');
    assert.equal(result.policies[0].projects[0].url,'https://' + site + '.atlassian.net/browse/ABC-2');
  }
  jira.self = 'https://fake.atlassian.net.example/issue/1';
  assert.equal((await ask('status')).issue.url,undefined);
});
