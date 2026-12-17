import { concepts, known, type Concept } from './taxonomy'

export type Product = 'Confluence' | 'Jira'
export type Resources = {
  Confluence?: string
  Jira?: string
  pages: Partial<Record<Concept, string>>
}

// Only open an existing destination. Never put the draft, a token, or the
// original link's tracking parameters in a URL, even on the same Cloud site.
const routes = {
  Confluence: /^\/wiki\/spaces\/[~\w-]+(?:\/(?:overview|pages\/\d+(?:\/[^/]+)?))?\/?$/,
  Jira: /^\/(?:jira\/(?:software\/(?:c\/)?|core\/|servicedesk\/)?projects\/[A-Z][A-Z0-9_]*(?:\/(?:boards\/\d+|summary|list|backlog))?|browse\/[A-Z][A-Z0-9_]*)\/?$/,
}
export function destination(product: Product, input: unknown) {
  if (typeof input !== 'string' || input.length > 1000) return
  if (!/^https:\/\/[a-z0-9][a-z0-9-]*\.atlassian\.net\//i.test(input)) return
  const url = new URL(input)
  if (!routes[product].test(url.pathname)) return
  return url.origin + url.pathname + (product === 'Confluence' ? url.hash : '')
}

// Mappings are supplied by the installation operator. Never accept a source
// from a model, PR branch or other repository.
export function resources(repo: string, raw = process.env.DEFENDABLE_RESOURCES): Resources | undefined {
  if (!raw) return
  try {
    const entry = JSON.parse(raw)[repo.replace(/[{}]/g, '')]
    if (!entry || typeof entry !== 'object') return
    const pages: Resources['pages'] = {}
    for (const [id, value] of Object.entries(entry.pages ?? {})) {
      const link = destination('Confluence', value)
      if (known(id) && link) pages[id] = link
    }
    return { pages, Confluence: destination('Confluence', entry.Confluence), Jira: destination('Jira', entry.Jira) }
  } catch { return }
}

export function task(id: Concept, format: 'talk' | 'doc') {
  const topic = concepts[id][1]
  return format === 'talk'
    ? 'Organize a 20-minute workshop on ' + topic + '\n\nWalk through an example together. Record one agreed change to tests or documentation and share the notes.'
    : 'Write a team guide on ' + topic + '\n\nConfirm the team convention, add a worked example and a review checklist, then ask a teammate to verify the guide.'
}

export function editor(product: Product, input: string) {
  const safe = destination(product, input)
  if (!safe || product === 'Jira') return safe
  const page = new URL(safe)
  const [, , , space, type, id] = page.pathname.split('/')
  const params = new URLSearchParams({ spaceKey: space! })
  if (type === 'pages' && id) params.set('parentPageId', id)
  params.set('withFallback', 'true')
  return page.origin + '/wiki/create-content/page?' + params
}
