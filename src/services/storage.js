import { kvs, WhereConditions } from '@forge/kvs';
// Discover Phase 1 and new links without migrating or rewriting existing data.
// The query is only a discovery step. The service checks both Jira issues.
export const store = {
  get: key => kvs.get(key),
  set: (...args) => kvs.set(...args),
  delete: key => kvs.delete(key),
  transact: () => kvs.transact(),
  async sources(targetId) {
    const ids = new Set();
    let cursor;
    do {
      const query = kvs.query().where('key', WhereConditions.beginsWith('contextintake:dependencies:')).limit(100);
      const page = await (cursor ? query.cursor(cursor) : query).getMany();
      for (const { value } of page.results) {
        if (value.targetIssueId === targetId) ids.add(value.policyId);
      }
      cursor = page.nextCursor;
    } while (cursor);
    return ids;
  }
};
