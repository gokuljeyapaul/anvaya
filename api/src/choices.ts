export type Settings = Record<string, string | undefined>

/** `briefly` names the setting but not its value, which could be a password put in the wrong place. */
export class WrongSetting extends Error {
  readonly briefly: string

  constructor(setting: string, value: string, problem: string, message = `${setting}=${value} ${problem}`) {
    super(message)
    this.briefly = `${setting} ${problem}`
  }
}

/** `building` keeps things on this machine or makes them up. `live` is the real service. */
type Kind = 'building' | 'live'

const AI = { rehearsal: 'building', sarvam: 'live', ollama: 'building' } as const
/** Everything a setting can be. The first is used when nothing is chosen. */
const CHOICES = {
  APP_ENV: { building: 'building', live: 'live' },
  DATABASE: { memory: 'building', folder: 'building', supabase: 'live' },
  FILES: { memory: 'building', folder: 'building', r2: 'live' },
  SIGN_IN: { rehearsal: 'building', supabase: 'live' },
  /** With `off`, whoever invites somebody passes the link on, and nobody can choose a new password. */
  EMAIL: { rehearsal: 'building', off: 'live', resend: 'live' },
  AI,
  AI_SPEECH: AI,
  AI_VOICE: AI,
  AI_SPELLING: AI,
  AI_STORY: AI,
  AI_JUDGE: AI,
  AI_DICTATION: AI,
  /** Sarvam keeps every page for a while, so a family may want none sent. */
  AI_PAGES: { ...AI, off: 'live' },
  AI_TRANSLATION: AI,
  AI_CLONE_VOICE: AI,
  /** Looks at whatever others may see, before they do. It can't be turned off. */
  SAFETY: { rehearsal: 'building', sarvam: 'live' },
  /** Tells open screens at once when something has changed. The first is for one machine, the second for the Worker. */
  LIVE: { memory: 'building', cloudflare: 'live', off: 'live' },
  /** The voice helper. With `off`, everything it does still has its button. */
  HELPER: { rehearsal: 'building', sarvam: 'live', off: 'live' },
} as const satisfies Record<string, Record<string, Kind>>

type Setting = keyof typeof CHOICES
type Choice<S extends Setting> = keyof (typeof CHOICES)[S] & string
export type AiName = Choice<'AI'>

const AI_SETTINGS = [
  'AI_SPEECH',
  'AI_VOICE',
  'AI_SPELLING',
  'AI_STORY',
  'AI_JUDGE',
  'AI_DICTATION',
  'AI_PAGES',
  'AI_TRANSLATION',
  'AI_CLONE_VOICE',
  'HELPER',
] as const satisfies readonly Setting[]
export type AiSetting = (typeof AI_SETTINGS)[number]

/** Who does each job. Refuses a name it doesn't know, and anything pretending in the live app. */
export function readChoices(settings: Settings) {
  const chosen = {
    database: choiceOf(settings, 'DATABASE'),
    files: choiceOf(settings, 'FILES'),
    signIn: choiceOf(settings, 'SIGN_IN'),
    email: choiceOf(settings, 'EMAIL'),
  }
  if (choiceOf(settings, 'APP_ENV') === 'live') {
    refuseUntoldPages(settings)
    refusePretending(settings)
  }
  return chosen
}

/** Each AI job follows its own setting, or else `AI`. */
export function aiChoice(settings: Settings, job: AiSetting): AiName | 'off' {
  return choiceOf(settings, aiSettingFor(settings, job))
}

/** Follows `AI`, unless it has a choice of its own. Ollama can't do it, so building with that only pretends. */
export function safetyChoice(settings: Settings): Choice<'SAFETY'> {
  if (settings.SAFETY) return choiceOf(settings, 'SAFETY')
  return choiceOf(settings, 'AI') === 'sarvam' ? 'sarvam' : 'rehearsal'
}

/** Null when nothing is said. Then each place has the one that works there. */
export const liveChoice = (settings: Settings) => (settings.LIVE ? choiceOf(settings, 'LIVE') : null)

