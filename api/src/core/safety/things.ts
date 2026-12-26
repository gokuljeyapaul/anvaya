import type { MediaKind, PersonId } from '@anvaya/shared'
import { wasOpened } from '../../access/safe'
import type { CheckedKind } from '../../access/safe'
import { signedWith } from '../../access/secret-token'
import type { DatabasePort } from '../../integrations/ports'

export interface Which {
  kind: CheckedKind
  id: string
}

export interface Thing extends Which {
  /** Null for a name, which says nothing about who gave it. */
  author: PersonId | null
  /** Whose part of the day pays for the look, when that isn't its author. */
  payer?: string | null
  /** Each is looked at by itself, so a name that is on many things is paid once. */
  words: string[]
  /** The last of those words, which are looked at with it but aren't in it. */
  besides?: string[]
  files: SharedFile[]
  /** Somebody else could see it. */
  isShared: boolean
  /** Told as the first answer to a question. */
  isStory: boolean
}

export interface SharedFile {
  /** Null for a recording from before there was a list of files. */
  id: string | null
  path: string
  kind: MediaKind
  contentType: string
  status: 'waiting' | 'ready' | 'refused'
  bytes: number
  /** How long a recording lasts, if anybody could count that. */
  seconds: number | null
  /** Where the phone put it. */
  uploadPath: string | null
}

const FILE = `json_build_object('id', media.id, 'path', media.path, 'kind', media.kind,
  'contentType', media.content_type, 'status', media.status, 'bytes', coalesce(media.bytes, 0)::float8,
  'seconds', media.seconds, 'uploadPath', media.upload_path)`
const filesIn = (table: string, which: string) =>
  `(select json_agg(${FILE} order by place) from ${table} join media on media.id = ${table}.media_id where ${which})`
const pictureIn = (id: string) => `(select json_agg(${FILE}) from media where media.id = ${id})`

interface Parts {
  words: string
  files: string
}
/** All that others would see of each kind, as SQL, but for a child's nickname, which never goes to an AI. `shown` is what they see until then. */
const LOOKED_AT: Record<
  CheckedKind,
  Parts & { author: string; besides?: string; payer?: string; isShared?: string; isStory?: string; shown?: Parts }
> = {
  post: {
    author: 'post.author_id',
    words: 'post.text',
    files: filesIn('post_media', 'post_media.post_id = post.id'),
    isShared: 'exists (select 1 from post_circle where post_id = post.id)',
  },
  letter: {
    author: 'letter.from_id',
    words: 'letter.text',
    files: filesIn('letter_media', 'letter_media.letter_id = letter.id'),
  },
  memory: {
    author: 'memory.owner_id',
    words: `concat_ws(E'\\n\\n', memory.title, memory.text)`,
    files: filesIn('memory_thing', 'memory_thing.memory_id = memory.id'),
    isShared: 'exists (select 1 from memory_circle where memory_id = memory.id)',
  },
  turn: {
    author: 'turn.author_id',
    isStory: `turn.kind = 'story'`,
    // All who answer through the links of one person have one part together, beside that person's own.
    payer: `(select md5('links/' || thread.asked_by)::uuid from thread join person teller on teller.id = turn.author_id
      where thread.id = turn.thread_id and teller.login_id is null)`,
    // A private link greets whoever opens it by what the asker calls them.
    words: 'turn.text',
    besides: `(select called.name from thread join call_name called on called.circle_id = thread.circle_id
         and called.caller_id = thread.asked_by and called.person_id = thread.teller_id
       where thread.id = turn.thread_id and turn.kind = 'question')`,
    files: `(select json_agg(coalesce(
        (select ${FILE} from media where media.path = said.path),
        json_build_object('id', null, 'path', said.path, 'kind', 'voice', 'contentType', 'audio/webm',
                          'status', 'ready', 'bytes', 0, 'seconds', null, 'uploadPath', null)))
       from (select turn.audio_path as path) said where said.path is not null)`,
  },
  person: {
    author: 'null::uuid',
    words: `coalesce(person.wanted_name, person.name), coalesce(person.wanted_city->>'name', person.city_name)`,
    files: pictureIn('coalesce(person.wanted_picture_id, person.picture_id)'),
    shown: { words: 'person.name, person.city_name', files: pictureIn('person.picture_id') },
  },
  circle: {
    author: 'null::uuid',
    words: 'coalesce(circle.wanted_name, circle.name)',
    files: 'null::json',
    shown: { words: 'circle.name', files: 'null::json' },
  },
  thread: {
    author: 'case when thread.wanted_title is null then thread.titled_by end',
    words: 'coalesce(thread.wanted_title, thread.title)',
    files: 'null::json',
    isShared: 'coalesce(thread.wanted_title, thread.title) is not null',
    shown: { words: 'thread.title', files: 'null::json' },
  },
  tag: {
    author: 'tag.person_id',
    words: 'tag.wanted_words',
    files: 'null::json',
    isShared: 'tag.wanted_words is not null and not tag.is_suggestion',
    shown: { words: 'tag.words', files: 'null::json' },
  },
  invitation: {
    author: 'invitation.invited_by',
    words: `coalesce((select person.name from person where person.id = invitation.person_id), invitation.name),
      invitation.call_name, invitation.tag_words`,
    files: 'null::json',
  },
}

