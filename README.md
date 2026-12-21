# ContextIntake

Codegeist 2026 · Business Teams

Privacy reviewers and AI delivery teams often discover late that a shared decision has changed. This Jira issue panel lets a policy owner model a new maximum log retention period and see which projects need attention before anyone changes the policy.

## How it works

Open ContextIntake on a policy issue. Record a baseline, check each dependent Jira key and register its declared retention and lifecycle. Preview a limit to compare each requirement against both limits. The baseline starts at version 1 and changes only after explicit publication. Recommendations are advisory.

- src/frontend renders native UI Kit cards. src/index.js exposes src/resolvers.
- src/services verifies Jira access and manages installation-scoped KVS records. src/domain validates values and evaluates impacts without Forge.
- tests uses Node's test runner with injected service boundaries.
- [Architecture and security](docs/architecture.md) explains permissions, storage and limitations.
- [Demo setup](docs/demo-setup.md) covers installation, sample issues and expected results.

## Development

Use Node 24 with npm and an authenticated Forge CLI in this directory. The managed runtime is Node 26. Keep the registered ID in manifest.yml.

```sh
npm ci
npm test
npm run lint
forge lint
forge deploy --non-interactive -e development
```

Review any major version prompt for scope changes. The core scopes are read:jira-work for issue and permission reads, storage:app for KVS and write:jira-work for comments. Upgrade the installation after scope changes. Use forge tunnel for local code iteration.

## Boundaries and next steps

Up to 20 projects per policy, whole days from 0 through 3650, one manually declared condition. No formal approvals or native issue links. Broader conditions and decision discovery remain future work.

## Phase 2 continuous governance

Explicit publication is now available. Preview remains read-only. The additional write:jira-work scope enables Jira comments as the current user. Follow [the live workflow](docs/demo-setup.md) and [storage and retry details](docs/architecture.md).

After deploying to development, upgrade the existing installation when adding the write scope.

```sh
forge install --non-interactive --upgrade --site one-atlas-s5e3z.atlassian.net --product jira --environment development
```

The last Phase 1 audit left eight runtime-tree reports for [ProseMirror paste handling](https://github.com/advisories/GHSA-c8x8-7fp4-3x9w). Atlassian pins affected versions. No forced downgrade was used. Recheck npm audit and npm audit --omit=dev as upstream packages change.

## Phase 3 · ContextIntake Governance Assistant

The Rovo display name is **ContextIntake Governance AI** because the Forge name limit is 30 characters. Use **Ask ContextIntake AI** on a policy or dependent issue to open the agent with that issue's key. Rovo needs to be enabled for the user and site. The panel remains usable independently.

Three GET actions provide policy status, retention simulation and project obligations. No additional scopes are required. See [assistant architecture](docs/architecture.md) and [live demo questions](docs/demo-setup.md). The conversation is informational. Use the Jira dashboard to verify results before acting.

### Optional Teamwork Graph discovery

Under registration, choose Search Design or another available space. Only potential matches are offered. Check a suggestion to verify its Jira summary before manually entering a declaration. The two extra read-only scopes are read:graph:issue:jira and read:graph:project:jira. See [the discovery design](docs/architecture.md) for selection rules and limitations.
