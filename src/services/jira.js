import api, { route } from '@forge/api';
import { InputError } from '../domain/impact';

async function read(path) {
  let response;
  try {
    response = await api.asUser().requestJira(path);
    if (response.ok) return await response.json();
  } catch {
    throw new InputError('Could not reach Jira. Check authorization and retry.');
  }
  const messages = {
    401: 'Authorize Jira access and retry.',
    403: 'Insufficient Jira permissions.',
    404: 'Issue unavailable or inaccessible. Check the key and access.',
    429: 'Jira rate limit reached. Retry later.'
  };
  throw new InputError(messages[response.status] || 'Temporary Jira error. Retry later.');
}

export async function issue(ref) {
  const { id, key, fields, self } = await read(route`/rest/api/3/issue/${ref}?fields=summary,status,assignee,project`);
  if (!id || !key || !fields) throw new InputError('Incomplete issue response. Retry.');
  return { id, key, self, summary: fields.summary, project: fields.project.name, projectId: fields.project.id,
    status: fields.status.name, assignee: fields.assignee?.displayName || 'Unassigned' };
}

export async function requireEdit(id) {
  const result = await read(route`/rest/api/3/mypermissions?issueId=${id}&permissions=EDIT_ISSUES`);
  if (result.permissions?.EDIT_ISSUES?.havePermission !== true) {
    throw new InputError('You need Edit Issues permission on each work item involved.');
  }
}

// Keep both source identifiers and private reasons out of public issue comments.
// No mentions are necessary. Jira applies the target's own notification rules.
export async function postNotice(id, message) {
  const rights = await read(route`/rest/api/3/mypermissions?issueId=${id}&permissions=ADD_COMMENTS`);
  if (!rights.permissions?.ADD_COMMENTS?.havePermission) return { state: 'FAILED' };
  const body = { version: 1, type: 'doc', content: [
    { type: 'paragraph', content: [{ type: 'text', text: message }] }
  ] };
  const result = await api.asUser().requestJira(route`/rest/api/3/issue/${id}/comment`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ body })
  });
  if (result.ok) {
    const { id: commentId } = await result.json();
    if (commentId) return { state: 'POSTED', commentId };
  }
  return { state: [400,401,403,404,429].includes(result.status) ? 'FAILED' : 'DELIVERY_UNCERTAIN' };
}

export async function findNotice(id, marker) {
  let offset = 0;
  while (true) {
    const page = await read(route`/rest/api/3/issue/${id}/comment?startAt=${offset}&maxResults=100`);
    const match = page.comments.find(c => JSON.stringify(c.body).includes(marker));
    if (match) return match.id;
    offset += page.comments.length;
    if (offset >= page.total) return null;
    if (!page.comments.length) throw new InputError('Comment verification incomplete.');
  }
}
