import type { LetterDraft, LetterDraftId } from '@anvaya/shared'
import type { Call } from '../api/client'
import type { createFilesUp, FileToSend } from './files-up'
import { hold } from './held'
import type { Flow } from './held'
import type { Refused } from './page'

export type ReadingTrouble = 'offline' | 'signed_out' | 'daily_limit' | 'too_long' | 'file_too_big' | 'failed'
/** AI writes down what was spoken, or types out what is on paper. Only when they ask for it. */
export type ReadingState =
  /** `may_we`: they haven't said yes to AI. Ask, then `allowAi()`. */
  | { is: 'none' | 'may_we' | 'sending' | 'waiting' }
  /** The words are in the field now. `doubtful` may have been crossed out, so ask about them. Say that AI read it. */
  | { is: 'ready'; from: 'speech' | 'pages'; doubtful: string[] }
  | { is: 'failed'; why: ReadingTrouble }

const LOOK_AGAIN_MS = 3000
const WHY: Partial<Record<Refused | LetterDraft['status'], ReadingTrouble>> = {
  offline: 'offline',
  sign_in_required: 'signed_out',
  daily_limit: 'daily_limit',
  too_long: 'too_long',
  file_too_big: 'file_too_big',
}

interface ReadingNeeds {
  call: Call
  files: ReturnType<typeof createFilesUp>
  /** Where the files go when they are sent, so they don't go up twice. */
  into: () => string
  read: (text: string) => void
}

export interface Reading extends Flow<ReadingState> {
  begin: (files: FileToSend[], mayUseAi: boolean) => Promise<void>
  /** Null when AI has nothing to do with it. */
  draft: () => { id: LetterDraftId; from: 'speech' | 'pages' } | null
  forget: () => void
  close: () => void
}

export function createReading({ call, files, into, read }: ReadingNeeds): Reading {
  const state = hold<ReadingState>({ is: 'none' })
  let made: ReturnType<Reading['draft']> = null
  let timer: ReturnType<typeof setTimeout> | undefined
  let latest = 0

  const failed = (why: Refused | LetterDraft['status']) => {
    state.set({ is: 'failed', why: WHY[why] ?? 'failed' })
  }

  function show(draft: LetterDraft, from: 'speech' | 'pages'): void {
    made = { id: draft.id, from }
    if (draft.status === 'waiting') {
      state.set({ is: 'waiting' })
      lookAgain(draft.id, from)
    } else if (draft.status === 'ready') {
      if (draft.text) read(draft.text)
      state.set({ is: 'ready', from, doubtful: draft.doubtful })
    } else failed(draft.status)
  }

  function lookAgain(id: LetterDraftId, from: 'speech' | 'pages'): void {
    const mine = latest
    timer = setTimeout(() => {
      void call('seeLetterDraft', { draftId: id }).then((seen) => {
        if (mine !== latest) return
        if (seen.ok) show(seen.data, from)
        else if (seen.error === 'offline') lookAgain(id, from)
        else failed(seen.error)
      })
    }, LOOK_AGAIN_MS)
  }

  const forget = () => {
    latest += 1
    clearTimeout(timer)
    made = null
    state.set({ is: 'none' })
  }

  async function start(some: FileToSend[]): Promise<void> {
    const mine = latest
    state.set({ is: 'sending' })
    const sent = await files.send(some, into())
    const draft = sent.ok ? await call('startLetterDraft', { mediaIds: sent.data }) : sent
    if (mine !== latest) return
    if (draft.ok) show(draft.data, some[0]?.kind === 'voice' ? 'speech' : 'pages')
    else if (draft.error === 'ai_not_allowed') state.set({ is: 'may_we' })
    else failed(draft.error)
  }

  return {
    now: state.now,
    watch: state.watch,
    async begin(some, mayUseAi) {
      const { is } = state.now()
      if (some.length === 0 || is === 'sending' || is === 'waiting') return
      forget()
      if (mayUseAi) await start(some)
      else state.set({ is: 'may_we' })
    },
    draft: () => made,
    forget,
    close() {
      latest += 1
      clearTimeout(timer)
    },
  }
}
