import { createHash, randomBytes } from 'node:crypto'

export const newToken = () => randomBytes(32).toString('base64url')

/** Enough for a token, which nobody can guess. Never for a password. */
export const fingerprint = (token: string) => createHash('sha256').update(token).digest('hex')
