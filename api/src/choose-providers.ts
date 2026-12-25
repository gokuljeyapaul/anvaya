import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Ports } from './anvaya'
import { chooseAi } from './choose-ai'
import { readChoices, settingOr, WrongSetting } from './choices'
import type { Settings } from './choices'
import { createFakeAi } from './integrations/fake'
import {
  createFolderShelf,
  createLocalFiles,
  createMemoryShelf,
  createPrintedEmail,
  createRehearsalSignIn,
  openDatabase,
  takeFolder,
} from './integrations/local'
import type { LocalFiles } from './integrations/local'

const PROJECT = fileURLToPath(new URL('../../', import.meta.url))

export interface Providers extends Ports {
  files: LocalFiles
  /** The rehearsal speech service's next "finished" message, or null when nothing is waiting. */
  nextCallback: () => Request | null
  /** Where everything is kept, or null when nothing is. */
  folder: string | null
  close: () => Promise<void>
}

/** Everything outside Anvaya, for the build machine. Changing who does a job is a setting, never a code change. */
export async function chooseProviders(settings: Settings, send: typeof fetch = fetch): Promise<Providers> {
  const remembers = readWhetherToRemember(settings)
  const rehearsal = createFakeAi()
  const ai = chooseAi(settings, send, rehearsal)
  const folder = remembers ? resolve(PROJECT, settingOr(settings, 'DATA_FOLDER', '.data')) : null
  const email = createPrintedEmail((text) => process.stdout.write(text))

  const opened: (() => Promise<void>)[] = []
  const close = async () => {
    for (let one = opened.pop(); one; one = opened.pop()) await one()
  }
  try {
    if (folder !== null) opened.push(await takeFolder(folder))
    const { database, close: closeDatabase } = await openDatabase(
      resolve(PROJECT, settingOr(settings, 'MIGRATIONS_FOLDER', 'db/migrations')),
      folder === null ? undefined : join(folder, 'database'),
    )
    opened.push(closeDatabase)
    const files = createLocalFiles(
      folder === null ? createMemoryShelf() : await createFolderShelf(join(folder, 'files')),
    )
    const signIn = await createRehearsalSignIn({
      db: database,
      webOrigin: webOriginIn(settings),
      sendReset: (to, linkUrl) =>
        email.send({ to, subject: 'Choose a new password', text: `This link works once, for an hour.\n\n${linkUrl}` }),
    })
    return { database, files, signIn, email, ai, nextCallback: rehearsal.nextCallback, folder, close }
  } catch (error) {
    await close()
    throw error
  }
}

export const webOriginIn = (settings: Settings) => settingOr(settings, 'WEB_ORIGIN', 'http://localhost:5173')

/** The database and the files remember together, or not at all. */
function readWhetherToRemember(settings: Settings): boolean {
  const { database, files, signIn } = readChoices(settings)
  if (database === 'supabase') throw notConnected('DATABASE', database)
  if (files === 'r2') throw notConnected('FILES', files)
  if (signIn === 'supabase') throw notConnected('SIGN_IN', signIn)
  if (database !== files) {
    throw new WrongSetting(
      'DATABASE',
      database,
      `and FILES=${files} don't go together: one would forget what the other remembers. Choose the same for both.`,
    )
  }
  return database === 'folder'
}

function notConnected(setting: string, name: string): Error {
  return new WrongSetting(setting, name, 'is not connected yet.')
}
