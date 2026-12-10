/** One field of an untrusted value from Forge or Bitbucket, or undefined. */
export const field = (value: unknown, key: string): unknown =>
  value && typeof value === 'object' ? (value as Record<string, unknown>)[key] : undefined
