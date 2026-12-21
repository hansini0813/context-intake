import api from "@forge/api";
import { discover } from "../services/discovery";
import Resolver from '@forge/resolver';
import { store } from '../services/storage';
import * as jira from '../services/jira';
import { run } from '../services/policy';
import { InputError } from '../domain/impact';

const resolver = new Resolver();
for (const method of ['discover','getPolicyPanel', 'initializePolicy', 'lookupIssue', 'registerDependency', 'previewImpact','publish','deliver','acknowledge','resolve']) {
  resolver.define(method, async request => {
    try {
      const data = method === 'discover'
        ? await discover(request, jira, store, (query, variables) => api.asUser().requestTeamworkGraph(query, variables))
        : await run(method, request, jira, store);
      return { ok: true, data };
    } catch (error) {
      // Raw SDK errors can contain request paths and private issue details.
      return { ok: false, error: error instanceof InputError ? error.message : 'Service or storage unavailable. Refresh and retry.' };
    }
  });
}
export const handler = resolver.getDefinitions();
