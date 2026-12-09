// Serves the gallery of panel states, rebuilt on each request:
// http://localhost:5199/dev/gallery.html (?theme=dark, ?lang=fr, ?state=<n>).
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
})
const { port } = await ctx.serve({ servedir: app, port: 5199 })
console.log(`gallery on http://localhost:${port}/dev/gallery.html`)
