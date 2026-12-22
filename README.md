# ContextIntake

**Preview an AI log retention change in Jira, then track the work it creates.**

A privacy team lowers the maximum from 90 days to 30. A released chatbot needs an operational review. An HR assistant still in development needs an implementation change. A finance tool that keeps logs for seven days can continue. What should happen when a team has never declared its retention period?

ContextIntake gives privacy leads, governance reviewers and application owners a shared Jira workflow for answering those questions. It compares declared requirements with a maximum retention period. It does not inspect production logs, enforce deletion or certify compliance.

## Use the issue panel

1. **Record a baseline.** Open the Jira work item representing the policy. Under **View app actions → ContextIntake**, enter the current maximum in days and select **Confirm and record baseline**.
2. **Connect projects.** Search a space with Teamwork Graph or enter an existing Jira key and choose **Check issue**. Verify the title. Enter the required days or select **Unknown retention**, choose Planning, Development or Released, and select **Register or update project**. Repeat with the same key to update a declaration. The application lifecycle is independent of Jira workflow status.
3. **Preview a change.** Enter the proposed maximum and choose **Preview Impact**. The panel compares every visible declaration with both limits. The simulation leaves Jira and the saved policy unchanged.
4. **Publish deliberately.** Review the results, explain the change, confirm the Jira comments and select **Publish Change**. The app saves a revision and review obligations before posting targeted comments. Unassigned projects still receive a review and are flagged for ownership.
5. **Resolve on the project.** A target editor opens ContextIntake on their own work item, acknowledges the request and records a revised declaration and resolution note. Keep the review open if an exception is needed. Refresh the policy panel to see progress.

The [sample walkthrough](docs/demo-setup.md) includes five fictional tasks, expected outcomes and checks for persistence and notifications.

### Interpret the preview

| Outcome | Meaning |
| --- | --- |
| Newly affected | Within today's maximum, above the proposal |
| Existing conflict | Above both maxima |
| Resolved conflict | Above today's maximum, within the proposal |
| Unaffected | Within both maxima |
| Insufficient data | The owner needs to clarify the requirement |
| Unavailable | Jira access or retrieval failed. Publication requires visibility of all targets. |

A value equal to the limit satisfies it. Whole days from 0 through 3650 are valid. Zero is distinct from unknown.

## Discovery and assistance

**Teamwork Graph** checks up to 25 recent items in the policy space or a space represented by a visible dependency. The curated `jiraSpaceWorkItems` query supplies IDs. Jira checks access and provides current summaries. The panel offers up to five keyword matches and excludes registered issues and existing policies. Selecting a suggestion opens the confirmation form. Only an explicit registration creates a relationship in Forge storage.

**Rovo** opens **ContextIntake Governance AI** through **Ask ContextIntake AI**. The agent has three read-only actions for policy status, change previews and project obligations. Try “Which reviews are still open for my policy?” or “What would change at 30 days?” Include the issue key when switching contexts. Verify generated answers against the dashboard. Manual registration and the policy workflow remain available without Rovo or Graph results.

## Architecture

| Layer | Implementation |
| --- | --- |
| Jira issue panel | JavaScript, React, Forge UI Kit and Bridge in [src/frontend](src/frontend) |
| Invocation and access | [Forge resolvers](src/resolvers/index.js) and [Rovo handlers](src/assistant.js) |
| Domain | [Pure retention engine](src/domain/impact.js) shared by the panel and Rovo |
| Data and delivery | [Services](src/services) for Jira REST v3, Teamwork Graph, Forge KVS, policy versions and Atlassian Document Format comments |
| Verification | [Node test suite](tests) with injected Jira and storage boundaries |

Jira provides live issue details. Forge KVS stores policy history, confirmed dependencies, declarations, review state and delivery receipts by stable issue ID. The app uses the invoking user's Jira permissions. See [architecture and access](docs/architecture.md) for data flow, conditional writes and recovery behavior.

## Install and develop

For an existing deployment, a Jira Cloud administrator installs the app through its Forge distribution link or an authorized Forge installation. Users then open the issue panel. No external API key or database is required.

For development, use Node.js 24, npm, the Forge CLI and a Jira Cloud sandbox where you can install apps. The managed runtime is Node.js 26. Follow the [Forge setup guide](https://developer.atlassian.com/platform/forge/set-up-forge/) and authenticate with `forge login`. The registered app requires contributor access. Keep its ID in `manifest.yml` intact. For independent development, register a separate app in your own copy using [Forge registration](https://developer.atlassian.com/platform/forge/cli-reference/register/).

Run from the repository root. Local unit tests need no Atlassian credentials.

```sh
npm ci
npm test
npm run lint
forge lint
```

After validation, set the site to your sandbox hostname and deploy to development.

```sh
SITE=your-site.atlassian.net
forge deploy --non-interactive -e development
forge install --non-interactive --site "$SITE" --product jira --environment development
```

For an existing installation requiring a permission upgrade, review the scope changes and use the upgrade command after deployment.

```sh
forge install --non-interactive --upgrade --site "$SITE" --product jira --environment development
```

Use `forge tunnel` for local code changes. After a manifest change, lint, redeploy and restart the tunnel. Inspect recent development logs with `forge logs -e development --since 15m`.

### Permissions

| Manifest scope | Purpose |
| --- | --- |
| `read:jira-work` | Read issues, permissions and existing comments for delivery checks |
| `write:jira-work` | Post review and clarification comments as the current user |
| `storage:app` | Persist installation-specific records in Forge KVS |
| `read:graph:project:jira` | Start discovery from a Jira space |
| `read:graph:issue:jira` | Read candidate work item IDs through Teamwork Graph |

Editors need Jira visibility and edit permission on the policy and target to register a dependency. Publishing requires source edit permission and visibility of all targets. Posting requires Add Comments on the target. A reviewer needs access to the source and edit permission on the target. Site settings govern Rovo and Graph availability.

## Limits and operational notes

- The MVP covers one condition, maximum AI application log retention, with up to 20 projects per policy. Dependencies are app-managed. Changes elsewhere in Jira do not publish policy revisions.
- Discovery is bounded and indexing may lag. Large installations and long histories require additional indexing and pagination.
- Delivery receipts confirm Jira comments only. Closing the panel can leave notices pending. Check comments before retrying an uncertain delivery. Duplicate prevention depends on marker visibility.
- User IDs, reasons and review notes are stored in Forge. Avoid including secrets in free text. Jira's notification rules apply to comments.
- The dependency tree includes a [ProseMirror paste-handling advisory](https://github.com/advisories/GHSA-c8x8-7fp4-3x9w) through Atlassian packages. Recheck with `npm audit` and `npm audit --omit=dev` when upgrading. The panel uses native text fields.
