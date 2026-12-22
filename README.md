# Defendable

**Understand the code you ship.** With AI we ship more code than ever, while reviewing it and knowing the codebase keep getting harder. Defendable is a Forge app for Bitbucket Cloud that asks the author a few private questions about their own pull request, before review, including about the code around the change. A private summary points at what is worth a second look. Built for Atlassian Codegeist 2026.

## Try it (for judges)

**Install.** As the admin of a Bitbucket Cloud **shared team workspace** (Forge apps do not install on personal workspaces), open the installation link supplied with the submission and confirm the permissions. No API key, microphone or other setup is needed.

**In one minute, without a pull request**

1. In any repository, open **Apps → Defendable** in the sidebar, then **Try a sample PR → Show what happens**. The code checks the event ID before shipping: why could one payment still trigger two shipments?
2. Move **Adjust failed attempts** from five to three and watch the timeline change. This part uses no AI.
3. To try the AI, choose **Back to question**, type a thought and select **Get private AI feedback**.
4. Choose **See how the team learns → Prepare a 20-min talk**. The team data is fictional and nothing is published.

**On your own code**

1. Open a pull request **you authored** with a text change. In **Overview**, expand **Defendable: explore your changes**.
2. Choose **Explore by typing**, or **Explore by voice** in a browser with speech recognition, in English.
3. Answer in your own words and select **Continue**. **Get a hint** and **Skip** are there if you need them. **Finish for now** gives you the summary after one answer or more.
4. **Preview badge** shows exactly what reviewers would see if you share. **Help your team learn** adds topics, without your name or answers, to the team trends. Both are optional.

On someone else's pull request you only see the badge its author chose to share.

## What happens to your data

- **Private by default.** Reviewers never see answers, quotes or notes. A shared badge lists the topics explored, for the current commit only, and can be withdrawn.
- **What the AI reads:** the diff (first 60,000 characters), the repository's guidance, and up to six linked JS/TS files, within 24 reads for that search. It never scans the whole repository.
- **What is stored:** your Atlassian account ID with your answers and your summary, in Forge storage, which Atlassian hosts. The text goes to Forge AI; spoken answers go through the browser's own speech service. Nothing is sent to a server of ours.
- **How long it is kept:** unfinished reflections, 30 days; summaries and badges, 90 days after the last change. The stored diff is deleted when you finish. **Start a new reflection** deletes the current one, with its badge and team contribution, at any time.
- **Team trends** hold topics and outcomes under a pseudonym: no code, answers, names or links. A topic appears after at least 5 people and 12 discussions. There are no personal scores.
- **Questions or requests about your data:** [open an issue](https://github.com/Mirak29/defendable-forge/issues), without personal details.

## AI costs and limits

Forge bills AI calls to whoever deploys the app, so Defendable has daily limits. The defaults are the budget **we** chose for our own deployment. If you deploy your own, set yours:

| Forge variable | Default | Meaning |
| --- | --- | --- |
| `DEFENDABLE_DAILY_REFLECTIONS` | `5,50` | Reflections started per day: per person, per workspace |
| `DEFENDABLE_DAILY_SAMPLES` | `10,100` | AI answers on the sample per day: per person, per workspace |

```sh
forge variables set -e production DEFENDABLE_DAILY_REFLECTIONS 20,500
forge deploy -e production
```

Days are counted in UTC. A reflection already started can always finish. If the AI fails while writing the summary, you still get your own answers, topic by topic.

## Development

The app is in `app/`: `manifest.yml` (modules and permissions), `src/` (resolvers, prompts, context, quotas and storage, with their tests) and `static/` (the React panels). It needs Node 24 and, to deploy, the Forge CLI with Forge LLM access.

```sh
cd app
npm ci --ignore-scripts
npm run check && npm test
npm run build:ui
forge deploy -e development
```

`node --import tsx dev/browser.ts` runs the panels locally on simulated data, at http://127.0.0.1:5197/?pr=7. No account or AI credit is needed.

Other optional Forge variables (repositories are identified by UUID):

| Variable | Meaning |
| --- | --- |
| `DEFENDABLE_RETENTION_DAYS` | How long new team contributions are kept: 30, 60 or 90 days (default 90). |
| `DEFENDABLE_GROUP` | 2 to 5 repositories of one workspace, comma-separated, that share a team view. |
| `DEFENDABLE_RESOURCES` | JSON, keyed by repository: the Confluence and Jira links offered with a draft. |
