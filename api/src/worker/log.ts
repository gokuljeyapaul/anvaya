import { WrongSetting } from '../choices'
import { PlainError } from '../core/plain-error'
import { AiFailed } from '../integrations/ports'
import { NotReached } from '../integrations/reach'
import { DatabaseFailed } from '../integrations/supabase'

const OURS = [PlainError, AiFailed, NotReached, DatabaseFailed]

/** For a log that others can read. An error we didn't write ourselves may quote a name, a story or a password. */
function sayable(error: unknown): string {
  if (error instanceof WrongSetting) return error.briefly
  if (!(error instanceof Error)) return 'Something went wrong'
  const { name, message, stack = '' } = error
  const isOurs = error.constructor === Error || OURS.some((kind) => error instanceof kind)
  return [isOurs ? `${name}: ${message}` : name, ...placesIn(stack)].join('\n')
}

/** What was called, and at which line. It is all one file there, so its name would say nothing. */
const placesIn = (stack: string) =>
  [...stack.matchAll(/^\s+at (?:async )?(?:([\w$.]+) )?.*?(\d+:\d+)\)?$/gm)].map(
    ([, called = 'something', line = '']) => `  at ${called} ${line}`,
  )

/** Goes to Cloudflare's log. */
export function report(error: unknown): void {
  // eslint-disable-next-line no-console -- A Worker has no other way to say anything.
  console.error(sayable(error))
}
