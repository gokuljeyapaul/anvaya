import type { Language } from '@anvaya/shared'
import { useEffect, useSyncExternalStore } from 'react'
import { overheard, plainBackend } from './backend'
import { createLanguage } from './language'
import type { LanguageFlow, LanguageState } from './language'
import type { Memory } from './language-choice'
import { filesAt } from './language-files'
import type { Copy, Langs, Words } from './say'
import { isComplete, spoken } from './words'

const KEPT_AS = 'anvaya.language'

/** A phone may forbid it, and there is none outside a browser. Then nothing is remembered. */
function memoryIn(storage: () => Storage): Memory {
  const attempt = <T>(work: () => T): T | null => {
    try {
      return work()
    } catch {
      return null
    }
  }
  return {
    get: () => attempt(() => storage().getItem(KEPT_AS)),
    set: (value) => {
      attempt(() => {
        if (value === null) storage().removeItem(KEPT_AS)
        else storage().setItem(KEPT_AS, value)
      })
    },
  }
}

export interface Speaking<En> {
  /** In a component, for its words. It draws again when the language changes. */
  useWords: () => Words<En>
  /** For the globe, and wherever `langs`, `tag` or `isByAi` are needed. */
  useLanguage: () => [LanguageState<Words<En>, Langs<En>>, LanguageFlow<Words<En>, Langs<En>>]
}

/**
 * Once for each design, in its `src/copy/index.ts`. `addresses` is where each file of `languages/` is. `forLinks` are
 * those in which people checked what is agreed to, so a page behind a private link may be in them.
 */
export function speakIn<En extends Copy>(
  en: En,
  addresses: Record<string, string>,
  forLinks: readonly Language[],
): Speaking<En> {
  const flow = createLanguage({
    wordsIn: (file) => spoken(en, file),
    ...filesAt(addresses, fetch),
    ...{ forLinks, isComplete: (file) => isComplete(en, file) },
    ...{ call: plainBackend, overheard },
    phoneLanguages: () => (typeof navigator === 'undefined' ? [] : navigator.languages),
    phone: memoryIn(() => localStorage),
    tab: memoryIn(() => sessionStorage),
    show(tag, direction) {
      document.documentElement.lang = tag
      document.documentElement.dir = direction
    },
  })
  let started: Promise<void> | null = null
  const useStart = () => {
    useEffect(() => {
      started ??= flow.open()
    }, [])
  }
  const wordsNow = () => flow.now().words
  return {
    useLanguage() {
      useStart()
      return [useSyncExternalStore(flow.watch, flow.now, flow.now), flow]
    },
    useWords() {
      useStart()
      return useSyncExternalStore(flow.watch, wordsNow, wordsNow)
    },
  } as Speaking<En>
}
