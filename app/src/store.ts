// Sessions are stored per person and per pull request, under keys built from
// the trusted resolver context. Nobody else's key can be built from a request.
import type { Where } from './types'

type Scope = Pick<Where, 'accountId' | 'repoUuid' | 'prId'>

const bare = (uuid: string) => uuid.replace(/[{}]/g, '')
const scope = ({ accountId, repoUuid, prId }: Scope) => `${accountId}:${bare(repoUuid)}:${prId}`

export const sessionKey = (where: Scope) => `session:${scope(where)}`
export const contextKey = (where: Scope) => `context:${scope(where)}`
