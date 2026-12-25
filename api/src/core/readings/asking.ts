import type { Input, PersonId } from '@anvaya/shared'
import { mayHear } from '../../access/hearing'
import { isVoiceOpenTo } from '../../access/knowing'
import { isStillIn } from '../../access/still-in'
import type { DatabasePort } from '../../integrations/ports'
import { wordsOfStory } from '../../jobs'
import { holdAiConsent, voiceConsent } from '../consent'
import type { Shelf } from '../tales'

type Asked = Input<'askForReading'>

/**
 * Whether this may be read at all, to this person and in this voice. Anybody can type a story or a reply, and whoever
 * holds a private link can answer. So those are free words, and never said in a copied voice unless its owner asks.
 */
export async function mayRead(tx: DatabasePort, shelf: Shelf, asker: PersonId, asked: Asked): Promise<boolean> {
  const { what, language, voiceOf } = asked
  if (what.kind === 'tale') return shelf.find(what.taleId, language) !== null

  // The thread comes before what is in it, as when a story is deleted, so the two can't wait for each other.
  await tx.query(
    'select 1 from thread where id = (select thread_id from turn where id = $1) and circle_id = $2 for key share',
    [what.turnId, asked.circleId],
  )
  await tx.query('select 1 from turn where id = $1 for key share', [what.turnId])
  const [story] = await tx.query<{ teller: PersonId }>(
    `select turn.author_id as teller
       from turn join thread on thread.id = turn.thread_id join person teller on teller.id = turn.author_id
      where turn.id = $1 and turn.kind = 'story' and thread.circle_id = $2 and teller.language = $3
        and ${mayHear('$4')}`,
    [what.turnId, asked.circleId, language, asker],
  )
  if (!story || !(await holdAiConsent(tx, story.teller))) return false
  if (voiceOf !== null && (voiceOf !== story.teller || voiceOf !== asker)) return false
  return (await wordsOfStory(tx, what.turnId)) !== null
}

/**
 * Whose voice it will be, or `of: null` for the standard one, also when this person hasn't lent theirs here, or it is
 * closed to whoever asks, who can't tell which. Null when they aren't in the circle.
 */
export async function voiceFor(
  tx: DatabasePort,
  asker: PersonId,
  { circleId, voiceOf }: Asked,
): Promise<{ of: PersonId | null } | null> {
  if (voiceOf === null) return { of: null }
  if (!(await isStillIn(tx, voiceOf, [circleId]))) return null
  // Until the transaction ends, they can't take it back.
  const lent = await tx.query(
    `select 1 from voice_circle
      where person_id = $1 and circle_id = $2
        and ${isVoiceOpenTo({ circle: 'voice_circle.circle_id', owner: 'voice_circle.person_id', listener: '$3' })}
        for key share of voice_circle`,
    [voiceOf, circleId, asker],
  )
  return { of: lent.length > 0 && (await voiceConsent(tx, voiceOf)) ? voiceOf : null }
}
