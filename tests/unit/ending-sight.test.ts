import { globSync, readFileSync } from 'node:fs'
import { contract } from '@anvaya/shared'
import { describe, expect, it } from 'vitest'
import { KINDS } from '../../api/src/access/sight-kinds'

const read = (path: string) => readFileSync(path, 'utf8')

/** Kinds of things that no open screen has to be told to drop by name, and why. */
const NOT_BY_NAME: Record<string, string> = {
  child: 'Only its guardian ever sees one, and only they can remove it.',
  letter_draft: 'Only whoever writes it ever sees it.',
  media: 'It goes with what holds it, and its links end then. A picture of somebody starts screens anew.',
}

/** Code that writes to what the rules read, though nobody loses sight of anything by it, and why. */
const ENDS_NOTHING: Record<string, string> = {
  'api/src/core/admins/answering.ts': 'It only writes down what an admin answered. Its caller watches the thing.',
  'api/src/core/admins/disputing.ts': 'It is closed already, and an admin is asked about it.',
  'api/src/core/admins/index.ts': 'A case goes with somebody to their account.',
  'api/src/core/admins/opening.ts': 'It only puts a case before the admins.',
  'api/src/core/changes/index.ts': 'It tells of what the clock has opened.',
  'api/src/core/circles/forgetting.ts': 'Only somebody goes who is in no circle, story or letter any more.',
  'api/src/core/circles/index.ts': 'Whoever starts a circle comes into it.',
  'api/src/core/circles/joining.ts': 'Joining only opens things.',
  'api/src/core/circles/pinning.ts': 'It only orders their own Home.',
  'api/src/core/circles/places.ts': 'It gives a place in a circle, and never takes one.',
  'api/src/core/circles/replacing.ts':
    'Everything goes on belonging to the same person. A block that comes along is in safety.',
  'api/src/core/housekeeping/due.ts': 'It clears links, counts and invitations that have ended.',
  'api/src/core/letters/landing.ts': 'A letter lands, and stays.',
  'api/src/core/media/index.ts': 'A file is new, and only its owner sees it.',
  'api/src/core/media/recordings.ts': 'A recording is used for the first time.',
  'api/src/core/media/start.ts': 'A file is new.',
  'api/src/core/memories/things.ts': 'Only used by change, and a memory stays in sight whatever is in it.',
  'api/src/core/children/profiles.ts': 'A profile is new, or the child is called something else.',
  'api/src/core/readings/index.ts': 'A reading is new.',
  'api/src/core/safety/closed-files.ts': 'It notes what was said. What holds the file follows in everywhere.',
  'api/src/core/safety/due.ts': 'It notes when somebody looks next.',
  'api/src/core/safety/held.ts': 'What was here before checks gets one, as fine as it was. It notes who reported.',
  'api/src/core/safety/index.ts': 'It notes that somebody agrees to being checked.',
  'api/src/core/safety/looking.ts': 'It notes a fingerprint. What holds the file follows in everywhere.',
  'api/src/core/safety/new-person.ts': 'An account is new.',
  'api/src/core/tags/index.ts':
    'What somebody said before goes first, in taking.ts. Others read words from before until the new ones are fine.',
  'api/src/core/tags/suggesting.ts':
    'A suggestion is new, and only its person sees it. A name that is handed over goes on being the same person’s.',
  'api/src/core/stories/asking.ts': 'A question is new, also when it goes to somebody else.',
  'api/src/core/stories/gathering.ts': 'Nobody hears more or less of a side that leaves its gathering.',
  'api/src/core/stories/opening.ts': 'It tells of a question that the clock has opened.',
  'api/src/core/stories/sides.ts': 'A side is new.',
  'api/src/core/stories/turns.ts': 'Whatever is said is new.',
  'api/src/jobs/index.ts': 'AI’s own work on a story is made again. The story stays.',
  'api/src/jobs/letters/made.ts': 'AI’s own work on a letter is made again. The letter stays.',
  'api/src/jobs/readings/queue.ts': 'It notes how far a reading is.',
  'api/src/jobs/results.ts': 'AI’s own work on a story is saved.',
}

const wholeThings = globSync('db/migrations/*.sql')
  .flatMap((path) => [...read(path).matchAll(/create table (\w+)/g)])
  .map(([, table = '']) => table)
const rules = globSync('api/src/access/{seeing-*,hearing,safe,sight-kinds}.ts').map(read).join('\n')
/** Every table that decides whether somebody sees something. A rule that asks another one brings it in here. */
const decides = new Set(
  [...rules.matchAll(/\b(?:from|join) (\w+)/g)].flatMap(([, table = '']) =>
    wholeThings.includes(table) ? [table] : [],
  ),
)

const writers = globSync('api/src/{core,jobs,identity,http}/**/*.ts').filter((path) =>
  [...read(path).matchAll(/\b(?:delete from|update|insert into) ([\w$]+)/g)].some(
    ([, table = '']) => decides.has(table) || table.startsWith('$'),
  ),
)
const usesTheOnePlace = (path: string) => /\b(?:whileWatched|startAnew|watched)\(/.test(read(path))

describe('everything that ends what somebody can see goes through access/sight.ts', () => {
  it('knows which tables decide', () => {
    expect([...decides]).toEqual(expect.arrayContaining(['circle_member', 'post_circle', 'safety_check', 'block']))
    expect(writers.length).toBeGreaterThan(20)
  })

  it('every kind of thing that somebody may open can be taken off a screen, or says here why not', () => {
    const kinds = Object.values(contract).flatMap(({ access }) =>
      access.who === 'member' && 'thing' in access ? [access.thing] : [],
    )
    expect(new Set(kinds).size).toBeGreaterThan(5)
    for (const kind of kinds)
      expect({ ...KINDS, ...NOT_BY_NAME }, 'add it to access/sight-kinds.ts').toHaveProperty(kind)
  })

  it('whatever writes to these tables uses it, or says here why nobody loses anything', () => {
    const forgot = writers.filter((path) => !usesTheOnePlace(path) && !(path in ENDS_NOTHING))
    expect(forgot, 'wrap the change in whileWatched, or call startAnew first').toEqual([])
  })

  it('nothing is excused that is gone or uses it by now', () => {
    expect(Object.keys(ENDS_NOTHING).filter((path) => !writers.includes(path) || usesTheOnePlace(path))).toEqual([])
  })
})
