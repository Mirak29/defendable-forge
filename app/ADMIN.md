# Defendable pilot guide

## First use

1. Use a Bitbucket Cloud team workspace. Install the Forge app as a workspace admin. Use the existing development installation for testing. See [setup and checks](README.md).
2. Open **Apps → Defendable → Try a sample PR**. Choose **Show what happens** or type an answer for optional Forge AI feedback. **See how the team learns** shows fictional contributions with local drafts. This example never publishes or opens an external editor.
3. Open a pull request you authored. Expand **Defendable: explore your changes** and choose typing or voice. Nothing calls Forge AI until you choose.
4. Answer once, choose **Finish for now** and review your private notes. Choose whether to contribute under **Help your team learn**. Sharing a badge is a separate choice.
5. To withdraw, return to the same summary and choose **Team learning → Withdraw contribution**. Starting over removes the entire reflection including the badge. A copied document remains under the destination product's controls.

## Optional settings for the Forge operator

No setting is required. Define variables in the intended Forge environment and redeploy that environment. These are operator-managed settings, shared by installations of that environment. Use repository UUIDs without braces, never slugs or secret links.

| Variable | Meaning |
| --- | --- |
| DEFENDABLE_RETENTION_DAYS | New voluntary contributions live for 30, 60 or 90 days. The default and invalid-value fallback are 90. Existing contributions retain their original expiry. This setting does not expire private sessions, shared badges or external documents. |
| DEFENDABLE_GROUP | A comma-separated fixed group of 2–5 repository UUIDs from one workspace. Empty disables the group view. |
| DEFENDABLE_RESOURCES | A JSON object keyed by repository UUID. Only configure URLs intended for all repository readers. Use stable concept keys from [taxonomy](src/learning/taxonomy.ts). |

Example resource mapping

```json
{
  "00000000-0000-0000-0000-000000000001": {
    "Confluence": "https://example.atlassian.net/wiki/spaces/ENG",
    "Jira": "https://example.atlassian.net/jira/software/projects/ENG/boards/1",
    "pages": {
      "timeouts": "https://example.atlassian.net/wiki/spaces/ENG/pages/123/Guide#Deadlines"
    }
  }
}
```

Use canonical Cloud space, parent page or project links. The operator must check section anchors and access. Defendable does not crawl Confluence. It displays curated links for matching topics. A user can paste a different destination for one transfer. The copy action overwrites the clipboard. No draft text is put into a URL. Confluence opens a standard page editor, Jira opens the selected project. Paste manually, set title and audience and confirm in the destination. If a page was moved or opening is blocked, use **Copy draft** and open the product manually.

## Interpreting signals

Each repository independently needs 5 people and 12 discussions per topic. The shared view checks access to every repository on every request. A missing permission blocks the entire shared report. Only already-visible matching topics, categories and time windows can cross this boundary. No pooled counts. Requests must also match in every repository.

Progress uses two or three non-overlapping 30-day windows ending today UTC. At least 80% of the union of contributors must appear in all compared windows. Each must qualify again on that returning cohort. The share of smaller changes may vary by up to 20 percentage points. The size proxy is a plan budget of up to three topics based on added lines. Complexity, team composition and question phrasing can still differ. A change after training does not establish causality. No historical snapshot survives a withdrawal. Bump the series revision when changing prompts or classification materially.

## Operations

- Look for `defendable.usage` in Forge logs. Sum the credits for priced responses by model. Count null values separately. These are estimates from reported tokens and the Forge model catalogue. Missing usage and failed calls cannot be reconciled as zero cost. Check billing before setting a budget. No question, answer or repository is included in that event.
- Opening the panel on a new pull request calls no model; reopening an unfinished summary resumes writing it. A repeated start returns the existing reflection without charging, and a second tab waits for a summary being written instead of paying again. A failed AI call still counts toward its limit. Plans are reused for the same PR head for an hour. Continue during an automatic check reuses that check's result. Daily and per-reflection limits are in `src/quota.ts` and `src/session.ts`. The team page, the sample walkthrough and templates require no model calls.
- Daily allowances per UTC day: 5 new reflections and 10 sample AI answers per account, 50 and 100 per installation. A started reflection never counts again and can always finish. Adjust `DAILY` in src/quota.ts after measuring real costs with `defendable.usage`.
- If a report is unavailable, verify repository access and group membership. Reload after rate limits or transient errors. Forge queries can lag withdrawals. If pricing is unavailable, reflections can continue.
- Unfinished sessions and their PR context expire 30 days after starting. Completing a reflection removes the context immediately. A completed reflection and badge expire 90 days after the last saved change, including a change of consent. Reads do not renew either period. The separate contribution lifetime is fixed when the author opts in.
- The server filters expired records on read and before a write. [Forge KVS](https://developer.atlassian.com/platform/forge/storage-reference/kvs-api/) may take up to 48 hours to physically remove records with a TTL. Records created before 14 December 2026 use a grace period starting that day. An author opening an active legacy record applies the remaining TTL. Untouched legacy records are filtered at expiry but may remain in storage without a TTL. Review legacy storage before expanding the pilot.
- In the local browser fixture use `?team&repo=sample` for a two-repository group, `?team&repo=history&dark` for three simulated periods, and `?team&repo=denied` for a denied reader. The fixture configures a 60-day lifetime for new contributions. No local test should write to a real product.

## Before external distribution

Keep distribution disabled during development. Validate a production install and upgrades in a separate workspace with explicit release approval. Verify author, reviewer and denied access using distinct accounts, real Jira project permissions and data deletion. Review scopes, dependency advisories, pricing, support, privacy, accessibility and the Marketplace listing with the owner before submission. Never publish sample customer data.

Run a voluntary pilot with multiple teams. Agree on retention before enrollment. Collect aggregate feedback on time to first useful discovery, repeat use, guides written, workshops held and operating cost. Record training dates separately. Compare only qualifying periods. Do not use these reports to assess individuals. Confirm willingness to pay with pilot sponsors before setting prices.

## Dependency review on 2026-12-14

The initial npm audit counted 5 high and 7 moderate findings, including affected dependents. With Node 24 and npm 11.21.3, a fresh install from the lockfile passed both `npm audit` and `npm audit --omit=dev` with zero findings. Forge Bridge remains on the 7.x line. Avoid forced downgrades.

The npm overrides pin prosemirror-view 1.44.4, css-what 8.1.0 and glob 15.0.3 (which resolves minimatch 11.0.13). Review each override when updating Atlaskit or Forge. Remove it once upstream resolves a patched version and `npm audit`, `npm run check`, `npm test`, `npm run build:ui` and `forge lint` still pass. The peer override for @atlaskit/analytics-next-stable-react-context 1.0.1 uses the application's React dependency. Its upstream metadata still targets React 16. Verify a clean install, npm ls --all and the actual provider/consumer and panel behavior whenever React or Atlaskit changes.

Earlier versions offered a merge check. It has been removed; the panel is the only place reviewers see a shared badge.
