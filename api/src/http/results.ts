import type { ErrorCode, Person } from '@anvaya/shared'
import type { Session } from '../identity'
import { AppError } from './app-error'

export const DONE = { done: true } as const

/** Counts a link that is no good, wherever somebody tries one. */
export type RefuseLink = (address: string) => Promise<never>

/** A list that comes all at once. */
export const whole = <T>(items: T[]) => ({ items, next: null })

/** Null from a module means the request asked for something that can't be. */
export function orInvalid<T>(result: T | null): T {
  if (result === null) throw new AppError('invalid_request')
  return result
}

/** Null from a module means it went away since can() looked. */
export function orMissing<T>(result: T | null): T {
  if (result === null) throw new AppError('not_found')
  return result
}

/** A module may instead say why not, in the words of the contract's errors. */
export function orRefused<T extends object>(result: T | ErrorCode): T {
  if (typeof result === 'string') throw new AppError(result)
  return result
}

export function allow<Done extends string>(result: Done | ErrorCode, done: Done): void {
  if (result !== done) throw new AppError(result as ErrorCode)
}

export function enter(session: Session | ErrorCode | null, setSession: (token: string) => void): Person {
  if (typeof session === 'string') throw new AppError(session)
  if (!session) throw new AppError('wrong_credentials')
  setSession(session.token)
  return session.person
}
