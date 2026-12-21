import { issue } from './services/jira';
import { store } from './services/storage';
import { answer } from './services/assistant';

// Forge supplies identity in the second argument. The model-controlled payload
// (including its optional page context) is never an authority for user access.
function action(kind) {
  return async (payload, context) => {
    const result = await answer(kind, payload, context, { issue }, {
      get: store.get, sources: store.sources
    });
    // Verify live invocations without logging prompts, keys or review details.
    console.info('Governance assistant', kind, result.ok ? 'ok' : (context?.principal?.accountId || context?.accountId ? 'unavailable' : 'no principal'));
    return result;
  };
}

export const status = action('status');
export const preview = action('preview');
export const obligations = action('obligations');
