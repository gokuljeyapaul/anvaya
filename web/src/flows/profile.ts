import type { City, Language, Profile } from '@anvaya/shared'
import { NewName } from '@anvaya/shared'
import type { Call, Result } from '../api/client'
import { hold, madeOf } from './held'
import type { Flow } from './held'
import { createPage, troubleWith } from './page'
import type { PageTrouble } from './page'
import { together } from './together'

/** `city`: a city needs its country, and a country its city. Both can be left empty. */
export type ProfileTrouble = 'name' | 'city' | PageTrouble

export type ProfileState =
  | { show: 'loading' }
  | { show: PageTrouble | 'gone' }
  | {
      show: 'profile'
      /** With `me.check`, others go on seeing the name and city from before. */
      me: Profile
      /** "May AI write down and translate what you say?" Null while they never answered. */
      aiAllowed: boolean | null
      doing: 'nothing' | 'working' | 'saved'
      trouble: ProfileTrouble | null
    }
  /** Signed out on this phone. Go to where people sign in. */
  | { show: 'left' }

/** As it is in the fields. */
export interface Written {
  name: string
  language: Language
  cityName: string
  /** Two letters, from `countriesIn(language)`. Empty when they chose none. */
  country: string
}

export interface ProfileFlow extends Flow<ProfileState> {
  open: () => Promise<void>
  close: () => void
  save: (written: Written) => Promise<void>
  /** Kept at once. A no deletes what AI made of what they said, so say that before. A yes makes it again. */
  allowAi: (allowed: boolean) => Promise<void>
  signOut: () => Promise<void>
}

const LOOK_EVERY_MS = 5000

interface Said {
  doing: 'nothing' | 'working' | 'saved'
  trouble: ProfileTrouble | null
  hasLeft: boolean
}

export function createProfile(call: Call): ProfileFlow {
  const said = hold<Said>({ doing: 'nothing', trouble: null, hasLeft: false })
  const page = createPage(
    async () => {
      const all = await together(call('seeProfile', {}), call('seeConsents', {}))
      if (!all.ok) return all
      const [me, consents] = all.data
      const answered = consents.items.find(({ kind }) => kind === 'ai_processing')
      return { ok: true, data: { me, aiAllowed: answered?.granted ?? null } }
    },
    ({ me }) => (me.check && ['checking', 'waiting'].includes(me.check.status) ? LOOK_EVERY_MS : undefined),
  )

  function now(): ProfileState {
    const { hasLeft, doing, trouble } = said.now()
    if (hasLeft) return { show: 'left' }
    const seen = page.now()
    return seen.show === 'ready' ? { show: 'profile', ...seen.data, doing, trouble } : seen
  }
  const state = madeOf([page, said], now)

  const stopWith = (trouble: ProfileTrouble) => {
    said.set({ doing: 'nothing', trouble, hasLeft: false })
  }

  /** What is shown afterwards is what the backend has. */
  async function does(what: () => Promise<Result<unknown>>, done: Partial<Said>): Promise<void> {
    if (said.now().doing === 'working') return
    said.set({ doing: 'working', trouble: null, hasLeft: false })
    const result = await what()
    if (!result.ok) {
      stopWith(troubleWith(result.error))
      return
    }
    if (!done.hasLeft) await page.open()
    said.set({ doing: 'nothing', trouble: null, hasLeft: false, ...done })
  }

  return {
    now: state.now,
    watch: state.watch,
    open: page.open,
    close: page.close,
    async save({ name, language, cityName, country }) {
      const seen = page.now()
      if (seen.show !== 'ready') return
      const newName = NewName.safeParse(name)
      const isWhole = (cityName.trim() === '') === (country === '')
      if (!newName.success || !isWhole) {
        stopWith(newName.success ? 'city' : 'name')
        return
      }
      const { me } = seen.data
      const city = country === '' ? null : { name: cityName.trim(), country }
      // Without a time zone of their own, it is the one of their city.
      const timeZone = isSame(me.city, city) ? me.timeZone : null
      const { pictureId } = me
      await does(() => call('updateProfile', { name: newName.data, language, city, timeZone, pictureId }), {
        doing: 'saved',
      })
    },
    allowAi: (granted) => does(() => call('setConsent', { kind: 'ai_processing', granted }), {}),
    signOut: () => does(() => call('signOut', {}), { hasLeft: true }),
  }
}

const isSame = (one: City | null, other: City | null) => one?.name === other?.name && one?.country === other?.country
