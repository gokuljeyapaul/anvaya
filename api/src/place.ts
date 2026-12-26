import { needed, settingOr, WrongSetting } from './choices'
import type { Settings } from './choices'
import { connectDatabase, connectFiles, connectLogins } from './connect-live'
import {
  beginTurn,
  countAll,
  createWipe,
  emptyTestingPlace,
  endTurn,
  FAMILIES,
  isNothing,
  keptForThePolice,
  leftBefore,
  markAs,
  noteLeft,
  notFor,
  purposeOf,
  refuseUnlessTesting,
} from './core/housekeeping'
import type { EmptyingNeeds, Left } from './core/housekeeping'
import { kindOf, PlainError } from './core/plain-error'
import type { DatabasePort, FilesPort } from './integrations/ports'
import { HttpFailed } from './integrations/http-failed'
import { NotReached } from './integrations/reach'
import { DatabaseFailed } from './integrations/supabase'
import { migrateLive } from './migrate'
import { sizeOf } from './size-of'
import { farSentence, whatToChange } from './what-to-change'
import { refuseWrongPlace } from './which-place'

type Print = (text: string) => void

interface Needs extends EmptyingNeeds {
  files: FilesPort
  settings: Settings
  /** Which run of a workflow this is, so that its own turn never stands in its way. */
  run: string
  print: Print
}

const HOW = `How to use it:
  npm run place -- testing set-up      makes the place for testing ready, and marks it when it is new
  npm run place -- testing show        shows how much is in it
  npm run place -- testing empty       removes all of it
  npm run place -- testing begin-with  says which journeys the last live test had no time for
  npm run place -- testing left-out    notes those of this one, from LEFT_OUT
  npm run place -- live mark           notes that this database is the live app's. Refuses a release
                                       without a live test once families are here
  npm run place -- live show           shows how much is there
  npm run place -- live empty          removes everybody and everything, before families come. PHRASE has the words
  npm run place -- live families       notes that families are here, for good. PHRASE has the words`

/** They have to be typed. Also in the workflows, which look at them first. */
const TO_EMPTY = 'remove everybody and everything from anvaya'
const TO_WELCOME = 'families are here'

const COMMANDS: Record<string, { of: 'testing' | 'production'; work: (needs: Needs) => Promise<void> }> = {
  'testing set-up': { of: 'testing', work: setUp },
  'testing show': { of: 'testing', work: showTesting },
  'testing empty': { of: 'testing', work: emptyTesting },
  'testing begin-with': { of: 'testing', work: tellLeft },
  'testing left-out': { of: 'testing', work: keepLeft },
  'live show': { of: 'production', work: showLive },
  'live empty': { of: 'production', work: startFresh },
  'live families': { of: 'production', work: welcome },
}

/** Says only kinds, counts and sizes, because the logs of our repository are public. Gives back the exit code. */
export async function place(settings: Settings, words: string[], print: Print): Promise<number> {
  const asked = words.join(' ')
  const command = COMMANDS[asked]
  if (!command && asked !== 'live mark') {
    print(HOW)
    return 1
  }
  try {
    if (!command) await markLive(settings, print)
    else {
      refuseWrongPlace(settings, command.of)
      await reaching(settings, print, command.work)
    }
    return 0
  } catch (error) {
    print([whyNot(error), whatToChange(error, settings)].filter((one) => one !== null).join('\n'))
    return 1
  }
}

async function reaching(settings: Settings, print: Print, work: (needs: Needs) => Promise<void>): Promise<void> {
  const files = connectFiles(settings, fetch)
  const logins = connectLogins(settings, fetch)
  const { database: db, close } = connectDatabase(settings)
  try {
    await work({ db, files, logins, settings, run: needed(settings, 'RUN'), print })
  } finally {
    await close()
  }
}

async function setUp(needs: Needs): Promise<void> {
  const { db, run, settings, print } = needs
  const purpose = await purposeOf(db)
  if (purpose !== null) await refuseUnlessTesting(db, run)
  // Every service is asked before this counts as one of the few runs of a day: a wrong key can be saved anew at once.
  const there = await countAll(needs)
  // Whoever saved the wrong project here gets no further than this, unless nobody was ever in it.
  if (purpose === null && !isNothing(there)) {
    throw new PlainError("This place isn't marked as the one for testing, and it isn't empty. Nothing was touched.")
  }
  await tryFiles(needs)
  if (purpose === null) {
    await markAs(db, 'testing')
    print('It is empty, and now marked as the place for testing.')
  }
  await beginTurn(db, run)
  if ((await migrateLive(settings, print)) !== 0) throw new PlainError('So the place is not ready.')
  await emptyAll(needs)
  const far = farSentence(await timesOf(db))
  if (far !== null) print(far)
}

/** Some keys may look and not write. That would only show halfway through the journeys. */
async function tryFiles({ files }: Needs): Promise<void> {
  const path = 'about/try'
  await files.write({ path, content: new ArrayBuffer(1), contentType: 'text/plain' })
  await files.remove([path])
}

