import type { Language } from '@anvaya/shared'
import { vi } from 'vitest'
import { createLanguage } from '../../web/src/flows/language'
import { createOverheard } from '../../web/src/flows/overheard'
import { wordsFrom } from '../../web/src/flows/words'
import type { LanguageFile } from '../../web/src/flows/words'
import { no, scripted, yes } from './flows'

const en = { go: 'Send' }
export const fileOf = (language: Language, to: string): LanguageFile => ({
  language,
  byAi: { checked: null, sentences: { go: { en: 'Send', to } } },
  byPeople: { checked: null, sentences: {} },
})
export const FILES: Record<string, LanguageFile> = { 'ta-IN': fileOf('ta-IN', 'அ'), 'hi-IN': fileOf('hi-IN', 'क') }

/** What a phone keeps, for good or only for this tab. */
function memory(first: string | null = null) {
  const kept = { value: first }
  return { kept, get: () => kept.value, set: (value: string | null) => void (kept.value = value) }
}
export const profile = (language: Language) => ({
  ...{ id: 'p', name: 'Meera', language, joined: true, city: null, timeZone: 'Asia/Kolkata', pictureId: null },
})

export interface Given {
  phone?: string[]
  kept?: string
  tab?: string
  loads?: () => Promise<LanguageFile>
  /** Checked by people, so somebody can say yes in it behind a private link. */
  forLinks?: Language[]
  isComplete?: () => boolean
}
export function family(more: Given = {}) {
  const backend = scripted({ seeProfile: no('sign_in_required'), updateProfile: yes({}) })
  const overheard = createOverheard()
  const shown: { tag: string; direction: string }[] = []
  const [phone, tab] = [memory(more.kept), memory(more.tab)]
  const loaded: string[] = []
  const load = vi.fn((language: Language) => {
    loaded.push(language)
    const file = FILES[language]
    return more.loads ? more.loads() : file ? Promise.resolve(file) : Promise.reject(new Error('none'))
  })
  const flow = createLanguage({
    ...{
      wordsIn: (file: Parameters<typeof wordsFrom>[1]) => wordsFrom(en, file),
      offered: ['hi-IN', 'ta-IN'],
      load,
      call: backend.call,
      overheard,
    },
    ...{ phoneLanguages: () => more.phone ?? ['en-US'], phone, tab },
    forLinks: more.forLinks ?? ['hi-IN', 'ta-IN'],
    isComplete: more.isComplete ?? (() => true),
    show: (tag, direction) => shown.push({ tag, direction }),
  })
  const call = overheard.listenIn(backend.call)
  return { flow, call, backend, loaded, shown, phone: phone.kept, tab: tab.kept, load }
}
export const now = ({ flow }: ReturnType<typeof family>) => [flow.now().language, flow.now().words.go]
