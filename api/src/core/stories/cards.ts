import type { Entry, GatheringCard, GatheringId, Named, PersonId, ThreadId, TurnId } from '@anvaya/shared'
import { mayHear } from '../../access/hearing'
import type { DatabasePort } from '../../integrations/ports'
import { named } from '../named'
import { isWaiting, readCards } from './listing'
import { IS_UNHEARD, WHEN_AND_HEARD } from './news'

export type OnTimeline = Pick<Entry, 'kind' | 'from' | 'turn' | 'isNew'> & { gathering: GatheringCard }

interface Row {
  id: GatheringId
  first: { threadId: ThreadId; turnId: TurnId; kind: Entry['kind']; from: Named }
  latest: Omit<GatheringCard['latest'], 'isSide'>
  /** The newest is one of the `sides`. */
  isSide: boolean
  sides: number
  waitingFor: GatheringCard['waitingFor']
  isNew: boolean
}

const something = (name: 'first' | 'latest') => `
  json_build_object('threadId', ${name}.thread_id, 'turnId', ${name}.id, 'kind', ${name}.kind,
                    'from', ${named(`${name}_by`)}) as ${name}`

/** A story told to a question that is in another thread, as SQL over something heard. Only what they may hear counts. */
const isSide = (heard: 'heard' | 'latest') => `(${heard}.kind = 'story' and ${heard}.thread_id <> first.thread_id
  and not exists (select 1 from turn where turn.thread_id = ${heard}.thread_id and turn.kind = 'question'))`

/**
 * Gatherings for the timeline of somebody who is in their circle, with only what they may hear. While they read on, the
 * latest is what had arrived by `upTo`, so it goes with the place of the entry.
 */
export async function readGatherings(
  db: DatabasePort,
  viewer: PersonId,
  ids: string[],
  upTo: string | null,
): Promise<Map<string, OnTimeline>> {
  if (ids.length === 0) return new Map()
  const rows = await db.query<Row>(
    `with heard as materialized (
       select turn.id, turn.kind, turn.author_id, turn.thread_id, turn.created_at, thread.gathering_id,
              thread.created_at as begun_at, arrived_at, ${IS_UNHEARD} as is_new
         from turn join thread on thread.id = turn.thread_id ${WHEN_AND_HEARD}
        where thread.gathering_id = any($2::uuid[]) and ${mayHear('$1')}),
     first as (
       select distinct on (gathering_id) * from heard order by gathering_id, begun_at, thread_id, created_at, id),
     latest as (
       select distinct on (gathering_id) * from heard where $3::timestamptz is null or arrived_at <= $3
        order by gathering_id, arrived_at desc, created_at desc, id desc)
     select first.gathering_id as id, ${something('first')}, ${something('latest')},
            (select count(distinct heard.thread_id)::int from heard
              where heard.gathering_id = first.gathering_id and ${isSide('heard')}) as sides,
            ${isSide('latest')} as "isSide",
            (select coalesce(json_agg(json_build_object('threadId', thread.id, 'teller', ${named('teller')})
                                      order by thread.created_at, thread.id), '[]')
               from thread join person teller on teller.id = thread.teller_id
              where thread.gathering_id = first.gathering_id and ${isWaiting}) as "waitingFor",
            (select bool_or(is_new) from heard where heard.gathering_id = first.gathering_id) as "isNew"
       from first join latest using (gathering_id)
       join person first_by on first_by.id = first.author_id
       join person latest_by on latest_by.id = latest.author_id`,
    [viewer, ids, upTo],
  )
  const cards = await readCards(
    db,
    viewer,
    rows.map(({ first }) => first.threadId),
  )
  return new Map(
    rows.flatMap(({ id, isNew, isSide, latest, first: { kind, from, ...first }, ...rest }) => {
      const card = cards.find((one) => one.id === first.threadId)
      if (!card) return []
      const { circleId, askedBy, teller, askedAt, title, question, forChild, opensAt, waiting } = card
      const called = {
        ...(title !== undefined && { title }),
        ...(forChild && { forChild }),
        ...(opensAt && { opensAt }),
      }
      const about = { circleId, askedBy, teller, askedAt, question, waiting, ...called }
      const turn = { ...first, ...(kind === 'question' && forChild && { forChild }) }
      return [
        [
          id as string,
          {
            kind,
            from,
            turn,
            isNew,
            gathering: { ...about, gatheringId: id, ...rest, latest: { ...latest, ...(isSide && { isSide }) } },
          },
        ] as const,
      ]
    }),
  )
}
