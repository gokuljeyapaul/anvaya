import type { CircleId, Language, PersonId, Reading, ReadingId, TurnId } from '@anvaya/shared'
import { maySeeReading } from '../../access/seeing-readings'
import type { DatabasePort, FilesPort } from '../../integrations/ports'
import { READING_PLACE, READING_STATUS } from '../../jobs'
import type { Shelf } from '../tales'

interface Row {
  id: ReadingId
  circleId: CircleId
  taleId: string | null
  turnId: TurnId | null
  language: Language
  voice: Reading['voice']
  askedBy: Reading['askedBy']
  status: Reading['status']
  path: string
  /** In microseconds, because two can come in the same millisecond. */
  at: string
}

interface Needs {
  files: Pick<FilesPort, 'playLink'>
  shelf: Shelf
}

const AT = '(extract(epoch from reading.created_at) * 1000000)::bigint'

/** Those of them that this person may hear, the newest first. `which` counts its parameters from $2. */
function findReadings(db: DatabasePort, viewer: PersonId, which: string, params: unknown[]): Promise<Row[]> {
  return db.query<Row>(
    `select reading.id, reading.circle_id as "circleId", reading.tale_id as "taleId", reading.turn_id as "turnId",
            reading.language, ${READING_STATUS} as status, ${READING_PLACE} as path, ${AT}::text as at,
            case when reading.voice_of is null then json_build_object('kind', 'standard')
                 else json_build_object('kind', 'copied',
                   'person', json_build_object('personId', lender.id, 'name', lender.name)) end as voice,
            case when asker.name is not null
                 then json_build_object('personId', asker.id, 'name', asker.name) end as "askedBy"
       from reading
       left join reading_job on reading_job.reading_id = reading.id
       left join person lender on lender.id = reading.voice_of
       left join person asker on asker.id = reading.asked_by
      where ${maySeeReading('$1')} and ${which}`,
    [viewer, ...params],
  )
}

async function open({ files, shelf }: Needs, row: Row): Promise<Reading> {
  const { id, circleId, taleId, turnId, language, voice, askedBy, status, path } = row
  const link = status === 'ready' ? await files.playLink(path) : null
  return {
    ...{ id, circleId, language, voice, askedBy, status, madeByAi: true },
    what: turnId === null ? tale(shelf, taleId ?? '', language) : { kind: 'story', turnId },
    url: link?.url ?? null,
    expiresAt: link?.expiresAt ?? null,
  }
}

const tale = (shelf: Shelf, taleId: string, language: Language) =>
  ({ kind: 'tale', taleId, title: shelf.find(taleId, language)?.title }) as const

export async function readReadings(
  db: DatabasePort,
  needs: Needs,
  viewer: PersonId,
  which: string,
  params: unknown[],
): Promise<Reading[]> {
  const rows = await findReadings(db, viewer, which, params)
  return Promise.all(rows.map((row) => open(needs, row)))
}

const PLACE = /^(\d{1,18})_([\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12})$/

/** Null when `before` is not a place in a list. It gives nobody access, so it needs no seal. */
export async function pageOf(
  db: DatabasePort,
  needs: Needs,
  viewer: PersonId,
  { circleId, before, limit }: { circleId: CircleId; before?: string | undefined; limit: number },
): Promise<{ items: Reading[]; next: string | null } | null> {
  const [, at, id] = PLACE.exec(before ?? '') ?? []
  if (before !== undefined && id === undefined) return null
  const rows = await findReadings(
    db,
    viewer,
    `reading.circle_id = $2 and ($3::bigint is null or (${AT}, reading.id) < ($3::bigint, $4::uuid))
      order by ${AT} desc, reading.id desc limit $5`,
    [circleId, at ?? null, id ?? null, limit + 1],
  )
  const shown = rows.slice(0, limit)
  const last = shown.at(-1)
  return {
    items: await Promise.all(shown.map((row) => open(needs, row))),
    next: rows.length > limit && last ? `${last.at}_${last.id}` : null,
  }
}
