// Sessions are stored per person and per pull request, under keys built from
// the trusted resolver context. Nobody else's key can be built from a request.

const bare = (uuid) => String(uuid).replace(/[{}]/g, '')
const scope = ({ accountId, repoUuid, prId }) => `${accountId}:${bare(repoUuid)}:${prId}`

export const sessionKey = (where) => `session:${scope(where)}`
export const contextKey = (where) => `context:${scope(where)}`
