import type { Gone } from '@anvaya/shared'
import { mayHear } from './hearing'
import { isComing, maySeeLetter } from './seeing-letters'
import { maySeeMemory } from './seeing-memories'
import { maySeePost, SOON } from './seeing-posts'
import type { Clock } from './seeing-posts'
import { maySeeReading, READING_PLACE } from './seeing-readings'

/** All as SQL over `watcher`, who is a person. */
interface Watched {
  from: string
  /** Everybody who could see it, and maybe some who can't. Only so that not every person there is has to be asked about. */
  people: string
  sees: string
  /** The same, with what opens in a moment. Only where the clock opens something. */
  soon?: string
  /** Where its files are, for a row `gone` that names it. Null when it has none. */
  files: string | null
}

export type Kind = Gone['kind']

const WATCHER = 'watcher.id'
const membersOf = (circle: string) =>
  `select member.person_id from circle_member member where member.circle_id = ${circle} and member.removed_at is null`
const membersWith = (kind: 'post' | 'memory') => `select member.person_id from circle_member member
  join ${kind}_circle at on at.circle_id = member.circle_id where at.${kind}_id = ${kind}.id and member.removed_at is null`

/** An envelope says that a letter is coming, and names it. */
const orItsEnvelope = (
  by: Clock,
) => `(${maySeeLetter(WATCHER, '$3', by)} or exists (select 1 from letter_delivery coming
  where coming.letter_id = letter.id and coming.person_id = ${WATCHER} and ${isComing('coming', WATCHER, '$3', by)}))`

const hearsSomething = (by?: Clock) =>
  `exists (select 1 from turn where turn.thread_id = thread.id and ${mayHear(WATCHER, by)})`

/** Everything that an open screen can be told to drop. A new kind doesn't compile until it says who sees it. */
export const KINDS: Record<Kind, Watched> = {
  post: {
    from: 'post',
    people: `select post.author_id union ${membersWith('post')}`,
    sees: maySeePost(WATCHER),
    soon: maySeePost(WATCHER, SOON),
    files: 'select path from media join post_media on media_id = media.id where post_id = gone.id',
  },
  memory: {
    from: 'memory',
    people: `select memory.owner_id union ${membersWith('memory')}`,
    sees: maySeeMemory(WATCHER),
    soon: maySeeMemory(WATCHER, SOON),
    files: 'select path from media join memory_thing on media_id = media.id where memory_id = gone.id',
  },
  letter: {
    from: 'letter',
    people: `select letter.from_id union select person_id from letter_delivery where letter_id = letter.id`,
    sees: orItsEnvelope('now()'),
    soon: orItsEnvelope(SOON),
    files: 'select path from media join letter_media on media_id = media.id where letter_id = gone.id',
  },
  thread: {
    from: 'thread',
    people: membersOf('thread.circle_id'),
    sees: hearsSomething(),
    soon: hearsSomething(SOON),
    files: null,
  },
  turn: {
    from: 'turn join thread on thread.id = turn.thread_id',
    people: membersOf('thread.circle_id'),
    sees: mayHear(WATCHER),
    soon: mayHear(WATCHER, SOON),
    files: `select audio_path from turn where id = gone.id
      union all select content->>'path' from derived where turn_id = gone.id and kind = 'read_aloud'`,
  },
  reading: {
    from: 'reading',
    people: membersOf('reading.circle_id'),
    sees: maySeeReading(WATCHER),
    files: `select ${READING_PLACE} from reading where id = gone.id`,
  },
  word: {
    from: `(select kept_word.id, turn_id from kept_word) word join turn on turn.id = word.turn_id
      join thread on thread.id = turn.thread_id`,
    people: membersOf('thread.circle_id'),
    sees: mayHear(WATCHER),
    files: null,
  },
  circle: { from: 'circle', people: membersOf('circle.id'), sees: 'true', files: null },
}