/** Null when it has gone. */
export async function readThing(db: DatabasePort, { kind, id }: Which, as?: 'shown'): Promise<Thing | null> {
  const {
    author,
    besides = 'null',
    payer = 'null',
    isShared = 'true',
    isStory = 'false',
    shown,
    ...newest
  } = LOOKED_AT[kind]
  const { words, files } = (as && shown) ?? newest
  const [thing] = await db.query<Omit<Thing, keyof Which>>(
    `select ${author} as author, ${payer} as payer, to_json(array_remove(array[${words}, ${besides}], null)) as words,
            to_json(array_remove(array[${besides}]::text[], null)) as besides,
            coalesce(${files}, '[]') as files, ${isShared} as "isShared", ${isStory} as "isStory"
       from ${kind} where ${kind}.id = $1`,
    [id],
  )
  return thing ? { kind, id, ...thing } : null
}

/** What it says itself. */
export const ownWords = ({ words, besides = [] }: Pick<Thing, 'words' | 'besides'>): string[] =>
  words.slice(0, words.length - besides.length)

/** Its circles or its conversation come first, then the thing, then its check, always, so two at once can't wait for each other. */
export async function holdThing(tx: DatabasePort, { kind, id }: Which): Promise<void> {
  if (kind === 'post' || kind === 'memory') {
    await tx.query(
      `select 1 from circle where id in (select circle_id from ${kind}_circle where ${kind}_id = $1)
        order by id for key share`,
      [id],
    )
  }
  if (kind === 'turn') {
    await tx.query('select 1 from thread where id = (select thread_id from turn where id = $1) for no key update', [id])
  }
  await tx.query(`select 1 from ${kind} where id = $1 for no key update`, [id])
}

/**
 * Changes with what is in it, and says nothing about that to whoever hasn't our secret. What somebody is called beside it
 * is no part of it: what was said of it, and decided, holds whatever they are called. For a look there is `besideOf`.
 */
export const contentOf = (secret: string, { files, ...said }: Thing) =>
  signedWith(secret, `safety/content/${JSON.stringify([ownWords(said), files.map(({ id, path }) => id ?? path)])}`)

/** The same for what is looked at with it, or empty. */
export const besideOf = async (secret: string, { besides = [] }: Pick<Thing, 'besides'>) =>
  besides.length === 0 ? '' : signedWith(secret, `safety/beside/${JSON.stringify(besides)}`)

/** Everything that a file is in, but for people, whose picture is closed by itself. */
export const whatHolds = (db: DatabasePort, print: string) =>
  db.query<Which>(
    `with file as (select id, path from media where print = $1)
     select 'post' as kind, post_id as id from post_media where media_id in (select id from file)
     union select 'letter', letter_id from letter_media where media_id in (select id from file)
     union select 'memory', memory_id from memory_thing where media_id in (select id from file)
     union select 'turn', id from turn where audio_path in (select path from file)`,
    [print],
  )

const filesWhere = async (db: DatabasePort, which: string, value: string) => {
  const found = await db.query<{ file: SharedFile }>(
    `select file from (select ${FILE} as file from media where ${which}) found`,
    [value],
  )
  return found.map(({ file }) => file)
}
const READY = `media.status = 'ready' and media.deleted_at is null`
/** No more than somebody can read at once. */
export const MOST_AT_ONCE = 10

export const fileAt = async (db: DatabasePort, path: string) => (await filesWhere(db, 'path = $1', path))[0] ?? null
export const copyOf = async (db: DatabasePort, print: string) =>
  (await filesWhere(db, `print = $1 and ${READY} limit 1`, print))[0] ?? null
export const withoutPrint = (db: DatabasePort, print: string) =>
  filesWhere(
    db,
    `print is null and ${READY} and bytes in (select bytes from media known where known.print = $1)
      limit ${String(MOST_AT_ONCE)}`,
    print,
  )

const CIRCLES: Record<CheckedKind, (id: string) => string> = {
  post: (id) => `select circle_id from post_circle where post_id = ${id}`,
  memory: (id) => `select circle_id from memory_circle where memory_id = ${id}`,
  letter: (id) => `select circle_id from letter where id = ${id}`,
  turn: (id) => `select circle_id from thread where id = (select thread_id from turn where id = ${id})`,
  person: (id) => `select circle_id from circle_member where person_id = ${id} and removed_at is null`,
  circle: (id) => `select id from circle where id = ${id}`,
  thread: (id) => `select circle_id from thread where id = ${id}`,
  tag: (id) => `select circle_id from tag where id = ${id}`,
  invitation: (id) => `select circle_id from invitation where id = ${id}`,
}
/** Where it is shared, as SQL. */
export const circlesOf = ({ kind }: Pick<Which, 'kind'>, id = '$1') => CIRCLES[kind](`${id}::uuid`)

/** Others have it already, so a shorter limit comes too late for it. */
export const wasOpen = async (tx: DatabasePort, { kind, id }: Which) =>
  (await tx.query(`select 1 where ${wasOpened({ kind, id: '$1' })}`, [id])).length > 0
