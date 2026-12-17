// Entry of the panel: Bitbucket's theme (light or dark, its --ds-* tokens)
// is applied before the first render, as Forge asks. The text font is loaded
// first too, so that Forge sizes the panel for the text as it will stay
// (see font.ts).
import '@atlaskit/css-reset'
import Button from '@atlaskit/button/new'
import { createRoot } from 'react-dom/client'
import { view } from '@forge/bridge'
import { Insights } from './insights'
import { App } from './app'
import { waitForTextFont } from './font'

const container = document.getElementById('app')
if (container) {
  const root = createRoot(container)
  async function open() {
    root.render(<div role="status">Loading Defendable…</div>)
    try {
      const [context] = await Promise.all([
        view.getContext(), view.theme.enable().catch(() => {}), waitForTextFont(document.fonts, 1000),
      ])
      root.render(context.moduleKey === 'defendable-insights' ? <Insights /> : <App />)
    } catch {
      root.render(<div role="alert">
        Could not connect to Bitbucket. <Button onClick={() => void open()}>Try again</Button>
      </div>)
    }
  }
  void open()
}
