import type { Language, LetterId, LetterTranslation } from '@anvaya/shared'
import type { Call, Result } from '../api/client'
import { hold } from './held'
import type { Flow } from './held'

/** `not_allowed`: whoever wrote it said no to AI. `daily_limit`: it comes once there is money again. */
export type TranslationState =
  | { is: 'none' | 'waiting' | 'not_allowed' | 'daily_limit' | 'offline' | 'failed' }
  | { is: 'ready'; text: string; language: Language }

export interface Translation extends Flow<TranslationState> {
  ask: (letterId: LetterId, language: Language) => Promise<void>
  close: () => void
}

const LOOK_AGAIN_MS = 3000

export function createTranslation(call: Call): Translation {
  const state = hold<TranslationState>({ is: 'none' })
  let timer: ReturnType<typeof setTimeout> | undefined
  let latest = 0

  function show(made: Result<LetterTranslation>, again: () => void): void {
    if (!made.ok) {
      const why = made.error === 'ai_not_allowed' ? 'not_allowed' : 'failed'
      state.set({ is: made.error === 'offline' ? 'offline' : why })
      return
    }
    const { status, text, language } = made.data
    if (status !== 'ready') state.set({ is: status })
    else state.set(text === null ? { is: 'failed' } : { is: 'ready', text, language })
    if (status === 'waiting') timer = setTimeout(again, LOOK_AGAIN_MS)
  }

  return {
    now: state.now,
    watch: state.watch,
    async ask(letterId, language) {
      const { is } = state.now()
      if (is === 'waiting' || is === 'ready') return
      const mine = (latest += 1)
      state.set({ is: 'waiting' })
      const look = () => {
        void call('seeLetterIn', { letterId, language }).then((seen) => {
          if (mine === latest) show(seen, look)
        })
      }
      const asked = await call('readLetterIn', { letterId, language })
      if (mine === latest) show(asked, look)
    },
    close() {
      latest += 1
      clearTimeout(timer)
    },
  }
}
