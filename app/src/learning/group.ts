import { type Insight, aggregate } from './aggregate'
import { contributions } from './store'
import { Problem } from '../types'
import { requireReadable, type Get } from '../pr-context'

export function members(repo: string) {
  const ids = process.env.DEFENDABLE_GROUP?.split(',').map(s => s.trim()) ?? []
  if (ids.length < 2 || ids.length > 5 || new Set(ids).size !== ids.length) return
  if (!ids.every(id => /^[a-z0-9-]{1,64}$/i.test(id))) return
  if (ids.includes(repo.replace(/[{}]/g,''))) return ids
}

export async function readable(get: Get, workspace: string, id: string) {
  const res = await get('/2.0/repositories/' + encodeURIComponent(workspace) + '/' + encodeURIComponent(id))
  requireReadable(res.status)
  return res
}

// Intersect only results that each repository already exposes to this reader.
// Never merge participant identifiers or allow arbitrary subsets.
function intersect(reports: Insight[][]) {
  return reports[0]!.flatMap(first => {
    const matches = reports.map(report => report.find(item =>
      item.concept === first.concept && item.kind === first.kind && item.period === first.period))
    if (matches.includes(undefined)) return []
    const request = matches.every(item => item?.request === first.request) ? first.request : undefined
    return [{...first, request}]
  })
}

export async function groupReport(get: Get, workspace: string, repo: string) {
  const ids = members(repo)
  if (!ids) throw new Problem('access')
  const names = await Promise.all(ids.map(async id => {
    const key = repo.startsWith('{') ? '{' + id + '}' : id
    const res = await readable(get, workspace, key)
    const data = JSON.parse(res.text)
    if (data.uuid?.replace(/[{}]/g,'') !== id || typeof data.name !== 'string') throw new Problem('access')
    return data.name as string
  }))
  const reports = await Promise.all(ids.map(async id => aggregate(await contributions(id))))
  return { insights: intersect(reports), names }
}
