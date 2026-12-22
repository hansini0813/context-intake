import React, { useEffect, useState } from 'react';
import ForgeReconciler, {
  Stack, Inline, Heading, Text, Strong, Box, Button, Label, Textfield,
  Checkbox, Lozenge, SectionMessage, Spinner
} from '@forge/react';
import { Discovery } from './Discovery';
import { Workflow, Publication } from './Workflow';
import { invoke, rovo } from '@forge/bridge';

const outcomes = {
  NEWLY_AFFECTED: ['Newly affected', 'removed'],
  EXISTING_CONFLICT: ['Existing conflicts', 'moved'],
  RESOLVED_CONFLICT: ['Resolved conflicts', 'success'],
  UNAFFECTED: ['Unaffected', 'default'],
  INSUFFICIENT_DATA: ['Insufficient data', 'inprogress'],
  UNAVAILABLE: ['Unavailable', 'default']
};

function priority(row) {
  const review = ['NEWLY_AFFECTED', 'EXISTING_CONFLICT'].includes(row.classification);
  return review ? (row.lifecycleStage === 'RELEASED' ? 0 : 1) : ['INSUFFICIENT_DATA', 'UNAVAILABLE'].includes(row.classification) ? 2 : 3;
}

// Stacked cards let long summaries and recommendations wrap in narrow panels.
function Dashboard({ panel }) {
  const { rows, proposed, capacity } = panel;
  return <Stack space="space.150">
    <Heading size="small">Projects · {rows.length} of {capacity}</Heading>
    {proposed !== null && <Stack space="space.100">
      <Text><Strong>Simulation · {panel.baseline} → {proposed} days</Strong></Text>
      <Inline space="space.100" shouldWrap>
        {Object.entries(outcomes).map(([code, [label, appearance]]) =>
          <Lozenge key={code} appearance={appearance}>{label + ' · ' + rows.filter(row => row.classification === code).length}</Lozenge>)}
      </Inline>
    </Stack>}
    {!rows.length && <Text>Start with a Teamwork Graph search below or enter an existing project issue key.</Text>}
    {/* Native UI Kit can lose moved children when sorting keyed cards.
        Each slot is stateless and always renders its current row in full. */}
    {[...rows].sort((a, b) => priority(a) - priority(b)).map((row, index) => {
      const { target, classification, declaredRetentionDays, lifecycleStage } = row;
      return <Box key={index} padding="space.150" backgroundColor="color.background.neutral">
        <Stack space="space.050">
          {classification && <Inline><Lozenge appearance={outcomes[classification][1]}>{outcomes[classification][0]}</Lozenge></Inline>}
          {target && <Stack space="space.050">
            <Text><Strong>{target.key} · {target.summary}</Strong></Text>
            <Text>{target.project} · {target.assignee} · Jira status {target.status}</Text>
            <Text>Lifecycle {lifecycleStage} · {declaredRetentionDays === null ? 'Retention unknown' : declaredRetentionDays + ' days retained'}</Text>
          </Stack>}
          {row.reason && <Text>{row.reason}</Text>}
          {row.recommendedAction && <Text><Strong>Next step</Strong> · {row.recommendedAction}</Text>}
        </Stack>
      </Box>;
    })}
  </Stack>;
}

