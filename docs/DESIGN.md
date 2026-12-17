# Visual integration: the Defendable panel and the Atlassian Design System

Studied, then applied on 2026-12-09. Sources: atlassian.design (foundations, content, accessibility), the Forge docs (theming, Custom UI), the real API of the installed Atlaskit packages, and measurements of the panel in Bitbucket. Every state of the panel can be reviewed in the local gallery (section 6).

## 1. The technical choice
| Option | Rendering | Voice (microphone, recognition) | Verdict |
|---|---|---|---|
| UI Kit (`@forge/react`, native rendering) | Native, perfect | ❌ no access to browser APIs | Impossible for the voice core |
| Custom UI with hand-written HTML/CSS | Approximate | ✅ | Dropped |
| **Custom UI + React + Atlaskit** | **Bitbucket's own components** | ✅ | **Chosen** |

- Packages: `react@18` (Atlaskit packages require React 18 at most), `@atlaskit/tokens`, `css-reset`, `primitives`, `button`, `form`, `textarea`, `section-message`, `lozenge`, `spinner`, `heading`, `link`, `icon`.
- Atlaskit injects its styles at runtime: the manifest allows `permissions.content.styles: ['unsafe-inline']`. This is not egress: the app stays eligible for Runs on Atlassian.
- `view.theme.enable()` **before** the first render: Forge sets `data-color-mode` and Bitbucket's `--ds-*` variables. No hard-coded colours, only tokens: dark mode follows on its own.
- **Font**: the tokens ask for "Atlassian Sans", which the iframe does not get (it fell back to Segoe UI). Atlassian Sans is derived from Inter: the panel ships Inter (SIL OFL licence, `static/fonts/`, 133 KB) under the family name "Atlassian Sans". The tokens find it without any external call, so Runs on Atlassian is kept.
  The first render waits for this font, one second at most (`static/font.ts`). Forge measures the frame height when the content changes, not when a font arrives late. Inter is wider than Segoe UI: without this wait, the last line of the panel was cut off.

## 2. Foundations to follow
- **Colours**: `color.text` (body), `color.text.subtle` / `color.text.subtlest` (secondary), `color.link`, `color.border`, `color.icon.discovery` (AI mark). Pick a token for its **meaning**, never for its hue. No information carried by colour alone: every status has a label.
- **Spacing** (8 px base): `space.050` 4 · `space.100` 8 · `space.150` 12 · `space.200` 16. Nothing in raw px.
- **Typography**: `font.body` 14/20 (default), `font.body.small` 12/16 (sparingly), `font.body.large` 16/24 (the question), `font.heading.xsmall` 14/20.
- **Radii**: `radius.large` 8 for the summary cards; components keep their own.
- **Alignment**: measured in Bitbucket, the panel content starts 8 px below its title, flush left with the description text. So the panel has no left margin and no frame; only 4 px at the bottom so the focus ring is not cut.
- **Accessibility**: 4.5:1 contrast; semantic HTML (`label`, `ul`); everything works with the keyboard (Ctrl/⌘+Enter sends); what changes is announced (`aria-live="polite"`, `role="status"`).

## 3. Writing rules (Atlassian content design)
- Sentence case everywhere. No exclamation marks, neither on screen nor in what the voice reads. No "please", "sorry", "OK", "Success".
- Buttons: imperative verb, 1 to 3 words, no article: Explain by voice, Explain by typing, Send, Pause, Resume, Repeat, Start over, Try again. The button that starts the conversation says what will happen, not just "Start".
- Error messages: a 3 to 4 word title; a body of 1 to 2 sentences, what happened then what to do.
- Practical tone: the person is in the middle of a code review, no winks.
- Numbers: "Question 2 of 4", never "2/4".
- The panel and the conversation are in English only. The person's own words are quoted with typographic quotation marks (“ ”).

## 4. Component by element
**Placement.** The panel stays a `bitbucket:repoPullRequestOverviewPanel`, right under the description. It is the only Forge location visible without a click that has room for a conversation. Forge cannot put anything next to Approve and Merge:
- the PR action (`repoPullRequestAction`) is only a line in the ••• menu and opens a modal that hides the code;
- the PR card would land at the bottom of the column, with the builds and the reviewers, because the new Bitbucket no longer has a right column;
- a merge check is visible to everyone, the opposite of "private".

