const { InputError, days, declaration, impact } = require('../domain/impact');
const { exclusive, snapshot, publish, deliver, transition, history, policyKey, noticeKey } = require('./workflow');
const capacity = 20;

// Slots are contiguous and never deleted. Read in order so two writers
// registering the same target must compete for the same first free slot.
async function loadSlots(store, prefix) {
  const records = [];
  for (let index = 0; index < capacity; index++) {
    const record = await store.get(prefix + index);
    if (record === undefined) break;
    records.push(record);
  }
  return records;
}

async function create(store, key, value) {
  try {
    await store.set(key, value, { keyPolicy: 'FAIL_IF_EXISTS' });
  } catch {
    throw new InputError('Could not save. Storage may be busy or another user saved first. Refresh and retry.');
  }
}

// Inject both boundaries so tests exercise the actual authorization and
// persistence paths without requiring a Forge runtime or a Jira account.
async function run(method, request, jira, store) {
  const { context, payload = {} } = request;
  const actor = context.accountId;
  const id = context.extension?.issue?.id;
  if (!actor || !/^\d+$/.test(id) || !payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new InputError('Reopen this panel on a Jira issue.');
  }
  const source = await jira.issue(String(id));
  if (source.id !== String(id)) throw new InputError('Refresh the source issue.');
  const linked = [];
  if (method === 'getPolicyPanel' && store.sources) {
    for (const policyId of await store.sources(source.id)) {
      let origin;
      try { origin = await jira.issue(policyId); } catch { continue; }
      if (origin.id !== policyId) continue;
      const parent = await store.get(policyKey(policyId));
      if (parent) linked.push({ origin, version: parent.version, limit: parent.conditions.maxRetentionDays,
        reviews: (parent.reviews || []).filter(r => r.targetIssueId === source.id) });
    }
  }
  if (['acknowledge','resolve'].includes(method)) {
    const originId = payload.policyId;
    if (typeof originId !== 'string' || !/^\d+$/.test(originId) || (await jira.issue(originId)).id !== originId) {
      throw new InputError('Policy unavailable.');
    }
    await jira.requireEdit(source.id);
    return exclusive(store, 'lock:' + originId, async () => {
      const parent = await store.get(policyKey(originId));
      if (!parent) throw new InputError('Policy unavailable.');
      return transition(method, parent, source, payload, actor, store,
        await loadSlots(store, 'contextintake:dependencies:' + originId + ':'));
    });
  }
  const execute = () => onSource(method, payload, actor, source, jira, store, linked);
  if (['publish','registerDependency'].includes(method) && store.transact) {
    return exclusive(store, 'lock:' + source.id, execute);
  }
  return execute();
}

async function onSource(method, payload, actor, source, jira, store, linked) {
  const key = 'contextintake:policy:' + source.id;
  const prefix = 'contextintake:dependencies:' + source.id + ':';
  const now = new Date().toISOString();
  if (method === 'initializePolicy') {
    await jira.requireEdit(source.id);
    await create(store, key, {
      schemaVersion: 1, policyId: source.id, title: 'AI log retention policy', version: 1,
      conditions: { maxRetentionDays: days(payload.limit) },
      createdBy: actor, createdAt: now, updatedAt: now
    });
    return 'Baseline recorded.';
  }
  const policy = await store.get(key);
  if (!policy) {
    if (method === 'getPolicyPanel') return { source, capacity, linked };
    throw new InputError('Record a baseline first.');
  }

  if (method === 'lookupIssue' || method === 'registerDependency') {
    await jira.requireEdit(source.id);
    if (typeof payload.key !== 'string' || !/^[A-Z][A-Z0-9_]{0,254}-[1-9]\d{0,18}$/i.test(payload.key.trim())) {
      throw new InputError('Enter a Jira issue key such as TEAM-123.');
    }
    const target = await jira.issue(payload.key.trim().toUpperCase());
    if (target.id === source.id) throw new InputError('Choose a different issue from the policy.');
    await jira.requireEdit(target.id);
    if (method === 'lookupIssue') return target;
    if (target.id !== payload.confirmedId) throw new InputError('Check the issue again before saving.');
    const record = { policyId: source.id, targetIssueId: target.id,
      confirmedPolicyVersion: policy.version, registeredBy: actor, registeredAt: now,
      ...declaration(payload.days, payload.stage) };
    const records = await loadSlots(store, prefix);
    const index = records.findIndex(item => item.targetIssueId === target.id);
    if (index >= 0) {
      await store.set(prefix + index, record);
      return 'Project updated.';
    }
    if (records.length >= capacity) throw new InputError('All 20 project slots are in use.');
    await create(store, prefix + records.length, record);
    return 'Project registered.';
  }

  if (method === 'deliver') {
    await jira.requireEdit(source.id);
    const review = policy.reviews?.find(r => r.id === payload.reviewId);
    if (!review || (await jira.issue(review.targetIssueId)).id !== review.targetIssueId) throw new InputError('Review unavailable.');
    return deliver(review, jira, store, payload.retry === true);
  }
  if (method === 'publish') await jira.requireEdit(source.id);
  const proposed = ['previewImpact','publish'].includes(method) ? days(payload.limit) : null;
  const baseline = policy.conditions.maxRetentionDays;
  const records = await loadSlots(store, prefix);
  const rows = [];
  // Bound parallel Jira calls. Never serialize a stored record or identify
  // a target until Jira has returned it for the current viewer.
  for (let i = 0; i < records.length; i += 4) {
    rows.push(...await Promise.all(records.slice(i, i + 4).map(async record => {
      let target;
      try {
        target = await jira.issue(record.targetIssueId);
        if (target.id !== record.targetIssueId) throw new Error();
      } catch (error) {
        return { classification: 'UNAVAILABLE', reason: error instanceof InputError ? error.message : 'Issue unavailable.' };
      }
      const { declaredRetentionDays, lifecycleStage } = record;
      return { target, declaredRetentionDays, lifecycleStage,
        ...(proposed === null ? {} : impact(baseline, proposed, declaredRetentionDays, lifecycleStage)) };
    })));
  }
  const token = proposed !== null && rows.every(r => r.target) ? snapshot(policy, records, proposed) : null;
  if (method === 'publish') return publish(policy, { proposed, rows, baseline, token }, payload, actor, store);
  const reviews = await Promise.all((policy.reviews || []).flatMap(review => {
    const target = rows.find(row => row.target?.id === review.targetIssueId)?.target;
    if (!target) return [];
    return [Promise.resolve(store.get(noticeKey(review.id))).then(notice => ({ ...review, target, notice: notice || { state: 'PENDING' } }))];
  }));
  return { source, capacity, linked, history: history(policy), reviews, token,
    title: policy.title, version: policy.version, baseline, proposed, rows };
}
module.exports = { run };