async function timesOf(db: DatabasePort): Promise<number[]> {
  const times: number[] = []
  for (let i = 0; i < 5; i += 1) {
    const began = performance.now()
    await db.query('select 1')
    times.push(performance.now() - began)
  }
  return times
}

async function showTesting(needs: Needs): Promise<void> {
  await refuseUnlessTesting(needs.db, needs.run)
  needs.print(tableOf(await countAll(needs)))
}

async function emptyTesting(needs: Needs): Promise<void> {
  await refuseUnlessTesting(needs.db, needs.run)
  try {
    await emptyAll(needs)
  } finally {
    await endTurn(needs.db, needs.run)
  }
}

async function tellLeft({ db, run, print }: Needs): Promise<void> {
  await refuseUnlessTesting(db, run)
  for (const title of await leftBefore(db)) print(title)
}

async function keepLeft({ db, run, settings }: Needs): Promise<void> {
  await refuseUnlessTesting(db, run)
  // The names of our own journeys, which hold no address.
  const titles = settingOr(settings, 'LEFT_OUT', '').split('\n')
  await noteLeft(
    db,
    run,
    titles.filter((title) => /^[^@<>]{1,250}$/.test(title)),
  )
}

async function emptyAll(needs: Needs): Promise<void> {
  const before = await countAll(needs)
  if (isNothing(before)) {
    needs.print('Nothing is there.')
    return
  }
  needs.print(`This goes:\n${tableOf(before)}`)
  await emptyTestingPlace(needs, needs.run)
  prove(await countAll(needs), needs.print)
}

async function markLive(settings: Settings, print: Print): Promise<void> {
  const { database, close } = connectDatabase(settings)
  try {
    if ((await purposeOf(database)) === 'families' && settings.LIVE_TEST !== 'went well') {
      throw new PlainError(
        'Families are here, and this release had no live test. Save the keys of the testing place, and make a new release. Nothing was touched.',
      )
    }
    await markAs(database, 'live')
  } finally {
    await close()
  }
  print("This database is the live app's.")
}

async function refuseTesting({ db }: Needs): Promise<void> {
  if ((await purposeOf(db)) === 'testing') throw notFor('testing')
}

async function showLive(needs: Needs): Promise<void> {
  await refuseTesting(needs)
  needs.print(tableOf(await countAll(needs)))
}

/** For the police, and what nobody can delete. */
const STAYS = new Set(['child_case', 'admin_record'])

async function startFresh(needs: Needs): Promise<void> {
  const { db, files, print } = needs
  refuseOtherWords(needs, TO_EMPTY)
  await refuseTesting(needs)
  print(`This goes:\n${tableOf(await countAll(needs))}`)
  // The same as by hand. It looks once more whether families are here, in the change that removes everybody.
  const signIn = { removeEveryLogin: () => needs.logins.removeAll() }
  await createWipe({ db, files, signIn })({ appName: 'anvaya' })
  await markAs(db, 'live')
  const kept = await keptForThePolice(needs)
  if (kept.cases > 0) print(`Kept, because the police may need it: ${String(kept.cases)}`)
  const { rows, ...left } = await countAll(needs)
  if (rows.some(({ table }) => table === 'admin_record')) print('What admins did stays written down.')
  prove({ ...left, rows: rows.filter(({ table }) => !STAYS.has(table)), files: left.files - kept.files }, print)
}

async function welcome(needs: Needs): Promise<void> {
  refuseOtherWords(needs, TO_WELCOME)
  await refuseTesting(needs)
  // The storage first: with only one of the two, nothing can be emptied, and this can be run again.
  const content = await new Blob([TO_WELCOME]).arrayBuffer()
  await needs.files.write({ path: FAMILIES, content, contentType: 'text/plain' })
  await markAs(needs.db, 'families')
  needs.print('Families are here. From now on nothing can be emptied, and this is never undone.')
}

function refuseOtherWords({ settings }: Needs, words: string): void {
  if (settings.PHRASE !== words) throw new PlainError(`That needs exactly these words: ${words}. Nothing was touched.`)
}

function prove(left: Left, print: Print): void {
  if (!isNothing(left)) throw new PlainError(`This is still there. Run it again.\n${tableOf(left)}`)
  print('Nothing is left.')
}

function tableOf(left: Left): string {
  if (isNothing(left)) return 'Nothing is there.'
  const { rows, logins, files, bytes } = left
  const all: [string, number, string?][] = [
    ...rows.map(({ table, count }): [string, number] => [table, count]),
    ['logins', logins],
    ['files', files, sizeOf(bytes)],
  ]
  return all
    .map(([kind, count, size = '']) => `  ${kind.padEnd(20)}${String(count).padStart(8)}   ${size}`.trimEnd())
    .join('\n')
}

/** Anything else may name a person, a file or a password. */
function whyNot(error: unknown): string {
  if (error instanceof WrongSetting) return error.briefly
  if (error instanceof PlainError || error instanceof DatabaseFailed) return error.message
  // Both say only which service it was, and a number or a code.
  if (error instanceof HttpFailed || error instanceof NotReached) return `It stopped halfway: ${error.message}.`
  return `It stopped halfway (${kindOf(error)}). Run it again.`
}
