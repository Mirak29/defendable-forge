import { useState } from 'react'
import { router } from '@forge/bridge'
import Button from '@atlaskit/button/new'
import Link from '@atlaskit/link'
import { Stack, Text } from '@atlaskit/primitives'
import { editor, task, type Product, type Resources } from '../src/learning/actions'
import type { Suggestion } from '../src/learning/recommendations'

export function Reference({ href }: { href?: string }) {
  const [failed, setFailed] = useState(false)
  if (!href) return null
  return <div>
    <Link href={href} onClick={event => {
      event.preventDefault()
      void router.open(href).catch(() => setFailed(true))
    }}>Read in Confluence ↗</Link>
    {failed && <p role="status">Open this link manually if you have access. {href}</p>}
  </div>
}

const products = {
  Confluence: {label:'Confluence space or parent page', path:'wiki/spaces/ENG', button:'Confluence editor',
    help:'Paste in the new draft. Review before publishing.', done:'Copied. Paste into the page and review before publishing.'},
  Jira: {label:'Jira project', path:'jira/projects/ENG', button:'Jira project',
    help:'Choose Create, then paste the title and description. Nothing is filed automatically.', done:'Copied. Choose Create in Jira and review the task before saving.'}
}

function Transfer({ product, initial, text }: { product: Product; initial?: string; text: string }) {
  const [input, setInput] = useState(initial ?? '')
  const [message, setMessage] = useState('')
  const url = editor(product, input.trim())
  const {label, path, button, help, done} = products[product]
  const transfer = async () => {
    if (!url) return
    try {
      await navigator.clipboard.writeText(text)
    } catch {
      setMessage('Clipboard blocked. Copy the text manually before opening the destination.')
      return
    }
    try {
      await router.open(url)
      setMessage(done)
    } catch { setMessage('Copied. Opening was cancelled or blocked. You can paste manually.') }
  }
  return <Stack space="space.075">
    <label>{label} URL
      <input type="url" value={input} placeholder={'https://team.atlassian.net/' + path}
        onChange={e => {setInput(e.target.value); setMessage('')}} />
    </label>
    {input && !url && <span role="alert">Use an Atlassian Cloud {label.toLowerCase()} link.</span>}
    <Text size="small" color="color.text.subtle">{help}</Text>
    <div><Button isDisabled={!url || !text.trim()} onClick={() => void transfer()}>Copy &amp; open {button} ↗</Button></div>
    <span role="status">{message}</span>
  </Stack>
}

export function Handoff({ item, text, links }: { item: Suggestion; text: string; links?: Resources }) {
  const [product, setProduct] = useState<Product>('Confluence')
  const [issue, setIssue] = useState(() => task(item.concept, item.format))
  return <details className="def-handoff">
    <summary>Use in Confluence or Jira</summary>
    <Stack space="space.100">
      <label>Destination
        <select value={product} onChange={e => setProduct(e.target.value === 'Jira' ? 'Jira' : 'Confluence')}>
          <option>Confluence</option><option>Jira</option>
        </select>
      </label>
      {product === 'Jira' && <label>Task preview<textarea rows={5} value={issue} onChange={e => setIssue(e.target.value)} /></label>}
      <Transfer key={product} product={product} text={product === 'Jira' ? issue : text} initial={links?.[product]} />
    </Stack>
  </details>
}
