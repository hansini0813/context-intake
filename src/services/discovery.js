const { InputError } = require('../domain/impact');
const { run } = require('./policy');

// Graph supplies the candidate set. Jira only verifies current access and
// resolves stable IDs to current issue keys for the registration form.
const query = `query contextIntake_recentWork($spaceAri: ID!) {
  jiraSpaceWorkItems(spaceAri: $spaceAri, first: 25) {
    edges { node { ... on JiraWorkItem { id } } }
  }
}`;
const relevant = title => /\b(ai|assistant|chatbot|copilot|llm)\b/i.test(title || '');

async function discover(request, jira, store, graph) {
  const { context, payload } = request;
  const panel = await run('getPolicyPanel', request, jira, store);
  if (!panel.version || !context.cloudId) throw new InputError('Open a policy to discover projects.');
  await jira.requireEdit(panel.source.id);
  const known = [panel.source, ...panel.rows.map(row => row.target).filter(Boolean)];
  const projectId = payload?.projectId;
  if (!/^\d+$/.test(projectId) || !known.some(issue => issue.projectId === projectId)) {
    throw new InputError('Choose an available space.');
  }
  const ari = 'ari:cloud:jira:' + context.cloudId;
  const response = await graph(query, { spaceAri: ari + ':project/' + projectId });
  if (!response.ok) throw new InputError('Teamwork Graph unavailable. Check space permissions and try again.');
  const { data, errors } = await response.json();
  const edges = data?.jiraSpaceWorkItems?.edges;
  if (errors?.length || !Array.isArray(edges)) {
    // Retain only redacted diagnostics, never the response or resulting issues.
    const detail = String(errors?.[0]?.message || 'missing edges')
      .replace(/ari:[^ ]+|[a-f0-9-]{12,}/gi, '[id]').slice(0, 220);
    console.info('Graph query failed', detail, Object.keys(data || {}));
    throw new InputError('Teamwork Graph could not return complete results. Check permissions or retry later.');
  }
  const prefix = ari + ':issue/';
  // This site's preview schema exposes id but rejects JiraWorkItem.title.
  // Use only IDs discovered through the graph. Hydrate four at a time so
  // slow issue reads don't turn a 25-item query into 25 serial round trips.
  const ids = new Set();
  for (const edge of edges) {
    const ari = edge?.node?.id;
    if (!ari?.startsWith(prefix)) continue;
    const id = ari.slice(prefix.length);
    if (/^\d+$/.test(id) && !known.some(issue => issue.id === id)) ids.add(id);
  }
  const pending = [...ids];
  const candidates = [];
  while (pending.length && candidates.length < 5) {
    const batch = await Promise.all(pending.splice(0, 4).map(async id => {
      const issue = await jira.issue(id);
      if (issue.id !== id || issue.projectId !== projectId || !relevant(issue.summary)) return null;
      if (await store.get('contextintake:policy:' + id)) return null;
      return { key: issue.key, summary: issue.summary };
    }));
    candidates.push(...batch.filter(Boolean));
  }
  return { scanned: edges.length, candidates: candidates.slice(0, 5) };
}
module.exports = { discover };
