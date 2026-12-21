import React, { useState } from 'react';
import { Button, Text, Stack, Inline, Spinner } from '@forge/react';
import { invoke } from '@forge/bridge';

export function Discovery({ panel, busy, select }) {
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const issues = [panel.source, ...panel.rows.map(row => row.target).filter(Boolean)];
  const spaces = new Map(issues.map(issue => [issue.projectId, issue.project]));

  async function scan(projectId) {
    setLoading(true);
    setResult(null);
    try {
      setResult(await invoke('discover', { projectId }));
    } catch {
      setResult({ error: 'Teamwork Graph unavailable. Enter a Jira key manually.' });
    } finally {
      setLoading(false);
    }
  }

  return <Stack space="space.100">
    <Text>Find possible dependencies with Teamwork Graph. Choose a space to check up to 25 recent items.</Text>
    <Inline space="space.100" shouldWrap>
      {Array.from(spaces, ([id, name]) => <Button key={id} isDisabled={busy || loading}
        onClick={() => scan(id)}>Search {name}</Button>)}
      {loading && <Spinner size="small" />}
    </Inline>
    {result?.error && <Text>{result.error}</Text>}
    {result?.ok && <Stack space="space.100">
      <Text>Items returned · {result.data.scanned} · Potential matches · {result.data.candidates.length}. Verify each dependency before registering.</Text>
      {result.data.candidates.map(item => <Stack key={item.key} space="space.050">
        <Text>{item.summary}</Text>
        <Inline><Button isDisabled={busy} onClick={() => select(item.key)}>Check {item.key}</Button></Inline>
      </Stack>)}
    </Stack>}
  </Stack>;
}
