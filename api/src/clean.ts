import { parseArgs } from 'node:util'
import { createAnvaya } from './anvaya'
import type { Anvaya } from './anvaya'
import { anvayaSettingsIn } from './anvaya-settings'
import { chooseProviders } from './choose-providers'
import type { Providers } from './choose-providers'
import { WrongSetting } from './choices'
import type { Settings } from './choices'
import type { CleanUp } from './core/housekeeping'
import { PlainError } from './core/plain-error'
import { FolderInUse } from './integrations/local'

type Print = (text: string) => void
type Asked = { do: 'show' } | { do: 'clear'; lost: number | undefined } | { do: 'wipe'; appName: string }

const HOW = `How to use it:
  npm run clean                                    shows what would go
  npm run clean -- --confirm                       clears it
  npm run clean -- --confirm --lost <number>       clears that many lost files too, when they are more than usual
  npm run clean -- --wipe --app-name <this app>    removes everybody and everything`

/** Says only kinds, counts and sizes, because the logs of our repository are public. Gives back the exit code. */
export async function clean(settings: Settings, words: string[], print: Print): Promise<number> {
  const asked = readWords(words)
  if (!asked) {
    print(HOW)
    return 1
  }
  let providers: Providers
  let chosen: ReturnType<typeof anvayaSettingsIn>
  try {
    chosen = anvayaSettingsIn(settings)
    providers = await chooseProviders(settings)
  } catch (error) {
    print(whyNot(error))
    return 1
  }

  let exitCode = 0
  const report = (error: unknown) => {
    exitCode = 1
    print(sayable(error))
  }
  // Nobody uses the app here, so only what a clean-up itself starts ever runs.
  const background = (work: Promise<void>) => void work.catch(report)
  try {
    await run(createAnvaya(providers, { ...chosen, report, background }), asked, print)
  } catch (error) {
    report(error)
  }
  await providers.close().catch(report)
  return exitCode
}

async function run(anvaya: Anvaya, asked: Asked, print: Print): Promise<void> {
  if (asked.do === 'wipe') {
    await anvaya.wipe({ appName: asked.appName })
    print('Everything has been wiped.')
    return
  }
  const isShown = asked.do === 'show'
  print(isShown ? 'This would go. Nothing has been changed. To clear it, add: -- --confirm' : 'Cleared:')
  print(table(await anvaya.cleanUp(isShown ? { confirm: false } : { confirm: true, lost: asked.lost })))
}

/** Null when it isn't clear what was meant. Then nothing happens. */
function readWords(words: string[]): Asked | null {
  try {
    const { values } = parseArgs({
      args: words,
      options: {
        confirm: { type: 'boolean' },
        lost: { type: 'string' },
        wipe: { type: 'boolean' },
        'app-name': { type: 'string' },
      },
    })
    const appName = values['app-name']
    if (values.lost !== undefined) return values.wipe || appName !== undefined ? null : clearsLost(values)
    if (values.wipe) return appName === undefined ? null : { do: 'wipe', appName }
    if (appName !== undefined) return null
    return values.confirm ? { do: 'clear', lost: undefined } : { do: 'show' }
  } catch {
    return null
  }
}

const clearsLost = ({ confirm = false, lost = '' }): Asked | null =>
  confirm && /^\d{1,9}$/.test(lost) ? { do: 'clear', lost: Number(lost) } : null

function whyNot(error: unknown): string {
  if (error instanceof WrongSetting) return error.briefly
  if (error instanceof FolderInUse) return 'The server is running and has everything open. Stop it first.'
  return 'The database or the file storage could not be opened.'
}

/** Anything else may name a person, a file or a password. */
const sayable = (error: unknown) => (error instanceof PlainError ? error.message : 'Something else went wrong.')

function table({ lines, missingFiles }: CleanUp): string {
  const rows = lines.map(({ kind, count, bytes }) =>
    `  ${kind.padEnd(15)}${String(count).padStart(8)}   ${size(bytes)}`.trimEnd(),
  )
  return [...rows, `Records whose file is missing: ${String(missingFiles)}`].join('\n')
}

function size(bytes: number): string {
  if (bytes === 0) return ''
  const MB = 1024 * 1024
  return bytes < MB ? `${(bytes / 1024).toFixed(1)} KB` : `${(bytes / MB).toFixed(1)} MB`
}
