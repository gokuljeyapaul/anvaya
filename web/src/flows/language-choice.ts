import type { Language } from '@anvaya/shared'
import type { Call } from '../api/client'
import type { Overheard, Whose } from './overheard'

/** One thing that is remembered, or null. */
export interface Memory {
  get: () => string | null
  set: (value: string | null) => void
}

export interface ChoiceNeeds {
  /** Those the app has. */
  ours: readonly Language[]
  /** Whether people checked what is agreed to in it. Only then it may be behind a private link. */
  mayBeOnLinks: (language: Language) => boolean
  /** The plain one, so that this doesn't listen to itself. */
  call: Call
  overheard: Overheard
  /** For good. */
  phone: Memory
  /** Only until this tab closes, so that a choice survives when an old phone loads the page again. */
  tab: Memory
  /** Somebody came or went, so another language may be right now. */
  changed: () => void
  /** Whether it is in their profile now. */
  saved: (isSaved: boolean) => void
}

type Person = Extract<Whose, { who: 'person' }>

/** Which language somebody wants, and putting what they chose into their profile. */
export function createChoice({ ours, mayBeOnLinks, call, overheard, phone, tab, changed, saved }: ChoiceNeeds) {
  const ifOurs = (language: string | null | undefined) => ours.find((one) => one === language) ?? null
  /** Theirs until it is in their profile. */
  let chosen = ifOurs(tab.get())
  let whose: Exclude<Whose, { who: 'link_opened' }> | { who: 'link'; language: null } = { who: 'nobody' }
  /** Answers about a person from before this are too old. */
  let since = 0
  let isSaving = false
  let hasTried = false

  const mayShow = (language: Language) => whose.who !== 'link' || mayBeOnLinks(language)
  const ifShown = (language: string | null | undefined) => {
    const found = ifOurs(language)
    return found && mayShow(found) ? found : null
  }
  const personNow = (): Person | null => (whose.who === 'person' ? whose : null)
  const forget = () => {
    chosen = null
    tab.set(null)
  }

  async function save(): Promise<void> {
    const person = personNow()
    // The app may not have their language yet. Their stories stay in it then, whatever the app is in.
    if (!chosen || !person || !ifOurs(person.language)) return
    if (person.language === chosen) forget()
    else if (!isSaving && !hasTried) await put(chosen, person)
  }

  async function put(language: Language, { id }: Person): Promise<void> {
    hasTried = true
    isSaving = true
    const isSaved = await putInProfile(call, id, language)
    isSaving = false
    since = overheard.moment()
    const person = personNow()
    if (isSaved && person?.id === id) whose = { ...person, language }
    // They may have chosen again meanwhile.
    if (chosen !== language) hasTried = false
    else saved(isSaved)
    await save()
  }

  function meet(person: Person): void {
    // What was chosen on the page of somebody else's link stays there.
    if (whose.who === 'link' || (person.isNew && ifOurs(person.language))) forget()
    if (personNow()?.id !== person.id) hasTried = false
    if (!chosen && ifOurs(person.language)) phone.set(person.language)
  }

  function hear(heard: Whose, asked: number): void {
    if (heard.who === 'link_opened') {
      since = asked
      if (whose.who !== 'link') whose = { who: 'link', language: null }
      return
    }
    if (heard.who === 'person') meet(heard)
    if (heard.who === 'nobody') forget()
    whose = heard
  }

  overheard.watch((heard, asked) => {
    // It may have the language from before their choice was saved, or be about whoever had this phone before the link.
    if (heard.who === 'person' && asked < since) return
    hear(heard, asked)
    if (heard.who !== 'nobody') changed()
    void save()
  })

  return {
    mayShow,
    now: () => ifShown(chosen) ?? (whose.who === 'nobody' ? null : ifShown(whose.language)) ?? ifShown(phone.get()),
    /** Once it is shown. */
    async choose(language: Language): Promise<void> {
      chosen = language
      tab.set(language)
      phone.set(language)
      hasTried = false
      await save()
    },
  }
}

/** The request takes the whole profile, so it is read first. */
async function putInProfile(call: Call, id: string, language: Language): Promise<boolean> {
  const seen = await call('seeProfile', {})
  if (!seen.ok || seen.data.id !== id) return false
  const { name, city, timeZone, pictureId } = seen.data
  return (await call('updateProfile', { name, language, city, timeZone, pictureId })).ok
}
