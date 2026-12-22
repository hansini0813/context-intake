import React, { useState } from 'react';
import { Button, Box, Stack, Inline, Heading, Text, Strong, Label, Textfield, Checkbox, Lozenge } from '@forge/react';

export function Publication({ panel, busy, request }) {
  const [reason, setReason] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  if (panel.proposed === null) return null;
  if (!panel.token) return <Text>Restore access to unavailable projects before publishing.</Text>;
  if (panel.proposed === panel.baseline) return <Text>The maximum is unchanged.</Text>;
  return <Box padding="space.150" backgroundColor="color.background.warning">
    <Stack space="space.100">
      <Heading size="small">Publish v{panel.version + 1}</Heading>
      <Text>Replace v{panel.version} ({panel.baseline} days) with {panel.proposed} days. New review and clarification requests create Jira comments. Existing matching conflicts keep their open review.</Text>
      <Text>Assignees appear above. Unassigned projects need an owner. Comments follow Jira notification settings.</Text>
      <Label labelFor="reason">Reason for change (1–500 characters)</Label>
      <Textfield id="reason" value={reason} isDisabled={busy} onChange={e => { setReason(e.target.value); setConfirmed(false); }} />
      <Checkbox label="Confirm publication and Jira comments" isDisabled={busy || !reason.trim()}
        isChecked={confirmed} onChange={() => setConfirmed(!confirmed)} />
      <Button appearance="primary" isDisabled={busy || !confirmed || !reason.trim() || reason.length > 500}
        onClick={() => request('publish', { reason, confirm: confirmed, token: panel.token, limit: panel.proposed })}>Publish Change</Button>
    </Stack>
  </Box>;
}

function Task({ review, request, busy, limit }) {
  const [notes, setNotes] = useState('');
  const [days, setDays] = useState('');
  const validDays = /^\d{1,4}$/.test(days) && Number(days) <= limit;
  const { policyId, id: reviewId, status } = review;
  return <Box padding="space.150" backgroundColor="color.background.neutral">
    <Stack space="space.100">
      <Text><Strong>v{review.version} · {review.instruction}</Strong></Text>
      <Text>{status} · {review.declared ?? 'Unknown'} days at publication · Maximum {review.limit} days</Text>
      <Text>{review.reason} {review.recommendedAction}</Text>
      {status === 'PENDING' && <Button isDisabled={busy} onClick={() => request('acknowledge', { policyId, reviewId })}>Acknowledge review</Button>}
      {status === 'ACKNOWLEDGED' && <Stack space="space.100">
        <Text>Keep this open if an exception or further work is needed. Resolution updates the declaration and does not certify compliance.</Text>
        <Label labelFor={'days-' + reviewId}>Updated retention (days)</Label>
        <Textfield id={'days-' + reviewId} value={days} isDisabled={busy} onChange={e => setDays(e.target.value)} />
        {!validDays && <Text>Enter 0 to {limit} whole days to resolve this review.</Text>}
        <Label labelFor={'notes-' + reviewId}>Resolution notes (1–500 characters)</Label>
        <Textfield id={'notes-' + reviewId} value={notes} isDisabled={busy} onChange={e => setNotes(e.target.value)} />
        <Button appearance="primary" isDisabled={busy || !notes.trim() || notes.length > 500 || !validDays}
          onClick={() => request('resolve', { policyId, reviewId, notes, days })}>Resolve review</Button>
      </Stack>}
      {review.notes && <Text>{review.notes} · {review.value} days</Text>}
    </Stack>
  </Box>;
}

export function Workflow({ panel, busy, request }) {
  const [expanded, setExpanded] = useState(false);
  // Keep outstanding operational work visible before closed history.
  const rank = r => r.status === 'RESOLVED' ? 2 : r.instruction.startsWith('Operational') ? 0 : 1;
  const reviews = [...(panel.reviews || [])].sort((a,b) => rank(a) - rank(b));
  const completed = reviews.filter(r => r.status === 'RESOLVED').length;
  return <Stack space="space.150">
    {panel.linked.map(({ origin, version, limit, reviews }) => <Stack key={origin.id} space="space.100">
      <Heading size="small">{origin.key} · {origin.summary}</Heading>
      <Text>Current v{version} · Maximum {limit} days</Text>
      {!reviews.length && <Text>No reviews requested.</Text>}
      {reviews.map(review => <Task limit={limit} key={review.id} review={review} busy={busy} request={request} />)}
    </Stack>)}
    {panel.version && <Stack space="space.100">
      <Inline><Button onClick={() => setExpanded(!expanded)}>{expanded ? 'Hide history' : 'Policy history'}</Button></Inline>
      {expanded && panel.history.map(entry => <Stack key={entry.version} space="space.025">
        <Text><Strong>v{entry.version} · {entry.limit} days</Strong> · {entry.reason}</Text>
        <Text>{entry.publishedAt} · {entry.author}</Text>
      </Stack>)}
      {reviews.length > 0 && <Heading size="small">Reviews · {completed} of {reviews.length} resolved</Heading>}
      {reviews.map((r, index) => <Box key={index} backgroundColor="color.background.neutral" padding="space.100">
        <Stack space="space.050">
          <Text><Strong>{r.target.key} · {r.target.summary}</Strong></Text>
          <Text>v{r.version} · {r.status === 'RESOLVED'
            ? 'Resolved on ' + r.resolvedAt.slice(0, 10)
            : r.instruction + ' ' + (r.target.assignee === 'Unassigned' ? 'Owner needed' : r.target.assignee)}</Text>
          <Inline space="space.100" shouldWrap>
            <Lozenge appearance={r.status === 'RESOLVED' ? 'success' : 'inprogress'}>{r.status}</Lozenge>
            <Lozenge appearance={r.notice.state === 'POSTED' ? 'success' : 'moved'}>{'Comment ' + r.notice.state}</Lozenge>
          </Inline>
          {r.notes && <Text>{r.notes} · {r.value} days</Text>}
          {r.notice.state !== 'POSTED' && r.status !== 'RESOLVED' && <Button isDisabled={busy}
            onClick={() => request('deliver', { reviewId: r.id, retry: true })}>Check comments and retry</Button>}
        </Stack>
      </Box>)}
    </Stack>}
  </Stack>;
}
