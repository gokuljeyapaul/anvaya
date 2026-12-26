import type { Language } from '@anvaya/shared'
import { hold } from './held'
import type { Flow } from './held'
import { createChoice } from './language-choice'
import type { ChoiceNeeds } from './language-choice'
import { directionOf, firstOf, OWN_NAMES, tagOf } from './languages'
import type { LanguageFile } from './words'

const ENGLISH: Language = 'en-IN'
/** Kept on a phone by a test only. Every word is 40% longer, to find what doesn't fit. Nobody is offered it. */
export const STRETCHED = 'en-XA'
const LONGEST_WAIT_MS = 3000

/** `not_loaded`: its words didn't come, so nothing changed. `not_saved`: it changed here, but not in their profile. */
export type LanguageTrouble = 'not_loaded' | 'not_saved'

export interface LanguageState<W, L> {
  language: Language
  /** The same for `Intl`, such as for days. */
  tag: string
  words: W
  /** For `lang` on a sentence that is still English. */
  langs: L
  /** All that may be on this page, each by its own name. With only one there is nothing to choose, so show no globe. */
  options: { language: Language; tag: string; name: string }[]
  /** False only at the start, for 3 seconds at most, while the first words are on their way. */
  isReady: boolean
  loading: Language | null
  /** AI translated these words, and no fluent reader has checked them yet: say so. */
  isByAi: boolean
  trouble: LanguageTrouble | null
}

export interface LanguageFlow<W, L> extends Flow<LanguageState<W, L>> {
  open: () => Promise<void>
  choose: (language: Language) => Promise<void>
}

export interface LanguageNeeds<W, L> extends Pick<ChoiceNeeds, 'call' | 'overheard' | 'phone' | 'tab'> {
  /** From `wordsFrom`. */
  wordsIn: (file: LanguageFile | 'stretched' | null) => { words: W; langs: L }
  offered: readonly Language[]
  /** Those that a page behind a private link may be in. `isComplete` looks again once the words are here. */
  forLinks: readonly Language[]
  isComplete: (file: LanguageFile) => boolean
  load: (language: Language) => Promise<LanguageFile>
  phoneLanguages: () => readonly string[]
  show: (tag: string, direction: 'ltr' | 'rtl') => void
}

export function createLanguage<W, L>(needs: LanguageNeeds<W, L>): LanguageFlow<W, L> {
  const { wordsIn, offered, load, phone } = needs
  const ours = (Object.keys(OWN_NAMES) as Language[]).filter((one) => one === ENGLISH || offered.includes(one))
  const isStretched = phone.get() === STRETCHED
  let latest = 0
  /** Being tapped now, before its words are here. */
  let tapped: Language | null = null
  let coming: { language: Language; shown: Promise<boolean> } | null = null
  const files = new Map<Language, Promise<LanguageFile>>()
  /** Listed for links, and then not complete. */
  const refused = new Set<Language>()
  const choice = createChoice({
    mayBeOnLinks: (one) => one === ENGLISH || (needs.forLinks.includes(one) && !refused.has(one)),
    ...{ ...needs, ours, phone: isStretched ? { ...phone, set: () => undefined } : phone },
    changed() {
      if (state.now().options.length !== mayBe().length) change({ options: optionsNow() })
      void show(wanted())
    },
    saved(isSaved) {
      change({ trouble: isSaved ? null : 'not_saved' })
    },
  })
  const mayBe = () => ours.filter(choice.mayShow)
  const wanted = () => tapped ?? choice.now() ?? firstOf(needs.phoneLanguages(), mayBe()) ?? ENGLISH
  const optionsNow = () =>
    mayBe().map((language) => ({ language, tag: tagOf(language), name: OWN_NAMES[language] ?? language }))

  const state = hold<LanguageState<W, L>>({
    ...{
      language: ENGLISH,
      tag: isStretched ? STRETCHED : ENGLISH,
      ...wordsIn(isStretched ? 'stretched' : null),
    },
    options: optionsNow(),
    ...{ isReady: isStretched || wanted() === ENGLISH, loading: null, isByAi: false, trouble: null },
  })
  const change = (more: Partial<LanguageState<W, L>>) => {
    state.set({ ...state.now(), ...more })
  }

  function fileOf(language: Language): Promise<LanguageFile> {
    const file = files.get(language) ?? load(language)
    files.set(language, file)
    file.catch(() => files.delete(language))
    return file
  }

  /** Whether it is shown now. What was there stays until the new words are. */
  function show(language: Language): Promise<boolean> {
    if (coming?.language === language) return coming.shown
    const mine = (latest += 1)
    if (isStretched || language === state.now().language) {
      coming = null
      if (state.now().loading) change({ loading: null })
      return Promise.resolve(true)
    }
    change({ loading: language })
    const shown = turnTo(language, () => mine === latest)
    coming = { language, shown }
    return shown
  }

  async function turnTo(language: Language, isLatest: () => boolean): Promise<boolean> {
    const file = await (language === ENGLISH ? null : fileOf(language).catch(() => undefined))
    if (!isLatest()) return false
    coming = null
    if (file && !needs.isComplete(file)) {
      refused.add(language)
      if (!choice.mayShow(language)) {
        change({ options: optionsNow() })
        return (await show(wanted())) && false
      }
    }
    if (file === undefined) {
      change({ loading: null, isReady: true, trouble: 'not_loaded' })
      return false
    }
    const isByAi = file?.byAi.checked === null
    const tag = tagOf(language)
    change({ language, tag, ...wordsIn(file), isByAi, loading: null, isReady: true, trouble: null })
    needs.show(tag, directionOf(tag))
    return true
  }

  return {
    now: state.now,
    watch: state.watch,
    async open() {
      needs.show(state.now().tag, 'ltr')
      const timer = setTimeout(() => {
        change({ isReady: true })
      }, LONGEST_WAIT_MS)
      await show(wanted())
      clearTimeout(timer)
    },
    async choose(language) {
      if (!mayBe().includes(language) || isStretched) return
      tapped = language
      const isShown = await show(language)
      if (tapped === language) tapped = null
      if (isShown) await choice.choose(language)
    },
  }
}
