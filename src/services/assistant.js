const { run } = require('./policy');
const { days, impact } = require('../domain/impact');

// Only Jira's authenticated response can supply the installation origin.
// If Jira supplies a gateway URL instead, return the key without a broken link.
function reference(issue) {
  const result = { key: issue.key, summary: issue.summary, assignee: issue.assignee };
  if (typeof issue.self === 'string' && URL.canParse(issue.self)) {
    const base = new URL(issue.self);
    if (base.protocol === 'https:' && base.hostname.endsWith('.atlassian.net') && !base.port) {
      result.url = new URL('/browse/' + encodeURIComponent(issue.key), base.origin).href;
    }
  }
  return result;
}

function revision(entry) {
  if (!entry) return null;
  return { version: entry.version, maximumDays: entry.limit, reason: entry.reason, date: entry.publishedAt };
}

function reviewInfo(review) {
  return { version: review.version, status: review.status, request: review.instruction,
    classificationAtPublication: review.classification, declaredDaysAtPublication: review.declared,
    limitAtPublication: review.limit, comment: review.notice.state };
}

async function answer(kind, payload, context, jira, store) {
  const denied = { ok: false, error: 'Unable to verify access or load Jira and ContextIntake data. Do not infer details.' };
  // Forge function context wraps the invoking user in principal. Some
  // action runtimes supply accountId directly. Neither comes from payload.
  const accountId = context?.principal?.accountId ?? context?.accountId;
  if (typeof accountId !== 'string' || !accountId.trim()) return denied;
  if (!['status','preview','obligations'].includes(kind) || !payload || Array.isArray(payload) ||
      typeof payload.issueKey !== 'string' || !/^[a-z][a-z0-9_]{0,254}-[1-9]\d{0,18}$/i.test(payload.issueKey.trim())) {
    return { ok: false, error: 'Provide a valid Jira issue key such as TEAM-123.' };
  }
  let limit;
  if (kind === 'preview') {
    try { limit = days(payload.limit); }
    catch { return { ok: false, error: 'Provide a proposed maximum of 0–3650 whole days.' }; }
  }
  try {
    const issue = await jira.issue(payload.issueKey.trim().toUpperCase());
    // Reuse panel authorization, with no mutation capabilities passed through.
    // Each source and target is resolved again as the invoking Jira user.
    const read = id => run(kind === 'preview' ? 'previewImpact' : 'getPolicyPanel', {
      context: { accountId, extension: { issue: { id } } },
      payload: kind === 'preview' ? { limit } : {}
    }, { issue: jira.issue }, { get: store.get });

    const result = { ok: true, kind, issue: reference(issue), policies: [] };
    const ids = kind === 'obligations' ? await store.sources(issue.id) : [issue.id];
    for (const id of ids) {
      let panel;
      try { panel = await read(id); }
      catch {
        if (kind !== 'obligations') return denied;
        result.incomplete = true;
        continue;
      }
      if (!panel.version) continue;
      const previous = panel.history.at(-2);
      const projects = [];
      for (const row of panel.rows) {
        if (kind === 'obligations' && row.target?.id !== issue.id) continue;
        if (!row.target) {
          projects.push({ classification: 'UNAVAILABLE' });
          continue;
        }
        const reviews = panel.reviews.filter(r => r.targetIssueId === row.target.id).map(reviewInfo);
        // A resolved project's present declaration can differ from the one
        // that originally triggered a review. Keep both explicitly labeled.
        const assessment = kind === 'preview' ? row : impact(previous?.limit ?? panel.baseline,
          panel.baseline, row.declaredRetentionDays, row.lifecycleStage);
        projects.push({ ...reference(row.target), lifecycle: row.lifecycleStage,
          declaredDays: row.declaredRetentionDays, classification: assessment.classification,
          explanation: kind === 'preview' ? assessment.reason : assessment.reason
            .replace('the proposal', 'the current limit').replace('baseline', 'previous limit'),
          nextAction: assessment.recommendedAction, reviews });
      }
      if (kind === 'obligations' && !projects.length) continue;
      result.policies.push({ policy: reference(panel.source), current: revision(panel.history.at(-1)),
        previous: revision(previous), proposedDays: limit ?? null, projects });
    }
    if (!result.policies.length) return { ok: false, error: 'No accessible matching policy found. Verify the issue key and access.' };
    return result;
  } catch { return denied; }
}

module.exports = { answer };
