# Architecture and access

The bridge invokes getPolicyPanel, initializePolicy, lookupIssue, registerDependency or previewImpact. The resolver takes the actor and source issue ID from Forge context. It reads Jira as the viewer before retrieving policy data. GET /rest/api/3/issue/{issueIdOrKey} requests summary, project, assignee and status only. Keys and workflow information are fetched again at render time.

Initialization requires EDIT_ISSUES through GET /rest/api/3/mypermissions with issueId and permissions. Lookup and registration check edit access on both issues. Registration resolves the key again and compares the stable ID with the confirmation. The confirmation helps prevent mistakes. Authorization always comes from Jira. No app identity fallback is used.

KVS is scoped to the installation and environment. The policy key contextintake:policy:<sourceId> initially holds the v1 limit, title, source ID, schema version, creator and timestamps. Dependencies use contextintake:dependencies:<sourceId>:<slot> for slots 0 through 19. Each holds the policy and target IDs, confirmed version, stage, days or explicit null, registering actor and time. Updates replace the latest declaration including attribution.

Slots are contiguous. Reads stop at the first absent key. FAIL_IF_EXISTS protects the baseline and new slots against competing inserts. Refresh and retry on contention. There is no deletion. Existing edits to the same target are last writer wins. Reads across multiple keys and Jira are not a transactional snapshot. Sequential reads trade latency for simple collision handling. Revisit storage before increasing the limit.

The required edit permissions depend on the operation as described below. No separate governance role is enforced. Viewers with source access can see how many slots are unavailable. Only accessible targets expose details. The panel is a point-in-time snapshot. Refresh after external edits or permission changes.

Preview reads the saved baseline and declarations, checks target visibility in groups of four and calls the pure impact engine. Equal limits are inclusive. Unknown values require clarification. Failed reads stay unavailable. No Jira or storage writes occur during simulation.

## Phase 2 publication and reviews

The original v1 record becomes the first history entry on publish. The policy key now holds the current limit, append-only revision history and historical review records. A KVS transaction writes that aggregate and a revision key together. Publication recomputes impact under a per-policy FAIL_IF_EXISTS lease, checks source Edit Issues and requires visibility of every target. The preview digest binds source, version, proposal and ordered declarations. Unchanged values and mismatches are rejected. The digest is a freshness check, not an authorization credential.

Registration, publication and review changes share the lease. A crashed invocation can leave it busy until KVS expires the two-minute TTL. This assumes interactive invocations finish before expiry and is not a distributed fencing guarantee. A transaction commits resolution and the matching slot together. Concurrent edits of a declaration still use the last accepted edit. No automatic historical review closure occurs on policy relaxation. The policy aggregate has a conservative 200 KB publication guard. Long histories, many reviews and large installations require pagination and separate records before scaling.

The target panel queries dependency slots by prefix across the installation, follows cursors, then rechecks each source as the viewer. Queries may lag a recent registration. Refresh if necessary. Only visible reviews contribute to governance progress. A target editor with source visibility can acknowledge and resolve their target review, including the corresponding declaration, without editing the source issue. Resolution requires notes and a value within the current maximum. The original declaration stays on the review.

Review identifiers combine source ID, version and target ID. The review's implicit initial notice is PENDING. Separate notice keys store POSTED with Jira comment ID, FAILED or DELIVERY_UNCERTAIN. Browser orchestration invokes one resolver per new notice after commit. Closing the tab may leave pending notices. A source editor needs target visibility and ADD_COMMENTS to post using their Jira identity. Each attempt claims the review, records uncertainty before posting ADF, and includes a random marker with no policy identifier. Retry searches visible comments first. If no match is found an explicit retry can repost. Delayed, hidden, deleted or edited comments can cause duplicates. A posted comment does not establish email delivery, acknowledgment or approval. No mentions are added.

The historical Phase 1 read-only description above applies to simulation. Only explicit publication and notice retries write Jira comments. No automatic Jira change monitoring runs.

## Read-only Rovo actions

The manifest registers context-governance and three GET functions in src/assistant.js. Forge supplies the actor through the second handler argument. The action service validates the issue key and proposed days. It resolves the key through Jira as the caller, then passes the stable ID to the existing panel read path with only issue and get capabilities. There is no app-level Jira fallback. Source denial stops disclosure. Hidden targets are projected to UNAVAILABLE without their stored details.

- policy-status returns two latest revisions, current declarations compared with the previous and current limits, and review snapshots including original classification and comment state.
- preview-retention compares the current maximum against the supplied limit. Stored reviews remain historical and separate from projected impacts.
- project-obligations uses the existing dependency query and returns only the requested target from accessible policies.

Answers can be incomplete when permissions change, indexes lag or Rovo truncates context. The action result excludes preview tokens, comment markers, registration account IDs and resolution notes. Issue links use the authorized single-site hostname. Change that constant for another installation. Jira write scope remains necessary for Phase 2 only. Logs record the action category and success flag without the question or record details. No external model service is configured.

## Optional discovery

Discovery runs separately from Rovo and never runs automatically. A policy editor chooses the current space or a space represented by a visible dependency. The server validates that choice against live project IDs. The curated jiraSpaceWorkItems query requests at most 25 recent items as the current user. Discovery needs read:graph:project:jira and read:graph:issue:jira. Titles matching whole words AI, assistant, chatbot, copilot or LLM are checked against registered IDs, policies and the current Jira issue. Up to five candidates are shown. Check only fills the registration form. No records are written without the existing explicit registration action. Missing or failed Graph data never triggers a REST search.

The live schema rejected JiraWorkItem.title. Only IDs are selected from Graph. Jira REST resolves summaries and keys for those specific IDs in groups of four. No Jira search, fallback candidate list or automatic relationship creation is used.
