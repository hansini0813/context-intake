# Development demonstration

1. Use the registered project and authorized demo site. Follow the README development commands. For a fresh installation run the following once. For an existing installation add --upgrade after install when scopes change.

   ```sh
   forge install --non-interactive --site one-atlas-s5e3z.atlassian.net --product jira --environment development
   ```

2. As a user with Browse and Edit Issues access, create five fictional Jira tasks in the demo project. Name the first AI log retention policy. Use the four names below for the others. Note the generated keys.
3. Open the policy task in Jira. Open ContextIntake from the issue apps menu. Authorize access if prompted. Enter 90 and confirm the baseline.
4. For each row enter its key, choose Check issue, verify the summary, enter days or check Unknown retention, select the stage and choose Register or update project.

| Task | Days | Stage | Expected at 30 |
|---|---:|---|---|
| HR Employee Assistant | 60 | Development | Newly affected, implementation review |
| Customer Support Chatbot | 90 | Released | Newly affected, operational review first |
| Finance Knowledge Assistant | 7 | Development | Unaffected |
| IT Knowledge Assistant | Unknown | Planning | Insufficient data, clarify |

5. Reload Jira and reopen the panel. Verify version 1, 90 days and all four declarations. Enter 30 and select Preview Impact. Expect two newly affected, one unaffected, one insufficient and zeros elsewhere.
6. Change the proposal to 90. The old results should disappear. Preview again for three unaffected, one insufficient and zero newly affected. Refresh to verify the baseline remains 90.
7. Enter BADKEY and choose Check issue. Expect Jira key guidance with no new dependency.

## Phase 2 publication test

Use a separate fictional set of five issues, with no external watchers or assignees. Leave DESIGN-8 through DESIGN-13 untouched. Use the same inputs as above. The publisher needs Edit Issues on the policy, edit access to register each target, and Add Comments on review targets. On each issue choose View app actions → ContextIntake.

1. Preview 30 and verify the four outcomes. Enter a reason, check the publication confirmation and choose Publish Change. Stay on the page while delivery completes.
2. Check Policy history for v1 at 90 and v2 at 30. Inspect each target's Jira comments. Expect implementation and operational requests for HR and Support, clarification for IT and no Finance comment. For failed or uncertain notices inspect the issue before choosing Check comments and retry.
3. On HR open ContextIntake as a target editor with policy access. Acknowledge review, enter 30 days and explain the retention change. Resolve review. Leave unresolved exceptions open.
4. Reload the governance issue. Expect one of three resolved, HR at 30 days, and the original publication history. Preview 30 again. An unchanged proposal cannot publish. Check that no additional notices appeared.

## Verified development data

The original DESIGN-8 setup remains at v1. The separate published example is DESIGN-14. HR DESIGN-15 was resolved at 30 days after an initial 60-day declaration. Support DESIGN-16 and IT DESIGN-17 remain pending. Finance PROC-126 belongs to Procurement and received no review. Do not reuse these records for a fresh publication walkthrough. Check automatic assignment and project notification settings before creating new demo records.

## Rovo demonstration

Open DESIGN-14 → View app actions → ContextIntake → Ask ContextIntake AI. Confirm **ContextIntake Governance AI** is selected. If necessary choose it from Rovo Chat. Send the starter and use the following questions in order.

1. What changed in DESIGN-14?
2. Which projects still require review?
3. Why does the customer support chatbot require an operational review?
4. What happens if DESIGN-8 changes its retention limit to 30 days?
5. Is Finance affected by this proposed change?
6. Which project has insufficient information?
7. What changed in BADKEY?

Check the first three answers against DESIGN-14 and DESIGN-16. Expect the published reduction from 90 to 30, HR resolved, Support and IT pending and Procurement Finance unaffected. For the simulation check DESIGN-8, where DESIGN-9 and DESIGN-10 are newly affected, DESIGN-11 is within the proposed limit and DESIGN-12 needs clarification. BADKEY should prompt for a valid key. Verify that DESIGN-8 remains v1 and DESIGN-14 remains v2 with one of three reviews resolved. Check invocation logs with forge logs -e development --since 15m.

### Live Rovo results

Development 4.3.0 on the authorized site answered the six questions and rejected BADKEY. The initial 4.2.0 handler failed closed until nested Forge principal support was added. Forge logs confirmed status, obligations and preview calls. Rovo sometimes reused preceding results. The ambiguous IT question initially mentioned both the sidebar issue and simulation. Specify DESIGN-8 explicitly when demonstrating this comparison. The project starter on DESIGN-16 explained the 60-day excess and distinguished comment posting from email delivery. Treat generated language as advisory.

### Verified Graph demonstration

On DESIGN-8, choose Search Design in registration. The live query returned 10 items and suggested DESIGN-15, DESIGN-16 and DESIGN-17. Check DESIGN-16 to resolve the Jira key and summary, then leave the form unsaved. The four original registrations remain unchanged. On DESIGN-14, Search Procurement returned one item and zero candidates. Counts can change as Graph indexes work items. These suggestions indicate keyword matches only. A project registered against another policy may still be suggested for the current one.

### Final development check · 5.3.0

After tightening the agent prompt, the mixed-policy retest passed. Starting from the DESIGN-14 dashboard, the agent labeled the 30-day published policy and then correctly switched to the proposed DESIGN-8 scenario. The Finance and insufficient-information follow-ups stayed on DESIGN-8 and identified DESIGN-11 and DESIGN-12 respectively. Procurement discovery still returned one item with no candidates. No declarations, reviews or comments were changed. A fresh action call for every conversational follow-up is not guaranteed.
