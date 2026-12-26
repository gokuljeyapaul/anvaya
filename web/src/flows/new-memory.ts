import type { Happened, MemoryId } from '@anvaya/shared'
import { Title } from '@anvaya/shared'
import type { Call } from '../api/client'
import type { PutFile } from '../recording/outbox'
import { createFilesUp } from './files-up'
import { hold } from './held'
import type { Flow } from './held'
import { postTrouble } from './post-trouble'
import type { PostTrouble } from './post-trouble'
import { MOST_FILES, pick } from './posting-state'
import type { Picked } from './posting-state'
import { newSendId } from './sharing'

export interface WritingMemory {
  show: 'writing'
  title: string
  words: string
  /** As exactly as they know it, or null. */
  happened: Happened | null
  files: Picked[]
  keeping: boolean
  /** Everything they wrote and chose is still there. */
  trouble: PostTrouble | null
}

/** `kept`: go to its own page, where it can be shared once they were shown who would see it. */
export type NewMemoryState = WritingMemory | { show: 'kept'; memoryId: MemoryId }

export interface NewMemoryFlow extends Flow<NewMemoryState> {
  /** Its title, which it can't do without. */
  call: (title: string) => void
  write: (words: string) => void
  happenedIn: (happened: Happened | null) => void
  /** Pictures and films. */
  add: (files: Iterable<File>) => void
  remove: (key: string) => void
  keep: () => Promise<void>
}

export const isReadyToKeep = ({ title, keeping }: WritingMemory) => !keeping && Title.safeParse(title).success

/** Something to remember, with the day or the year when it was. It is for themselves alone until they share it. */
export function createNewMemory({ call, put }: { call: Call; put: PutFile }): NewMemoryFlow {
  const empty = { title: '', words: '', happened: null, files: [] }
  const state = hold<NewMemoryState>({ show: 'writing', ...empty, keeping: false, trouble: null })
  const filesUp = createFilesUp(call, put)
  const sendId = newSendId()
  const change = (make: (before: WritingMemory) => Partial<WritingMemory>) => {
    const before = state.now()
    if (before.show === 'writing') state.set({ ...before, ...make(before) })
  }

  async function save({ title, words, happened, files }: WritingMemory) {
    const sent = await filesUp.send(
      files.map(({ kind, file }) => ({ kind, file, contentType: file.type })),
      'memory',
    )
    if (!sent.ok) return sent
    const things = sent.data.map((id) => ({ kind: 'media', id }) as const)
    const text = words.trim() || null
    return call('createMemory', { title: title.trim(), text, happened, things, circleIds: [], sendId })
  }

  return {
    now: state.now,
    watch: state.watch,
    call(title) {
      change(() => ({ title }))
    },
    write(words) {
      change(() => ({ words }))
    },
    happenedIn(happened) {
      change(() => ({ happened }))
    },
    add(some) {
      change(({ files }) => {
        const picked = [...some].map((file) => pick(file, 'picture'))
        const usable = picked.filter((one) => one !== null)
        const trouble = usable.length < picked.length ? 'file_refused' : null
        return { files: [...files, ...usable].slice(0, MOST_FILES), trouble }
      })
    },
    remove(key) {
      change(({ files }) => ({ files: files.filter((one) => one.key !== key) }))
    },
    async keep() {
      const now = state.now()
      if (now.show !== 'writing' || !isReadyToKeep(now)) return
      change(() => ({ keeping: true, trouble: null }))
      const kept = await save(now)
      if (kept.ok) {
        state.set({ show: 'kept', memoryId: kept.data.id })
        return
      }
      // A file may have been cleared meanwhile, so it goes up again.
      if (kept.error === 'invalid_request') filesUp.forget()
      change(() => ({ keeping: false, trouble: postTrouble(kept.error) }))
    },
  }
}
