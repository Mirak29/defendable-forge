// Spike resolver: answers the platform questions we must settle before
// building (see docs/forge-kb/00-synthese-defendable.md, section 4).
import Resolver from '@forge/resolver'
import api, { route } from '@forge/api'
import { chat } from '@forge/llm'
import { readAssetPart } from './assets.js'

const resolver = new Resolver()

// Speech model files for the panel, chunk by chunk (see assets.js).
resolver.define('asset', ({ payload }) => readAssetPart(payload?.name, payload?.part))

// Reads the pull request diff as the app, and reports status, size and time.
async function readDiff(workspaceId, repoUuid, prId) {
  const started = Date.now()
  const res = await api.asApp().requestBitbucket(
    route`/2.0/repositories/${workspaceId}/${repoUuid}/pullrequests/${prId}/diff`,
  )
  const text = await res.text()
  return { status: res.status, chars: text.length, ms: Date.now() - started, text }
}

// One short question from Claude Haiku, timed end to end.
async function askOneQuestion(diff) {
  const started = Date.now()
  try {
    const res = await chat({
      model: 'claude-haiku-5-5',
      max_completion_tokens: 1000,
      messages: [
        {
          role: 'system',
          content:
            'You help a developer check they understand their own pull request. Ask ONE short question about the most important change in this diff.',
        },
        { role: 'user', content: diff.slice(0, 20000) },
      ],
    })
    const choice = res.choices?.[0]
    return {
      ms: Date.now() - started,
      finishReason: choice?.finish_reason,
      message: choice?.message,
      usage: res.usage,
    }
  } catch (error) {
    return { ms: Date.now() - started, error: String(error) }
  }
}

resolver.define('probe', async ({ context }) => {
  const { workspaceId, accountId } = context
  const repoUuid = context.extension?.repository?.uuid
  const prId = context.extension?.pullRequest?.id
  const diff = await readDiff(workspaceId, repoUuid, prId)
  const llm = diff.status === 200 ? await askOneQuestion(diff.text) : null
  return {
    context: { accountId: accountId ?? null, workspaceId, repoUuid, prId },
    diff: { status: diff.status, chars: diff.chars, ms: diff.ms, head: diff.text.slice(0, 300) },
    llm,
  }
})

export const handler = resolver.getDefinitions()
