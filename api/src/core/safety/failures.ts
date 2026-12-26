import { AiFailed, STILL_LISTENING } from '../../integrations/ports'
import { kindOf } from '../plain-error'
import { NotCleanedYet, NotWrittenYet, TooLongToShare } from './looking'
import { NoMoneyForSafety } from './money'

export interface Rest {
  status: 'checking' | 'waiting' | 'too_long'
  wait: string
}

/** Nothing is wrong: it only takes longer, or there is no money for it now. */
export function restAfter(error: unknown): Rest | null {
  if (error instanceof NotCleanedYet || error instanceof NotWrittenYet) return { status: 'checking', wait: '1 minute' }
  // One day somebody may allow more, and then it opens by itself.
  if (error instanceof TooLongToShare) return { status: 'too_long', wait: '1 day' }
  if (error instanceof NoMoneyForSafety) return { status: 'waiting', wait: '1 hour' }
  const isListening = error instanceof AiFailed && error.name === STILL_LISTENING
  return isListening ? { status: 'checking', wait: '30 seconds' } : null
}

export function whatWentWrong(error: unknown): { wasPaid: boolean; isHopeless: boolean } {
  if (error instanceof AiFailed) return { wasPaid: error.failure.charged, isHopeless: error.failure.next === 'give_up' }
  // A provider that answers with nonsense was paid for it all the same.
  return { wasPaid: kindOf(error) === 'UnusableAnswer', isHopeless: false }
}
