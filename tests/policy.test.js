const test = require('node:test');
const assert = require('node:assert/strict');
const { impact, days } = require('../src/domain/impact');
const { run } = require('../src/services/policy');

for (const [current, proposed, value, expected] of [
  [90,30,60,'NEWLY_AFFECTED'], [90,30,90,'NEWLY_AFFECTED'],
  [90,30,7,'UNAFFECTED'], [90,30,30,'UNAFFECTED'],
  [90,30,120,'EXISTING_CONFLICT'], [30,90,60,'RESOLVED_CONFLICT'],
  [90,30,null,'INSUFFICIENT_DATA'], [90,30,0,'UNAFFECTED'], [90,90,60,'UNAFFECTED']
]) {
  test([current, proposed, String(value), expected].join(' / '), () => {
    const evaluate = () => impact(current, proposed, value, 'RELEASED');
    assert.equal(evaluate().classification, expected);
    assert.deepEqual(evaluate(), evaluate());
    if (expected === 'NEWLY_AFFECTED') assert.match(evaluate().recommendedAction, /operational review/);
  });
}

test('strict validation preserves zero', () => {
  for (const value of ['', ' ', false, null, undefined, -1, NaN, 1.5, '3d', '1e2', '3.0', 3651]) {
    assert.throws(() => days(value));
  }
  assert.equal(days('0'), 0);
  assert.throws(() => impact(0, 0, null, 'OTHER'));
});

function fixture() {
  const db = new Map();
  const store = {
    get: key => structuredClone(db.get(key)),
    set(key, value, options) {
      if (options?.keyPolicy === 'FAIL_IF_EXISTS' && db.has(key)) throw Error();
      db.set(key, structuredClone(value));
    }
  };
  const jira = {
    issue(ref) {
      const id = ref.replace('APP-', '');
      if (id === jira.hidden) throw Error('private');
      return { id, key: 'APP-' + id };
    },
    requireEdit(id) { if (id === jira.denied) throw Error('denied'); }
  };
  const context = { accountId: 'actor', extension: { issue: { id: '1' } } };
  const call = (method, payload) => run(method, { context, payload }, jira, store);
  const init = () => call('initializePolicy', { limit: 90 });
  const save = (id, value) => call('registerDependency', {
    key: 'APP-' + id, confirmedId: id, days: value, stage: 'DEVELOPMENT', accountId: 'fake'
  });
  return { db, store, jira, init, save, call };
}

test('source and target authorization, self-reference and key validation', async () => {
  const { jira, init, save, db, call } = fixture();
  jira.denied = '1';
  await assert.rejects(init, /denied/);
  assert.equal(db.size, 0);
  jira.denied = '2';
  await init();
  await assert.rejects(init, /save/);
  await assert.rejects(save('2', 7), /denied/);
  await assert.rejects(save('1', 7), /different/);
  await assert.rejects(call('lookupIssue', { key: '../' }), /Jira issue key/);
  jira.denied = '1';
  await assert.rejects(save('3', 7), /denied/);
  assert.equal(db.size, 1);
});

test('updates preserve hidden records and previews never write', async () => {
  const { init, save, db, store, jira, call } = fixture();
  await init();
  await save('2', 60);
  await save('3', 90);
  jira.hidden = '2';
  await assert.rejects(save('2', 0));
  await save('3', 0);
  assert.equal(db.size, 3);
  assert.equal([...db.values()][2].registeredBy, 'actor');
  store.set = () => assert.fail('unexpected write');
  jira.requireEdit = () => assert.fail('unexpected edit');
  const preview = () => call('previewImpact', { limit: 30 });
  const result = await preview();
  assert.deepEqual(result.rows[0], { classification: 'UNAVAILABLE', reason: 'Issue unavailable.' });
  assert.equal(result.rows[1].declaredRetentionDays, 0);
  jira.hidden = undefined;
  assert.equal((await preview()).rows[0].classification, 'NEWLY_AFFECTED');
  assert.equal((await call('getPolicyPanel')).baseline, 90);
});

test('concurrent inserts cannot overwrite or duplicate, updates work at capacity', async () => {
  const { init, save, call } = fixture();
  await init();
  const attempts = await Promise.allSettled([save('2', null), save('2', 5)]);
  assert.equal(attempts.filter(item => item.status === 'fulfilled').length, 1);
  for (let i = 3; i <= 21; i++) await save(String(i), 1);
  await assert.rejects(save('22', 3), /20 project/);
  await save('2', null);
  assert.equal((await call('getPolicyPanel')).rows.length, 20);
});
