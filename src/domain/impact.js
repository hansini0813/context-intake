// Only explicitly unknown requirements may be null. In particular Number('')
// would silently turn a missing baseline into a strict zero-day policy.
class InputError extends Error {}
function days(value) {
  if (typeof value === 'string' && /^[0-9]{1,4}$/.test(value)) value = Number(value);
  if (!Number.isInteger(value) || value < 0 || value > 3650) {
    throw new InputError('Enter whole days from 0 to 3650.');
  }
  return value;
}

const advice = new Map([
  ['PLANNING', 'Review the proposed architecture.'],
  ['DEVELOPMENT', 'Assess the implementation change before further work.'],
  ['RELEASED', 'Request an operational review.']
]);

function declaration(value, lifecycleStage) {
  if (!advice.has(lifecycleStage)) throw new InputError('Choose a lifecycle stage.');
  return { declaredRetentionDays: value === null ? null : days(value), lifecycleStage };
}

function impact(current, proposed, value, stage) {
  const currentLimit = days(current);
  const proposedLimit = days(proposed);
  const { declaredRetentionDays: required } = declaration(value, stage);
  const result = (classification, reason, recommendedAction) => ({
    classification, reason, recommendedAction, currentLimit, proposedLimit,
    declaredRetentionDays: required,
    excessDays: required === null ? null : Math.max(0, required - proposedLimit)
  });
  if (required === null) return result('INSUFFICIENT_DATA', 'Retention is unknown.', 'Ask the owner to clarify retention.');
  const existing = required > currentLimit;
  if (required > proposedLimit) {
    return result(existing ? 'EXISTING_CONFLICT' : 'NEWLY_AFFECTED',
      (existing ? 'Already over baseline. ' : 'Within baseline. ') +
      'Over the proposal by ' + (required - proposedLimit) + ' days.', advice.get(stage));
  }
  return existing
    ? result('RESOLVED_CONFLICT', 'Over baseline but within the proposal.', 'Confirm the change before closing any review.')
    : result('UNAFFECTED', 'Within both limits.', 'No retention change suggested.');
}
module.exports = { InputError, days, declaration, impact };
