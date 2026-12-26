import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Ports } from './anvaya'
import { chooseAi } from './choose-ai'
import { chooseSafety } from './choose-safety'
import { liveChoice, readChoices, safetyChoice, settingOr, webOriginIn, WrongSetting } from './choices'
import type { Settings } from './choices'
import { connectCopies, connectDatabase, connectEmail, connectFiles, connectSignIn } from './connect-live'
import { sendResetWith } from './reset-email'
import { createFakeAi, createFakeCopies } from './integrations/fake'
import {
  createFolderShelf,
  createLocalFiles,
  createLocalLive,
  createMemoryShelf,
  createPrintedEmail,
  createRehearsalSignIn,
  openDatabase,
  takeFolder,
} from './integrations/local'
import type { LocalFiles, LocalLive } from './integrations/local'
import type { DatabasePort, EmailPort, FilesPort } from './integrations/ports'

const PROJECT = fileURLToPath(new URL('../../', import.meta.url))

interface Storage {
  database: DatabasePort
  files: FilesPort
  /** Answers a phone that follows a link to a file here. Null when links lead straight to the real storage. */
  followLink: LocalFiles['respond'] | null
  /** Where everything is kept on this machine, or null when nothing is. */
  folder: string | null
}

export interface Providers extends Ports, Storage {
  live: LocalLive | null
  /** The rehearsal speech service's next "finished" message, or null when nothing is waiting. */
  nextCallback: () => Request | null
  close: () => Promise<void>
}

const EMAILS = {
  rehearsal: () => createPrintedEmail((text) => process.stdout.write(text)),
  off: () => null,
  resend: connectEmail,
} satisfies Record<string, (settings: Settings, send: typeof fetch) => EmailPort | null>

/** What to close again, the last one first. */
type Opened = (() => Promise<void>)[]

/** Everything outside Anvaya, for a computer of ours. Changing who does a job is a setting, never a code change. */
export async function chooseProviders(settings: Settings, send: typeof fetch = fetch): Promise<Providers> {
  const chosen = readChoices(settings)
  refuseHalves(chosen)
  const hasLive = hasLiveHere(settings)
  const rehearsal = createFakeAi()
  const ai = chooseAi(settings, send, rehearsal)
  const email = EMAILS[chosen.email](settings, send)

  const opened: Opened = []
  const close = async () => {
    for (let one = opened.pop(); one; one = opened.pop()) await one()
  }
  try {
    const storage =
      chosen.database === 'supabase'
        ? connectStorage(settings, send, opened)
        : await openStorage(settings, chosen.database === 'folder', opened)
    const needs = {
      db: storage.database,
      webOrigin: webOriginIn(settings),
      sendReset: sendResetWith(email),
    }
    const signIn =
      chosen.signIn === 'supabase' ? connectSignIn(settings, send, needs) : await createRehearsalSignIn(needs)
    const { files } = storage
    const safety = chooseSafety(settings, send, files)
    const copies = safetyChoice(settings) === 'rehearsal' ? createFakeCopies(files) : connectCopies(files)
    const live = hasLive ? createLocalLive() : null
    return { ...storage, signIn, email, ai, safety, copies, live, nextCallback: rehearsal.nextCallback, close }
  } catch (error) {
    await close()
    throw error
  }
}

export const migrationsIn = (settings: Settings) =>
  resolve(PROJECT, settingOr(settings, 'MIGRATIONS_FOLDER', 'db/migrations'))

/** On this machine: in a folder, or forgotten when it stops. */
async function openStorage(settings: Settings, remembers: boolean, opened: Opened): Promise<Storage> {
  const folder = remembers ? resolve(PROJECT, settingOr(settings, 'DATA_FOLDER', '.data')) : null
  if (folder !== null) opened.push(await takeFolder(folder))
  const { database, close } = await openDatabase(
    migrationsIn(settings),
    folder === null ? undefined : join(folder, 'database'),
  )
  opened.push(close)
  const files = createLocalFiles(folder === null ? createMemoryShelf() : await createFolderShelf(join(folder, 'files')))
  return { database, files, followLink: (request) => files.respond(request), folder }
}

function connectStorage(settings: Settings, send: typeof fetch, opened: Opened): Storage {
  const files = connectFiles(settings, send)
  const { database, close } = connectDatabase(settings)
  opened.push(close)
  return { database, files, followLink: null, folder: null }
}

function hasLiveHere(settings: Settings): boolean {
  const chosen = liveChoice(settings)
  if (chosen === 'cloudflare')
    throw new WrongSetting('LIVE', chosen, 'works only in the Worker. Here it is memory, or off.')
  return chosen !== 'off'
}

/** The database and the files remember together, or not at all. */
function refuseHalves({ database, files, signIn }: ReturnType<typeof readChoices>): void {
  if (files !== (database === 'supabase' ? 'r2' : database)) {
    throw new WrongSetting(
      'DATABASE',
      database,
      `and FILES=${files} don't go together: one would forget what the other remembers.`,
    )
  }
  if (database === 'supabase' && signIn === 'rehearsal') {
    throw new WrongSetting('SIGN_IN', signIn, 'only pretends, so it never goes with DATABASE=supabase.')
  }
}
