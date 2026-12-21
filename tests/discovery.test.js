const test = require('node:test');
const assert = require('node:assert/strict');
const { discover } = require('../src/services/discovery');

function scan(ids, projectId = '7') {
  const request = { context:{ accountId:'actor', cloudId:'demo', extension:{ issue:{ id:'1' } } }, payload:{ projectId } };
  const jira = { requireEdit() {}, issue: async id => ({ id, key:'X-'+id, projectId:'7', project:'Test', summary:id==='5'?'Other':'AI project' }) };
  const store = { get: async key => ({
    'contextintake:policy:1': { version:1, conditions:{ maxRetentionDays:90 } },
    'contextintake:dependencies:1:0': { targetIssueId:'2' },
    'contextintake:policy:3': { version:1 }
  })[key] };
  return discover(request, jira, store, async (query, variables) => {
    assert.match(query,/first: 25/);
    assert.equal(variables.spaceAri,'ari:cloud:jira:demo:project/7');
    return { ok:true, json:async () => ids ? { data:{ jiraSpaceWorkItems:{ edges:ids.map(id => ({
      node:{ id:'ari:cloud:jira:demo:issue/'+id }
    })) } } } : { errors:[{}] } };
  });
}

test('only matching, unregistered Graph work items are suggested',async () => {
  const result = await scan(['1','2','3','4','5']);
  assert.deepEqual(result.candidates,[{ key:'X-4',summary:'AI project' }]);
  assert.deepEqual(await scan([]),{ scanned:0,candidates:[] });
});
test('Graph errors and unknown spaces do not return speculative results',async () => {
  await assert.rejects(scan(null),/complete results/);
  await assert.rejects(scan([], '8'),/available space/);
});
