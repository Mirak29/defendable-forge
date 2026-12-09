// Entry of the panel: Bitbucket's theme (light or dark, its --ds-* tokens)
// is applied before the first render, as Forge asks, and the panel speaks
// the language of the person's Bitbucket.
import '@atlaskit/css-reset'
import { createRoot } from 'react-dom/client'
import { view } from '@forge/bridge'
import { App } from './app'
import { langOfLocale } from './copy'

const root = document.getElementById('app')
if (root) {
  void Promise.all([view.theme.enable().catch(() => {}), view.getContext().catch(() => null)]).then(([, context]) =>
    createRoot(root).render(<App locale={langOfLocale(context?.locale)} />),
  )
}
