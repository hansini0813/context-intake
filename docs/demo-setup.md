# Run a retention review in Jira Cloud

Use a sandbox with ContextIntake installed. See [installation and permissions](../README.md#install-and-develop). Choose a test account that can create, view, edit and comment on work items. Check automatic assignees, watchers and notification settings before publishing. The comments are real.

## 1. Create the example

Create five ordinary Jira tasks and copy the keys assigned by your site. For a cross-space test, create Finance in a second accessible space. No custom fields or native links are needed.

| Task summary | Days | Declared stage |
| --- | ---: | --- |
| AI log retention policy | 90 | Policy source |
| HR Employee Assistant | 60 | Development |
| Customer Support Chatbot | 90 | Released |
| Finance Knowledge Assistant | 7 | Development |
| IT Knowledge Assistant | Unknown | Planning |

On the policy task, choose **View app actions → ContextIntake**. Enter 90 and choose **Confirm and record baseline**. Expect version 1 and no registered projects.

## 2. Find and register the projects

In the registration section, search the policy space. Teamwork Graph can suggest recent items with AI, assistant, chatbot, copilot or LLM in their summaries. Choose **Check** beside a suggestion. If an item is missing, indexed late or in another space, enter its Jira key and choose **Check issue**.

Verify the returned title and use the table above to enter the declaration and stage. For IT, tick **Unknown retention**. Select **Register or update project** for each task. Reload Jira and verify four saved entries. Checking an issue alone never registers it.

## 3. Simulate the change

Enter 30 in **Proposed maximum (days)** and choose **Preview Impact**.

| Project | Expected outcome | Recommendation |
| --- | --- | --- |
| Support | Newly affected, 60 days over | Operational review first |
| HR | Newly affected, 30 days over | Review the implementation |
| Finance | Unaffected | No retention change |
| IT | Insufficient data | Ask the owner to clarify |

Expect two newly affected, one unaffected and one insufficient. The other counts should be zero. Try 90 again to see three unaffected and one unknown. No comments should be created.

With Rovo enabled, choose **Ask ContextIntake AI**. Ask “What happens if the maximum for [policy key] changes to 30 days?” Substitute the real key. Compare the answer with the preview.

## 4. Publish once

Preview 30 again. Enter “Align retention with our 30-day support investigation window.” Check **Confirm publication and Jira comments** and click **Publish Change**. Keep the panel open until delivery finishes. Inspect **Policy history** for the original 90 days and version 2 at 30 days.

Check Activity → Comments on each target. Expect one operational request on Support, an implementation request on HR and a clarification on IT. Finance should receive none. If a notice fails, inspect the target's existing comments and permissions before using **Check comments and retry**.

## 5. Close one review

On HR, open **View app actions → ContextIntake**. Choose **Acknowledge review**, enter 30 and add “Reduced HR log expiry to 30 days in the test configuration.” Choose **Resolve review**. Refresh the policy panel. Expect one of three reviews resolved, HR at 30 days and two pending requests. Previewing 30 again should prevent an unchanged publication.

Ask the Rovo agent which reviews are outstanding for the policy key. Then open Support and ask why it needs an operational review. Verify the response identifies a released project with a 90-day declaration and a 30-day maximum.

## Troubleshooting

- If a new dependency is missing from the project panel, refresh after indexing and verify access to the policy.
- If the preview is stale, refresh, review current declarations and preview again.
- If Rovo or Graph is unavailable, continue with manual keys and the dashboard. Check site access with an administrator.
- For a fresh run, create new test tasks. Reusing a published policy preserves its history.