**Title.** The panel adds **no title and no frame**: Bitbucket shows the manifest title at the top of the collapsible panel. This title says what the panel is for, even when collapsed: "Defendable: explain before you merge". Outside production, Bitbucket adds the environment name, for example "(default)".

| Element | Atlaskit component | Setting |
|---|---|---|
| Panel loading | `Spinner` | `size="small"`, accessible label "Loading" |
| Welcome text | `Text` | Three steps, an estimated duration and a private summary. A five-bar voice mark ties the screens together. |
| Start | `Button` | Explain by voice requests the microphone. Explain by typing runs without speech. |
| Long wait | `Spinner` + `Text` | Show what is loading and let the user return to the panel. |
| Privacy | `Text` | `small`, `color.text.subtlest` |
| Progress | AI icon + `Text` | A segmented strip and “Question 2 of 4” indicate the current topic. A follow-up keeps the same position. |
| Voice state | `Lozenge` right of the progress | Speaking `new` · Listening `inprogress` · Paused `default` · Thinking: `Spinner xsmall` + text. The voice mark animates during speech and listening unless reduced motion is requested. It indicates state, not volume. |
| Question | `Text` | the reaction or the welcome in `color.text.subtle`, then the question in `large` |
| Answer | `Label` + `TextArea` + `HelperMessage` | `resize="smart"`, 3 lines, 240 px at most; the help says what the panel does and what the person can do; with the microphone refused, it asks to type |
| Actions | Wrapping group | Send, Pause or Resume, Repeat; **a single primary button**. A blocked microphone leaves Send primary and Retry voice secondary. No `subtle` buttons: without a hover they read as plain text. |
| More options | native `details` | Holds Start a new reflection, under the actions in the conversation and at the end of the summary, so deleting is never next to Continue. |
| Confirmation | `Text` + inline `ButtonGroup` | "Start over? Your answers so far will be deleted." [Start over `danger`] [Cancel, focused] |
| Microphone problem | `SectionMessage` `warning` | one message per cause (blocked, missing, network, language, other), each says what to do |
| Server problem | `SectionMessage` | `error` for the unexpected, `warning` otherwise; Try again action, or Start over if the conversation expired |
| Summary title | AI icon + `Heading` | Private status and counts by outcome. The title takes focus when the summary finishes. |
| Summary points | `ul` of cards | `color.border` border, `radius.large`; Revisit and Not discussed stay visible. Understood is a native expandable section. |
| Point status | `Lozenge` | Revisit `moved` · Not discussed `default` · Understood `success` |
| Location | `Link` | opens the exact diff line (`<pr>/diff#L<file>T<line>`) through `router.navigate` in the summary. During a question, pause voice and use `router.open` to keep the interview available |
| Quote | `Text` with a left border | `color.text.subtle`, typographic quotation marks |
| Share | `Text` + bordered `Box` + `Button` | Preview badge isolates the badge from the private summary. Back to summary restores the topic list. Show to reviewers publishes it in the panel. Stop sharing withdraws it. |

**Reviewer panel.** A reviewer receives only the badge shared by the author for the current commit. A visible panel refreshes every 15 seconds. Defendable adds no merge check: Bitbucket caches check results beyond a change of consent, and a green check would read as an approval.

## 5. Behaviours reviewed
- The microphone is requested on the click on Explain by voice, not in the middle of the first question.
- After microphone failure, the panel focuses the answer and stays silent until an explicit voice action.
- A resumed conversation comes back paused: the browser requires a click before it may speak or listen.
- Taking up the voice again keeps what was already said or typed; typing pauses the voice, nothing is sent without Send.
- Repeat reads the question alone, without the welcome or the reaction.
- After 20 s of silence, the help reassures and says how to move on.
- The summary is requested once per conversation, then only on Try again.
- These rules live in `static/interview.ts`, tested without a browser (`src/interview.test.ts`).

## 6. Reviewing the design
`node dev/serve-gallery.mjs` (in `app/`) then http://localhost:5199/dev/gallery.html: every state of the panel in a replica of the Bitbucket section, with `?theme=dark` and `?state=<n>` to isolate one state.

## 7. Open points
- Bundle weight: 780 KB of minified JavaScript at load (1.1 MB before splitting), 70 KB of CSS, 133 KB of font. The colour themes (about 300 KB) are split into chunks loaded on demand: only the theme shown is downloaded. The rest comes mostly from React (127 KB) and Atlaskit's feature-flag client (about 190 KB), which we keep.
