// Entry of the panel: Bitbucket's theme (light or dark, its --ds-* tokens)
// is applied before the first render, as Forge asks, and the panel speaks
// the language of the person's Bitbucket. The text font is loaded first too,
// so that Forge sizes the panel for the text as it will stay (see font.ts).
import '@atlaskit/css-reset'
import { createRoot } from 'react-dom/client'
import { view } from '@forge/bridge'
import { App } from './app'
import { langOfLocale } from './copy'
import { waitForTextFont } from './font'

const root = document.getElementById('app')
if (root) {
  void Promise.all([
    view.theme.enable().catch(() => {}),
    view.getContext().catch(() => null),
    waitForTextFont(document.fonts, 1000),
  ]).then(([, context]) => createRoot(root).render(<App locale={langOfLocale(context?.locale)} />))
}
