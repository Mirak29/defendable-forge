# Defendable

**Understand the code you ship.** With AI we ship more code than ever, while reviewing it and knowing the codebase keep getting harder. Defendable is a Forge app for Bitbucket Cloud that asks the author a few private questions about their own pull request, before review, including about the code around the change. A private summary points at what is worth a second look. Built for Atlassian Codegeist 2026.

- **Judges:** [install and test Defendable](app/JUDGING.md)
- **What it does and how to use it:** [app/README.md](app/README.md)
- **Admin and data handling:** [app/ADMIN.md](app/ADMIN.md)
- **Design decisions:** [docs/DESIGN.md](docs/DESIGN.md) · **How questions are chosen:** [docs/QUESTIONS.md](docs/QUESTIONS.md)

## Layout

- `app/manifest.yml`: Forge modules, permissions and resolvers
- `app/src/`: resolvers, prompts, context gathering, quotas and storage (Node.js, TypeScript), with tests next to the code
- `app/static/`: the Custom UI panels (React, Atlaskit)

## Run the tests

```sh
cd app
npm ci
npm test
```