/** An empty setting counts as none. */
export function settingOr(settings: Settings, name: string, otherwise: string): string {
  const value = settings[name]
  return value === undefined || value === '' ? otherwise : value
}

export const webOriginIn = (settings: Settings) => settingOr(settings, 'WEB_ORIGIN', 'http://localhost:5173')

export function needed(settings: Settings, name: string): string {
  const value = settings[name]
  if (!value) throw new WrongSetting(name, '', 'is missing.', `Missing setting: ${name}`)
  return value
}

/** Never shows the address itself: it can hold a password, or say which account is ours. */
export function neededAddress(settings: Settings, name: string, start: 'https' | 'postgresql'): string {
  const value = needed(settings, name)
  const allowed = start === 'https' ? ['https:'] : ['postgresql:', 'postgres:']
  const { protocol, hostname } = URL.canParse(value) ? new URL(value) : { protocol: '', hostname: '' }
  if (allowed.includes(protocol) && hostname !== '') return value
  const problem = `must be an address that starts with "${start}:".`
  throw new WrongSetting(name, '', problem, `${name} ${problem}`)
}

export function wholeNumber(settings: Settings, name: string, otherwise: number, least: number): number {
  const wanted = settingOr(settings, name, String(otherwise))
  const number = Number(wanted)
  if (/^\d+$/.test(wanted) && Number.isSafeInteger(number) && number >= least) return number
  throw new WrongSetting(name, wanted, `must be a whole number, ${String(least)} or more.`)
}

const aiSettingFor = (settings: Settings, job: AiSetting): Setting => (settings[job] ? job : 'AI')

function choiceOf<S extends Setting>(settings: Settings, setting: S): Choice<S> {
  const names = Object.keys(CHOICES[setting]) as Choice<S>[]
  const wanted = settingOr(settings, setting, names[0] ?? '')
  const name = names.find((one) => one === wanted)
  if (name !== undefined) return name
  const problem = setting === 'APP_ENV' ? 'is not a way to run' : 'is not a provider'
  throw new WrongSetting(setting, wanted, `${problem}. Choose ${listOf(names)}.`)
}

/** Document AI has no way to delete a page, so a family must know before the first one is sent. */
function refuseUntoldPages(settings: Settings): void {
  if (aiChoice(settings, 'AI_PAGES') !== 'sarvam' || settings[PAGES_KEPT] === 'accepted') return
  const problem =
    'is not "accepted". In the live app, Sarvam would keep every page it reads for up to 45 days, and we cannot ' +
    `delete one. Tell the family and set ${PAGES_KEPT}=accepted, or set AI_PAGES=off.`
  throw new WrongSetting(PAGES_KEPT, '', problem, `${PAGES_KEPT} ${problem}`)
}
const PAGES_KEPT = 'AI_PAGES_KEPT_BY_SARVAM'

function refusePretending(settings: Settings): void {
  const used = new Set<Setting>(['DATABASE', 'FILES', 'SIGN_IN', 'EMAIL'])
  for (const job of AI_SETTINGS) used.add(aiSettingFor(settings, job))
  const pretending = [...used].filter((setting) => {
    const kinds: Record<string, Kind> = CHOICES[setting]
    return kinds[choiceOf(settings, setting)] !== 'live'
  })
  if (safetyChoice(settings) === 'rehearsal') pretending.push('SAFETY')
  if (pretending.length === 0) return
  const named = pretending.map((setting) => `${setting}=${settingOr(settings, setting, '(nothing chosen)')}`)
  const problem = 'needs a live provider for every job. These are not:'
  throw new WrongSetting(
    'APP_ENV',
    'live',
    `${problem} ${pretending.join(', ')}.`,
    `The live app ${problem} ${named.join(', ')}.`,
  )
}

function listOf(names: string[]): string {
  const last = names.at(-1) ?? ''
  return names.length > 1 ? `${names.slice(0, -1).join(', ')} or ${last}` : last
}
