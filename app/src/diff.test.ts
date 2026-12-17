import { test } from 'node:test'
import assert from 'node:assert/strict'
import { changedFiles, numberDiff } from './diff'

const diff = `diff --git a/src/a.ts b/src/a.ts
index 1..2 100644
--- a/src/a.ts
+++ b/src/a.ts
@@ -3,2 +3,3 @@ export
 keep
-old
+new one
+new two
diff --git a/src/b.ts b/src/b.ts
new file mode 100644
--- /dev/null
+++ b/src/b.ts
@@ -0,0 +1,2 @@
+first
+second
`

test('lists each changed file with the new-file lines it touches', () => {
  assert.deepEqual(changedFiles(diff), [
    { file: 'src/a.ts', lines: [4, 5] },
    { file: 'src/b.ts', lines: [1, 2] },
  ])
})

test('numbers the added and kept lines with their line in the new file', () => {
  const numbered = numberDiff(diff)
  assert.match(numbered, /^### src\/a\.ts$/m)
  assert.match(numbered, /^3 {2}keep$/m)
  assert.match(numbered, /^4 \+new one$/m)
  assert.match(numbered, /^- old$/m)
  assert.match(numbered, /^2 \+second$/m)
})

test('an empty diff has no files', () => {
  assert.deepEqual(changedFiles(''), [])
})

test('a deleted file remains available as a file-level question', () => {
  const removed = 'diff --git a/old.ts b/old.ts\n--- a/old.ts\n+++ /dev/null\n@@ -1 +0,0 @@\n-old()'
  assert.deepEqual(changedFiles(removed), [{ file:'old.ts', lines:[] }])
  assert.match(numberDiff(removed), /- old\(\)/)
})
