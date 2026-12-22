# Defendable for Bitbucket Cloud

Explore the consequences of a change before review. Defendable asks short questions about the change, surrounding code and repository guidance. A private summary separates what you explained from what to revisit. Understanding a risk does not fix it.

[Installation and testing instructions for judges](JUDGING.md)

## Try it in an installed workspace

Open **Apps → Defendable** in a repository. Choose **Try a sample PR → Show what happens**. Move the slider to compare three and five failures. Open **See how the team learns → Prepare a 20-min talk** to try a fictional workshop. No PR, microphone or external integrations needed.

You can also type a sample answer (up to 1,000 characters) and select **Get private AI feedback**. Only this option sends the example and answer to Forge AI. Defendable stores no sample reflection, badge or team contribution. The timeline works even if AI is unavailable.

## Explore a real change

1. Open a pull request **you authored** with a readable text diff. In Overview expand **Defendable: explore your changes**. Allow Bitbucket read access if prompted.
2. Choose **Explore by typing** for an entirely silent session. Alternatively, choose **Explore by voice** in a browser with speech support, grant microphone access and speak English. Voice recognition uses the browser's speech service. A browser can expose this API while its speech service is offline.
3. Answer and select **Continue** or press Ctrl+Enter (⌘+Enter on macOS). The limit is 4,000 characters per answer. Typing pauses active listening. Use the file link to inspect the diff. This pauses speech. If speech fails, continue by typing or select **Retry voice**. Reopening a voice session leaves it paused.
4. Use **Get a hint** or **Skip** when needed. After one answer, **Finish for now** gives you a private summary. Mark inaccurate notes with **Not accurate** before sharing. Expand **What went well** and follow the links to the diff. Verify the notes against the code. A partial review covers the first 60,000 characters of the diff. Code context is sampled, with up to six linked JS/TS files and a 24-request budget for that search.
5. Select **Preview badge** to see exactly what you would share, then optionally select **Share insights**. Anyone else with access to the PR can open the same panel to read the badge for the current commit. It contains the commit prefix, the topics explored and their locations, without personal evaluations. Skipped and dismissed topics are excluded. A badge shared by an older version stays hidden until the author shares again. The panel does not expose answers, quotes or private notes to reviewers.
6. Select **Stop sharing** to withdraw the badge. A visible reviewer panel checks every 15 seconds and when the tab becomes visible. Reload to request a fresh result. A new source commit hides the earlier badge. **Start a new reflection** removes the session and context after confirmation.

Defendable adds no merge check. Reviewers read the shared badge in the panel, which always reflects the author's current choice.

## Installation and development

