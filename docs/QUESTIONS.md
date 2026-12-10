# Defendable's questions

The problem: a team slowly loses its understanding of its own code. This is called comprehension debt. AI-generated code speeds it up: code gets produced faster than it gets understood. Defendable finds what the author of a PR has not understood, before the merge, and helps them go further. It is not an exam.

## What managers and tech leads say (research of December 10, 2026)

- **The symptom shows in the PR.** Reviewers approve because the tests pass, without being able to describe how the code fails. Descriptions say *what* changes, not *why* the design holds ([dev.to, comprehension debt](https://dev.to/tamizuddin/ai-comprehension-debt-the-hidden-maintenance-crisis-of-ai-generated-code-and-how-to-pay-it-down-2nhk), [Faros AI](https://www.faros.ai/blog/comprehension-debt-in-software-engineering)).
- **What tech leads ask of the author.** Explain the change simply, explain the contracts and the failure paths; the "explain-any-hunk" rule: if you point at any piece and the author cannot explain it, the PR is not ready ([dev.to, comprehension debt](https://dev.to/tamizuddin/ai-comprehension-debt-the-hidden-maintenance-crisis-of-ai-generated-code-and-how-to-pay-it-down-2nhk), [thoughtbot](https://thoughtbot.com/blog/how-to-review-ai-generated-prs)).
- **Defending choices.** Review guides ask to discuss the trade-offs and the alternative set aside; a good question: "what would you have to believe to choose this approach?" ([thoughtbot, review guide](https://raw.githubusercontent.com/thoughtbot/guides/master/code-review/README.md), [MIT handbook](https://engineering.ol.mit.edu/handbook/delivering/code-review/), [freeCodeCamp](https://www.freecodecamp.org/news/how-to-make-effective-decisions-by-comparing-alternatives-99ab7d4388bb/)).
- **The impact on the rest of the code.** Checklists ask whether the change affects other teams or other parts of the system ([code review checklist](https://www.Github.com/mgreiler/code-review-checklist)).
- **The mental map fades.** When AI writes the feature, the team skips the slow work that builds its understanding of the code; reading does not teach as much as writing ([Addy Osmani](https://addyosmani.com/blog/comprehension-debt/), [Hacker News](https://news.ycombinator.com/item?id=44743115), [Sean Goedecke](https://www.seangoedecke.com/programming-with-ai-agents-as-theory-building), [Product Hunt](https://www.producthunt.com/p/general/ai-writes-fast-but-do-you-know-what-it-s-breaking)).

The figures these sources quote often come from tool vendors: they show a trend, not a measurement.

## What we take from it

1. **The code around the change.** Besides the diff, the model reads the existing code linked to the PR (`app/src/related-code.ts`): the local modules the changed files import (what the PR relies on) and the neighbouring files that import a changed file (what the PR affects). At least two questions are about it when there is some.
2. **The choices.** Why this way and not another, what it costs, when it would stop being the right choice. At least two questions.
3. **What happens when**: a failure, slowness, a retry, a duplicate, two things at once, an edge input, or a promise of the description that the code does not keep.

And so that it stays a conversation, not an interrogation:

- 5 to 10 questions depending on the size of the change (5, plus one for each 40 added lines);
- one idea per question, 20 words at most, never two questions joined by "and";
- one follow-up at most per question, in the tone of a curious teammate;
- it starts with an easy question about what the change is for;
- the summary says what to re-read, names the existing file involved and suggests a concrete next step.

These rules do not live in the prompt alone: on the first try in Bitbucket, the model asked a compound question and no question about choices. So the answer format asks for an opening question, then one list per kind (at least 2 "choice", 1 "around", 1 "what_if"), which the server asks in turn (`app/src/llm-output.ts`). A compound question (two question marks, or "and what…") is dropped as long as at least 3 remain. The model is not asked again: the resolver has about 25 seconds and a plan already takes about fifteen.

Known limit: only JavaScript and TypeScript relative imports are followed.
