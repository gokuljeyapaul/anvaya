import type { Input, Language, LetterDraft, LetterDraftId, MediaId, PersonId } from '@anvaya/shared'
import { mustStillBeHere } from '../../access/still-in'
import type { DatabasePort } from '../../integrations/ports'
import { beginDraft, madeForDraft, stopDrafts } from '../../jobs'
import type { LetterSource } from '../../jobs'
import { holdAiConsent } from '../consent'
import { MEDIA } from '../media'
import type { MediaDoor } from '../media'

export interface DraftNeeds {
  db: DatabasePort
  media: Pick<MediaDoor, 'areFree' | 'letterSourceOf' | 'bytesOf' | 'drop'>
  /** Starts work without making anyone wait for it. */
  wake: () => void
}

/** What a draft leaves to the letter or post it becomes. */
interface FromDraft {
  /** Null for just what the writer chose. */
  mediaIds: MediaId[] | null
  /** Both are null when AI had made nothing of it yet, so whatever is sent was typed. */
  from: LetterSource | null
  language: Language | null
}

type NoDraft = 'invalid_request' | 'ai_not_allowed' | 'file_too_big'

/** All pages together. They are sent twice as big as they are, and a Worker has 128 MB for everything at once. */
const PAGES_MAX_BYTES = 25 * 1024 * 1024

const TYPED: FromDraft = { mediaIds: null, from: null, language: null }

type Written = Pick<Input<'createPost'>, 'text' | 'mediaIds' | 'draftId'>

/** What goes into a letter or a post. */
export interface Contents {
  mediaIds: MediaId[]
  textFrom: LetterSource | null
  /** Null for the one its writer uses. */
  language: Language | null
}

/** Found out only after something had already changed, so it undoes everything. */
class Unusable extends Error {}

/** For whoever began the transaction. */
export function orUnusable(error: unknown): 'invalid_request' {
  if (error instanceof Unusable) return 'invalid_request'
  throw error
}

/** A letter or a post that is spoken or handwritten, before it is sent. */
export function createDrafts({ db, media, wake }: DraftNeeds) {
  async function read(on: DatabasePort, draftId: LetterDraftId): Promise<LetterDraft> {
    const { isDue, ...made } = await madeForDraft(on, draftId)
    // Whoever is looking is waiting for it.
    if (isDue) wake()
    return { id: draftId, ...made, media: await mediaIn(on, draftId) }
  }

  /** Part of the transaction that sends it. Null when it isn't theirs, or was sent already. */
  async function use(
    tx: DatabasePort,
    writer: PersonId,
    draftId: LetterDraftId,
    chosen: MediaId[],
  ): Promise<FromDraft | null> {
    const [draft] = await tx.query<{ source: LetterSource; language: Language }>(
      'select source, language from letter_draft where id = $1 and writer_id = $2 for update',
      [draftId, writer],
    )
    if (!draft) return null
    const { status } = await madeForDraft(tx, draftId)
    const own = (await mediaIn(tx, draftId)).map(({ id }) => id)
    await deleteDrafts(tx, [draftId])
    const { source, language } = draft
    const words = status === 'ready' ? { from: source, language } : { from: null, language: null }
    // The reading of a page may be wrong, so its picture always stays beside it.
    if (source === 'pages') return { mediaIds: [...new Set([...own, ...chosen])], ...words }
    for (const id of own) if (!chosen.includes(id)) await media.drop(tx, id)
    return { mediaIds: null, ...words }
  }

  /** Part of the transaction that sends it. Its draft must be theirs, and is used up. */
  async function contentsOf(tx: DatabasePort, writer: PersonId, written: Written): Promise<Contents> {
    const { text, mediaIds: chosen, draftId } = written
    const draft = draftId === undefined ? TYPED : await use(tx, writer, draftId, chosen)
    const mediaIds = draft?.mediaIds ?? chosen
    if (!draft || (text === null && mediaIds.length === 0)) throw new Unusable()
    if (!(await media.areFree(tx, writer, mediaIds))) throw new Unusable()
    return { mediaIds, textFrom: text === null ? null : draft.from, language: draft.language }
  }

  return {
    start: async (
      writer: PersonId,
      { mediaIds, language }: Input<'startLetterDraft'>,
    ): Promise<LetterDraft | NoDraft> => {
      const started = await db.transaction(async (tx): Promise<{ id: LetterDraftId } | NoDraft> => {
        await mustStillBeHere(tx, writer)
        const isAllowed = await holdAiConsent(tx, writer)
        if (!(await media.areFree(tx, writer, mediaIds))) return 'invalid_request'
        const source = await media.letterSourceOf(tx, mediaIds)
        if (!source) return 'invalid_request'
        if (!isAllowed) return 'ai_not_allowed'
        if (source === 'pages' && (await media.bytesOf(tx, mediaIds)) > PAGES_MAX_BYTES) return 'file_too_big'

        const [made] = await tx.query<{ id: LetterDraftId }>(
          `insert into letter_draft (writer_id, source, language)
           select id, $2, coalesce($3, language) from person where id = $1 returning id`,
          [writer, source, language ?? null],
        )
        if (!made) throw new Error('An insert returned no id')
        await tx.query(
          `insert into letter_draft_media (draft_id, media_id, place)
           select $1, chosen.id, chosen.place - 1 from unnest($2::uuid[]) with ordinality as chosen (id, place)`,
          [made.id, mediaIds],
        )
        await beginDraft(tx, made.id, source)
        return { id: made.id }
      })
      return typeof started === 'string' ? started : read(db, started.id)
    },

    see: (draftId: LetterDraftId) => read(db, draftId),

    contentsOf,
  }
}

function mediaIn(db: DatabasePort, draftId: LetterDraftId): Promise<LetterDraft['media']> {
  return db.query(
    `select ${MEDIA} from media join letter_draft_media on media_id = id where draft_id = $1 order by place`,
    [draftId],
  )
}

/** Their files stay, and belong to nothing. The drafts must be locked by now. */
async function deleteDrafts(tx: DatabasePort, draftIds: LetterDraftId[]): Promise<void> {
  await stopDrafts(tx, draftIds)
  await tx.query('delete from letter_draft where id = any($1::uuid[])', [draftIds])
}

/** For an account that closes. */
export async function forgetDraftsOf(tx: DatabasePort, writer: PersonId): Promise<void> {
  const theirs = await tx.query<{ id: LetterDraftId }>(
    'select id from letter_draft where writer_id = $1 order by id for update',
    [writer],
  )
  await deleteDrafts(
    tx,
    theirs.map(({ id }) => id),
  )
}

/** Started longer ago than this, and never sent. */
export const oldDraft = (daysParam: `$${number}`) =>
  `letter_draft.created_at < now() - ${daysParam}::int * interval '1 day'`

/** Some of them at a time. Gives back how many went. */
export async function forgetOldDrafts(tx: DatabasePort, days: number, most: number): Promise<number> {
  const old = await tx.query<{ id: LetterDraftId }>(
    `select id from letter_draft where ${oldDraft('$1')} order by id limit $2 for update skip locked`,
    [days, most],
  )
  await deleteDrafts(
    tx,
    old.map(({ id }) => id),
  )
  return old.length
}