function App() {
  const [panel, setPanel] = useState(null);
  const [busy, setBusy] = useState(true);
  const [notice, setNotice] = useState(null);
  const [limit, setLimit] = useState('');
  const [key, setKey] = useState('');
  const [target, setTarget] = useState(null);
  const [days, setDays] = useState('');
  const [unknown, setUnknown] = useState(false);
  const [stage, setStage] = useState('');

  // Discard the snapshot when editing. A fresh preview always goes to Jira
  // and KVS, even when the proposed number matches a previous simulation.
  function invalidate() {
    setNotice(null);
    if (panel?.rows && panel.proposed !== null) {
      setPanel({ ...panel, proposed: null, rows: panel.rows.map(row => row.target
        ? { target: row.target, declaredRetentionDays: row.declaredRetentionDays, lifecycleStage: row.lifecycleStage }
        : row) });
    }
  }

  async function request(method, payload = {}) {
    setBusy(true);
    invalidate();
    if (method === 'getPolicyPanel') {
      setKey('');
      setStage('');
      setUnknown(false);
      setDays('');
      setLimit('');
      setPanel(null);
      setTarget(null);
    }
    try {
      const result = await invoke(method, payload);
      if (!result.ok) {
        if (!['lookupIssue', 'resolve', 'registerDependency'].includes(method)) setPanel(null);
        setNotice({ appearance: 'error', text: result.error, lookup: method === 'lookupIssue' });
        return;
      }
      // Each post has its own invocation. A closed tab leaves durable
      // pending work that the governance panel can safely resume.
      if (method === 'publish') {
        const { notices, published } = result.data;
        for (const reviewId of notices) {
          try { await invoke('deliver', { reviewId }); }
          catch { /* The refreshed panel shows durable delivery status. */ }
        }
        result.data = 'Published v' + published + '. Check comment status below.';
        setLimit('');
      }
      if (method === 'lookupIssue') setTarget(result.data);
      else if (typeof result.data === 'string') {
        setPanel(null);
        setTarget(null);
        setKey('');
        setDays('');
        setUnknown(false);
        setStage('');
        if (method === 'initializePolicy') setLimit('');
        const fresh = await invoke('getPolicyPanel', {});
        if (!fresh.ok) {
          setNotice({ appearance: 'warning', text: result.data + ' ' + fresh.error });
          return;
        }
        setPanel(fresh.data);
        setNotice({ appearance: 'success', text: result.data });
      } else setPanel(result.data);
    } catch {
      setPanel(null);
      setNotice({ appearance: 'error', text: 'Connection interrupted. Refresh to check saved values before retrying.' });
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => { request('getPolicyPanel'); }, []);

  async function askAssistant() {
    const question = panel.version
      ? 'Summarize the current policy and outstanding project reviews for '
      : 'Explain the outstanding governance obligations for ';
    try {
      if (!await rovo.isEnabled()) throw new Error();
      await rovo.open({ type: 'forge', agentKey: 'context-governance',
        agentName: 'ContextIntake Governance AI', prompt: question + panel.source.key + '.' });
    } catch {
      setNotice({ appearance: 'warning', text: 'Rovo is unavailable here. You can still use the dashboard or find ContextIntake Governance AI in Rovo Chat.' });
    }
  }

  const exists = Boolean(panel?.version);
  const valid = value => /^\d{1,4}$/.test(value) && Number(value) <= 3650;
  return <Stack space="space.200">
    <Inline space="space.150" alignBlock="center" shouldWrap>
      <Heading size="small">Retention impact</Heading>
      {panel && <Lozenge appearance={exists ? 'success' : 'default'}>{exists ? 'Baseline recorded' : panel.linked.length ? 'Dependent project' : 'No policy'}</Lozenge>}
      <Button isDisabled={busy} onClick={() => request('getPolicyPanel')}>Refresh</Button>
      {panel && (Boolean(panel.version) || panel.linked.length > 0) && <Button isDisabled={busy} onClick={askAssistant}>Ask ContextIntake AI</Button>}
      {busy && <Spinner size="small" />}
    </Inline>
    {notice && !notice.lookup && <SectionMessage appearance={notice.appearance}><Text>{notice.text}</Text></SectionMessage>}
    {panel && <Stack space="space.150">
      <Text><Strong>{panel.source.key} · {panel.source.summary}</Strong></Text>
      {exists && <Heading size="small">Baseline v{panel.version} · Maximum {panel.baseline} days</Heading>}
      {panel.rows?.some(row => !row.target) && <SectionMessage appearance="warning"><Text>Some issues are unavailable. Review totals cover visible projects only. Refresh before publishing.</Text></SectionMessage>}
      <Workflow panel={panel} busy={busy} request={request} />
      {(exists || !panel.linked.length) && <Stack space="space.150">
      {exists ? <Stack space="space.050">
        <Heading size="small">Preview a retention change</Heading>
        <Text>Preview leaves Jira and the baseline unchanged. Review the results before choosing Publish Change.</Text>
      </Stack> : <Text>Is this the policy issue? Enter the current maximum AI log retention below. For a dependent project, register its key from the policy issue first, then refresh here.</Text>}
      <Stack space="space.050">
        <Label labelFor="limit">{exists ? 'Proposed maximum (days)' : 'Baseline maximum (days)'}</Label>
        <Textfield id="limit" value={limit} isDisabled={busy} onChange={e => { invalidate(); setLimit(e.target.value); }} />
        {!valid(limit) && <Text>Enter whole days from 0 to 3650.</Text>}
      </Stack>
      <Inline><Button appearance="primary" isDisabled={busy || !valid(limit)}
        onClick={() => request(exists ? 'previewImpact' : 'initializePolicy', { limit })}>
        {exists ? 'Preview Impact' : 'Confirm and record baseline'}
      </Button></Inline>
      </Stack>}
      {exists && <Stack space="space.200">
        <Dashboard panel={panel} />
        <Publication key={String(panel.proposed)} panel={panel} busy={busy} request={request} />
        <Heading size="small">Register or update a project</Heading>
        <Discovery panel={panel} busy={busy} select={candidate => {
          setTarget(null);
          setStage('');
          setUnknown(false);
          setDays('');
          setKey(candidate);
          request('lookupIssue', { key: candidate });
        }} />
        <Text>Or check a Jira key from any space. Up to 20 projects per policy. Only ContextIntake stores this relationship.</Text>
        <Stack space="space.050">
          <Label labelFor="key">Existing Jira issue key</Label>
          <Textfield id="key" value={key} isDisabled={busy} onChange={e => {
            invalidate();
            // Never carry a previous project's draft into a different issue.
            setTarget(null);
            setStage('');
            setUnknown(false);
            setDays('');
            setKey(e.target.value);
          }} />
        </Stack>
        <Inline><Button isDisabled={busy || !key.trim()} onClick={() => request('lookupIssue', { key })}>Check issue</Button></Inline>
        {notice?.lookup && <SectionMessage appearance="error"><Text>{notice.text}</Text></SectionMessage>}
        {target && <Stack space="space.100">
          <Text><Strong>{target.key} · {target.summary}</Strong></Text>
          <Label labelFor="days">Declared retention (0–3650 whole days)</Label>
          <Textfield id="days" value={unknown ? '' : days} isDisabled={busy || unknown} onChange={e => { invalidate(); setDays(e.target.value); }} />
          <Checkbox label="Unknown retention" isChecked={unknown} isDisabled={busy} onChange={() => { invalidate(); setUnknown(!unknown); }} />
          <Text>Declared lifecycle</Text>
          <Inline space="space.050" shouldWrap>
            {['Planning', 'Development', 'Released'].map(label =>
              <Button key={label} isDisabled={busy} isSelected={stage === label.toUpperCase()}
                onClick={() => { invalidate(); setStage(label.toUpperCase()); }}>{label}</Button>)}
          </Inline>
          <Inline><Button appearance="primary" isDisabled={busy || !stage || (!unknown && !valid(days))}
            onClick={() => request('registerDependency', { key, confirmedId: target.id, days: unknown ? null : days, stage })}>
            Register or update project
          </Button></Inline>
        </Stack>}
      </Stack>}
    </Stack>}
  </Stack>;
}
ForgeReconciler.render(<App />);
