// Entry of the panel: Bitbucket's theme (light or dark, its --ds-* tokens) is
// applied before the first render, as Forge asks, then the app mounts.
import '@atlaskit/css-reset'
import { createRoot } from 'react-dom/client'
import { view } from '@forge/bridge'
import { App } from './app'

const root = document.getElementById('app')
if (root) {
  void view.theme
    .enable()
    .catch(() => {})
    .finally(() => createRoot(root).render(<App />))
}
