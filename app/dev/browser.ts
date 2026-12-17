// Local only. Real panel and resolvers, in-memory Forge boundary from flow tests.
import { readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { build } from 'esbuild'
import { dayNow } from '../src/learning/taxonomy'
import { db, fixtureContext, handlers } from './fixture'

process.env.DEFENDABLE_RESOURCES = JSON.stringify({sample:{Confluence:'https://sample.atlassian.net/wiki/spaces/ENG',Jira:'https://sample.atlassian.net/jira/projects/DEV'},repo:{pages:{timeouts:'https://sample.atlassian.net/wiki/spaces/ENG/pages/123#Timeouts'}}})
process.env.DEFENDABLE_RETENTION_DAYS = '60'
process.env.DEFENDABLE_GROUP = 'sample,second'
const port = 5197
const origin = 'http://127.0.0.1:' + port
// Only this local process contains synthetic cohorts. Production cannot seed KVS.
for (let i = 0; i < 12; i++) {
  for (const age of [0, 30, 60]) {
    db.set('learning:v1:history:' + age + ':' + i, {day: dayNow()-age, series:'demo',size:'short',participant:'actor-'+i%6,
      signals:[{concept:'timeouts',outcome: age === 0 ? 'clear' : 'open'}],requests:{}})
  }
  db.set('learning:v1:second:' + i, {day:dayNow(),participant:'member-'+i%6,
    signals:[{concept:'timeouts',outcome:'open'}],requests:{}})
  db.set('learning:v1:sample:' + i, { day: dayNow(), participant:'actor-' + i%6,
    signals: [{ concept: 'timeouts', outcome: 'open' }, { concept: 'contracts', outcome: 'clear' }, { concept: 'transactions', outcome: 'clarified' }],
    requests: { timeouts: 'talk' } })
}
createServer(async (req, res) => {
  if (req.headers.host !== '127.0.0.1:' + port) return res.writeHead(403).end()
  const url = new URL(req.url!, origin)
  if (req.method === 'POST') {
    if (req.headers.origin !== origin) return res.writeHead(403).end()
    let body = ''
    for await (const chunk of req) body += chunk
    const { name, payload } = JSON.parse(body)
    const resolve = handlers.get(name)
    if (!resolve) return res.writeHead(404).end()
    const context = fixtureContext(url.searchParams, name)
    return res.end(JSON.stringify(await resolve({ context, payload })))
  }
  if (url.pathname === '/speech.js') {
    res.setHeader('Content-Type', 'application/javascript')
    return res.end(readFileSync(new URL('./speech.js', import.meta.url)))
  }
  if (url.pathname === '/') {
    const speech = url.searchParams.has('speech') ? '<script src="/speech.js"></script>' : ''
    res.setHeader('Content-Type','text/html; charset=utf-8')
    const width = url.searchParams.has('small') ? 310 : url.searchParams.has('wide') ? 1040 : 544
    return res.end('<link rel="stylesheet" href="/main.css"><main style="width: min(' + width + 'px, 100%)" id="app"></main>' + speech + '<script type="module" src="/main.js"></script>')
  }
  const result = await build({entryPoints:['static/main.tsx'], bundle:true, write:false, outdir:'out', format:'esm', jsx:'automatic', loader:{'.woff2':'dataurl'}, plugins:[{
    name:'local', setup(b) {
      b.onResolve({filter:/^@forge\/bridge$/}, () => ({path:'bridge',namespace:'mock'}))
      b.onLoad({filter:/.*/,namespace:'mock'}, () => ({contents:`
        import {setGlobalTheme} from '@atlaskit/tokens/set-global-theme'
        const params=new URLSearchParams(location.search)
        let fail=params.has('interrupted')
        export const view={getContext:async()=>{
          if(fail){fail=false;throw Error('Bridge unavailable')}
          return {moduleKey:params.has('team')?'defendable-insights':'defendable-panel'}
        },theme:{ enable:()=>setGlobalTheme({colorMode:location.search.includes('dark')?'dark':'light'}) }}
        export const router={open:async url=>{const output=document.createElement('output');output.textContent=url;document.body.append(output)},navigate:async url=>{if(params.has('blocked'))throw Error('blocked');await router.open(url)}}
        export const invoke=(name,payload)=>name==='sample:reflect' && params.has('offline') ? Promise.reject(Error('offline')) : fetch(location.href,{method:'POST',body:JSON.stringify({name,payload})}).then(r=>r.json())
      `,resolveDir:process.cwd()}))
    }
  }]})
  const file = result.outputFiles.find(f=>f.path.replaceAll('\\','/').endsWith(url.pathname))
  if (!file) return res.writeHead(404).end()
  res.setHeader('Content-Type',url.pathname.endsWith('.css')?'text/css':'application/javascript')
  res.end(file.contents)
}).listen(port,'127.0.0.1',()=>console.log(origin))
