// Serves the gallery of panel states, rebuilt on each request:
// http://localhost:5199/dev/gallery.html (?theme=dark, ?state=<n>).
import * as esbuild from 'esbuild'
import { fileURLToPath } from 'node:url'

const app = fileURLToPath(new URL('..', import.meta.url))
const ctx = await esbuild.context({
  absWorkingDir: app,
  entryPoints: ['dev/gallery.tsx'],
  bundle: true,
  format: 'esm',
  jsx: 'automatic',
  loader: { '.css': 'css' },
  define: { 'process.env.NODE_ENV': '"development"' },
  outdir: 'dev/out',
  write: false, // served from memory, nothing lands in the repository
  logLevel: 'warning',
  // Outside Bitbucket the real bridge throws on load; links only need router.open.
  plugins: [{
    name: 'bridge',
    setup(b) {
      b.onResolve({ filter: /^@forge\/bridge$/ }, () => ({ path: 'bridge', namespace: 'stub' }))
      b.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({ contents: 'export const router = { open: async () => {}, navigate: async () => {} }' }))
    },
  }],
})
const { port } = await ctx.serve({ servedir: app, port: 5199 })
console.log(`gallery on http://localhost:${port}/dev/gallery.html`)