Use a Bitbucket team workspace and a repository. A PR is only needed to explore a real change. A workspace admin installs the app. External testers need a [Forge distribution link](https://developer.atlassian.com/platform/forge/distribute-your-apps/) for a distributed version. This repository does not contain a public install link. Development access alone does not test distribution.

For contributors, use Node 24, npm, a signed-in Forge CLI and an app with Forge LLM access and billing configured. Opening the panel on a new pull request calls no model. Reopening an unfinished summary resumes writing it. Starting a reflection plans its questions with Forge AI. Starting again, from a second tab or after a lost response, returns the reflection that exists without charging. Two simultaneous first starts plan once. Run from this directory.

```sh
npm ci --ignore-scripts
npm audit
npm audit --omit=dev
npm run check
npm test
npm run build:ui
forge lint
forge deploy --non-interactive -e development
forge install list --non-interactive -e development
```

For a new development workspace, use the actual Bitbucket workspace URL in place of WORKSPACE.

```sh
forge install --non-interactive --site https://bitbucket.org/WORKSPACE --product bitbucket --environment development
```

The manifest requests pull request read access, repository read access and Forge app storage. Bitbucket reads run as the signed-in user. Forge KVS stores the session and context per account, repository and PR. Unfinished reflections and PR context expire 30 days after starting. Completing a reflection discards the stored diff and repository context. A summary and its badge expire 90 days after the last saved change. Viewing them does not extend that period. Feedback stays in the private summary. Contributing to repository trends is optional and separate from badge sharing. Confluence and Jira are optional destinations. When browser storage is available, an unsent draft is scoped to the tab, session and turn. Sending or resetting clears that draft in the active tab.

## Optional settings

None is required. They are Forge environment variables, shared by every installation of that environment; redeploy after a change. Identify repositories by UUID, without braces.

| Variable | Meaning |
| --- | --- |
| `DEFENDABLE_RETENTION_DAYS` | How long new team contributions live: 30, 60 or 90 days (default 90). |
| `DEFENDABLE_GROUP` | A comma-separated group of 2 to 5 repositories of one workspace that share a team view. Each reader needs access to all of them. |
| `DEFENDABLE_RESOURCES` | A JSON object, keyed by repository, of the Confluence and Jira links offered with a draft. |

## AI usage limits

Forge AI calls are bounded so a workspace cannot run up an unexpected bill. Each account can start 5 reflections and get 10 sample AI answers per UTC day, within 50 and 100 per installation. A reflection already started always finishes. A start uses its daily slot once access and the diff are checked, even if the AI call then fails, so retries stay bounded. While answering, a reflection may use 3 model calls per planned topic. Past that, no pause is judged: the answer ends only when you select **Continue**, and that topic stays out of team trends. The summary has 2 attempts of its own. If both fail, you get a private summary without AI that shows your answers on each topic; it cannot be shared as a badge or contributed to the team. A second tab never pays for work already running: it waits and shows the result. When a daily limit is reached, the panel says so; saved reflections and the sample walkthrough stay available. The counters hold only a number per account and per day, and expire after 2 days. These are provisional pilot limits in [src/quota.ts](src/quota.ts) and [src/session.ts](src/session.ts).

## Verification

- `npm test` includes `src/flow.test.ts`, which exercises the interview controller and production resolvers with simulated Forge SDKs. No credentials or model spend are needed for these tests.
- `src/operations.test.ts` holds model calls open or makes them fail, to prove that each paid operation runs once across tabs, that an outage still ends in a readable summary, and that past the AI allowance only Continue moves on.
- Code quality: every function stays under a cyclomatic complexity of 10, with no duplicated blocks. The Node tests cover the server modules; they do not instrument the React views, so for the views this bar is complexity only, and their behavior is checked in the local browser fixture below.
- `node --import tsx dev/browser.ts` runs the panel and resolvers with in-memory fixtures at http://127.0.0.1:5197/?pr=7. Append `&review` for the simulated reviewer or `&dark` for dark mode. Use `&small` to constrain the panel to 310 px, `&interrupted` to fail the first context request, or add `&pushed` to a saved session URL to simulate a new source commit.
- In that local server only, `&speech` substitutes synthetic browser speech and adds controls for phrases, aborts and network failures. Use `&review&deny` on a separate tab to revoke simulated PR access and close that tab before testing `&review&restore`. Use `&review&expired` to simulate delayed storage cleanup. All flags act on the selected synthetic PR. Restart the fixture to clear synthetic data.
- Visit http://127.0.0.1:5197/?team for the empty repository or add `&repo=sample` for local synthetic data. For the full threshold test, complete and contribute on `?pr=1&repo=team` through `?pr=12&repo=team` (six simulated authors). Check `?team&repo=team` after 11 and 12 contributions and again after withdrawing one. Restart the process to clear local data.
- `node dev/serve-gallery.mjs` previews UI states at http://localhost:5199/dev/gallery.html. Add `?theme=dark` for dark mode.
- In development also try a second tab with an older question, a reload with an unsent draft and a deliberately incorrect answer. Confirm that a stale answer stays separate from the next question.
- Verify sharing in another account with PR read access. Test private, shared, withdrawn and changed-commit states. Use a disposable PR for changes to commits. Verify the production install flow separately before submission.

## Team insights

On an eligible finished reflection, expand **Help your team learn** to review the exact topics and outcomes. Optionally suggest a talk or a guide. Nothing enters repository trends until you choose **Contribute these signals**. Withdraw in the same place. Starting over or dismissing a note also removes the contribution. Earlier reflections without topic tags remain private.

Each contribution is a separate Forge KVS record for up to 90 days. It contains a UTC day, a repository-specific pseudonym derived with a secret, topic/outcome pairs, optional requests, coarse change size and the model/prompt revision. The private session keeps a pointer for withdrawal. This is pseudonymous data. No code, answers, links, account IDs or free text are copied to the team records. Unknown, skipped, assisted, disputed and conflicting signals are excluded. A topic counts once per reflection.

**Apps → Defendable** is available to repository readers. Each topic needs at least five participants and twelve discussions in the last 30 days, falling back to 90 days. At most three discussions per person count toward that minimum. The pattern averages participants equally. A strength requires 75% clear, an open or clarified pattern requires 40%, and any specific pattern or request needs five supporters. Trends are recomputed on read, so withdrawals may take a moment to appear in Forge queries. There are no personal scores or saved trend snapshots.

Up to three recommendations include editable, template-based talk outlines or guide drafts. Copy the text before leaving the page. Drafts are local until copied. Expand **Use in Confluence or Jira** to review a destination and open it. Paste in the editor and review before publishing or creating a task. The empty-state example is generated in the browser and never written to storage.
