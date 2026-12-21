const { randomUUID, createHash } = require('node:crypto');
const { InputError, days } = require('../domain/impact');
const fail = message => { throw new InputError(message); };
const timestamp = () => new Date().toISOString();
const policyKey = id => 'contextintake:policy:' + id;
const noticeKey = id => 'notice:' + id;

// Serialize writes per policy, including Phase 1 declaration edits. The lease
// exceeds the interactive invocation lifetime. A crashed writer leaves a
// temporary busy response rather than allowing another stale write.
async function exclusive(store, key, work) {
  try {
    await store.set(key, true, { keyPolicy: 'FAIL_IF_EXISTS', ttl: { value: 2, unit: 'MINUTES' } });
  } catch {
    fail('Another update or a storage error prevented saving. Refresh and retry.');
  }
  try { return await work(); }
  finally { await store.delete(key); }
}

function snapshot(policy, records, proposed) {
  // KVS may return object properties in a different order between reads.
  const values = records.map(r => [r.targetIssueId, r.declaredRetentionDays, r.lifecycleStage, r.registeredAt]);
  return createHash('sha256').update(JSON.stringify([policy.policyId, policy.version, proposed, values])).digest('hex');
}

function note(text) {
  if (typeof text !== 'string' || !text.trim() || text.length > 500) fail('Enter a reason or note of 1–500 characters.');
  return text.trim();
}

function history(policy) {
  return policy.history || [{ version: 1, policyId: policy.policyId, limit: policy.conditions.maxRetentionDays,
    author: policy.createdBy, publishedAt: policy.createdAt, reason: 'Initial baseline' }];
}

function action(row) {
  if (row.classification === 'INSUFFICIENT_DATA') return 'Clarification requested. Confirm the retention requirement.';
  return { RELEASED: 'Operational review required.', DEVELOPMENT: 'Implementation review required.',
    PLANNING: 'Architecture review required.' }[row.lifecycleStage];
}

async function publish(policy, preview, payload, actor, store) {
  const { proposed, rows, baseline } = preview;
  if (payload.confirm !== true || !preview.token || preview.token !== payload.token) fail('Stale or incomplete preview. Preview again.');
  if (proposed === baseline) fail('Choose a different maximum.');
  const version = policy.version + 1;
  const policyId = policy.policyId;
  const publishedAt = timestamp();
  const revision = { version, policyId, previousLimit: baseline, limit: proposed,
    author: actor, publishedAt, reason: note(payload.reason) };
  const reviews = policy.reviews || [];
  const added = [];
  for (const row of rows) {
    if (!['NEWLY_AFFECTED','EXISTING_CONFLICT','INSUFFICIENT_DATA'].includes(row.classification)) continue;
    const targetIssueId = row.target.id;
    const instruction = action(row);
    if (row.classification !== 'NEWLY_AFFECTED' && reviews.some(r =>
      r.targetIssueId === targetIssueId && r.status !== 'RESOLVED' && r.instruction === instruction)) continue;
    added.push({ id: [policyId, version, targetIssueId].join('-'), policyId, version, targetIssueId,
      instruction, classification: row.classification, declared: row.declaredRetentionDays,
      limit: proposed, reason: row.reason, recommendedAction: row.recommendedAction,
      status: 'PENDING', createdAt: publishedAt, marker: 'CI-' + randomUUID() });
  }
  const updated = { ...policy, version, updatedAt: publishedAt, conditions: { maxRetentionDays: proposed },
    history: [...history(policy), revision], reviews: [...reviews, ...added] };
  // Commit the new baseline, audit entry and all obligations together.
  // The separate notice keys are updated independently by delivery workers.
  if (Buffer.byteLength(JSON.stringify(updated)) > 200000) fail('Policy history is full. Contact the app administrator.');
  await store.transact().set(policyKey(policyId), updated)
    .set('revision:' + policyId + ':' + version, revision).execute();
  return { published: version, notices: added.map(r => r.id) };
}

async function deliver(review, jira, store, retry) {
  const key = noticeKey(review.id);
  return exclusive(store, 'claim:' + review.id, async () => {
    const prior = await store.get(key);
    if (prior?.state === 'POSTED' || review.status === 'RESOLVED') return 'No notice needed.';
    if (prior) {
      const commentId = await jira.findNotice(review.targetIssueId, review.marker);
      if (commentId) {
        await store.set(key, { state: 'POSTED', commentId });
        return 'Existing comment verified.';
      }
      if (!retry) return 'Check delivery before retrying.';
    }
    // Persist ambiguity BEFORE the POST. A timeout, crash or failed final
    // storage write must never turn a potentially posted notice into PENDING.
    await store.set(key, { state: 'DELIVERY_UNCERTAIN' });
    let outcome;
    try {
      outcome = await jira.postNotice(review.targetIssueId,
        'A referenced governance decision changed. ' + review.instruction +
        ' Open View app actions → ContextIntake on this work item to review and respond. ' + review.marker);
    } catch (error) {
      if (!(error instanceof InputError)) return 'Delivery uncertain. Check comments.';
      outcome = { state: 'FAILED' };
    }
    await store.set(key, outcome);
    return outcome.state === 'POSTED' ? 'Comment posted.' : 'Check the notice status.';
  });
}

async function transition(method, policy, target, payload, actor, store, slots) {
  const review = policy.reviews?.find(r => r.id === payload.reviewId && r.targetIssueId === target.id);
  if (!review) fail('Review unavailable.');
  if (method === 'acknowledge' && review.status === 'PENDING') {
    Object.assign(review, { status: 'ACKNOWLEDGED', acknowledgedBy: actor, acknowledgedAt: timestamp() });
    await store.set(policyKey(policy.policyId), policy);
    return 'Acknowledged. This does not certify compliance.';
  }
  if (method !== 'resolve' || review.status !== 'ACKNOWLEDGED') fail('Refresh to check the review state.');
  const value = days(payload.days);
  if (value > policy.conditions.maxRetentionDays) fail('Above the current limit. Keep the review open.');
  const index = slots.findIndex(s => s.targetIssueId === target.id);
  if (index < 0) fail('Dependency unavailable.');
  const resolvedAt = timestamp();
  Object.assign(review, { status: 'RESOLVED', notes: note(payload.notes), resolvedBy: actor, resolvedAt, value });
  const updated = { ...slots[index], registeredBy: actor, registeredAt: resolvedAt,
    confirmedPolicyVersion: policy.version, declaredRetentionDays: value };
  await store.transact().set(policyKey(policy.policyId), policy)
    .set('contextintake:dependencies:' + policy.policyId + ':' + index, updated).execute();
  return 'Review resolved and declaration updated.';
}

module.exports = { exclusive, snapshot, publish, deliver, transition, history, policyKey, noticeKey };
