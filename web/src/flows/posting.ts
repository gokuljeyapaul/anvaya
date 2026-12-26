import type { ChildId, CircleId, Happened } from '@anvaya/shared'
import type { Call, Result } from '../api/client'
import type { PutFile } from '../recording/outbox'
import { createAfterSharing } from './after-sharing'
import { createFilesUp } from './files-up'
import { childrenFor, sayYesTo, whereNotAllowed } from './for-child'
import { hold } from './held'
import type { Flow } from './held'
import { troubleWith } from './page'
import { createPlayer } from './player'
import type { Sound } from './player'
import { postTrouble } from './post-trouble'
import { chosenAfter, filesOf, isReadyToPost, MOST_FILES, oneIfRead, pick, placeOf, toRead } from './posting-state'
import type { PostingState, Readable, Writing } from './posting-state'
import { createReading } from './reading'
import { createRecorder } from './recorder'
import type { Listen } from './recorder'
import { createSharing, morningOf, newSendId } from './sharing'
import type { Shared, When, Written } from './sharing'
import { together } from './together'

export interface PostingFlow extends Flow<PostingState> {
  open: () => Promise<void>
  close: () => void
  /** Chooses a circle, or no longer. */
  choose: (circleId: CircleId) => void
  write: (words: string) => void
  record: () => Promise<void>
  stop: () => Promise<void>
  playBack: () => void
  quiet: () => void
  recordAgain: () => void
  /** `page` is something handwritten, that AI may type out. */
  add: (files: Iterable<File>, kind: 'picture' | 'page') => void
  remove: (key: string) => void
  /** One of `children`, or nobody. */
  chooseChild: (childId: ChildId | null) => void
  /** At `child_not_allowed`: their own yes to those circles, and then it goes. */
  allowChild: () => Promise<void>
  happenedIn: (happened: Happened | null) => void
  when: (when: When) => void
  /** Has AI write down the recording, or type out the pages. The words come into `words`. */
  read: (what: Readable) => Promise<void>
  allowAi: () => Promise<void>
  send: () => Promise<void>
  agree: () => Promise<void>
  /** Afterwards, by its id: something that waits, before anybody else sees it. */
  stopSharing: (id: string) => Promise<void>
}

export interface PostingNeeds {
  call: Call
  put: PutFile
  listen: Listen
  sound: () => Sound
  /** `childId`: they came from the page of this child. */
  start?: { circleId?: string | undefined; childId?: string | undefined }
}

export function createPosting({ call, put, listen, sound, start = {} }: PostingNeeds): PostingFlow {
  const state = hold<PostingState>({ show: 'loading' })
  const filesUp = createFilesUp(call, put)
  const sharing = createSharing(call)
  const after = createAfterSharing(call)
  const player = createPlayer(sound)
  let secondsAllowed = 0
  const recorder = createRecorder(() => secondsAllowed, listen)
  let mayUseAi = false
  let wanted: Readable = 'voice'
  let gone: Shared[] = []
  /** The same until something went, so what did arrive without an answer never goes twice. */
  let sendId = newSendId()
  let watching: (() => void)[] = []

  const change = (make: (before: Writing) => Partial<Writing>) => {
    const before = state.now()
    if (before.show === 'writing') state.set({ ...before, ...make(before) })
  }
  const reading = createReading({
    call,
    files: filesUp,
    into: () => {
      const now = state.now()
      return now.show === 'writing' ? placeOf(now, now.chosen[0]) : ''
    },
    read: (text) => {
      change(({ words }) => ({ words: words.trim() === '' ? text : `${words}\n\n${text}` }))
    },
  })

  let loading: Promise<void> | null = null

  async function open(): Promise<void> {
    if (watching.length === 0) {
      watching = [
        recorder.watch(() => {
          change(() => ({ recorder: recorder.now() }))
        }),
        player.watch(() => {
          change(() => ({ sound: player.now() }))
        }),
        after.watch(() => {
          const now = state.now()
          if (now.show === 'shared') state.set({ ...now, things: after.now() })
        }),
        reading.watch(() => {
          change((before) => oneIfRead({ ...before, reading: reading.now() }))
        }),
      ]
    }
    const before = state.now()
    if (before.show === 'shared') after.begin(before.things)
    else if (before.show !== 'writing') await (loading ??= load().finally(() => (loading = null)))
  }

  async function load(): Promise<void> {
    state.set({ show: 'loading' })
    const all = await together(
      ...[call('seeProfile', {}), call('seeCircles', {}), call('seeLimits', {}), call('seeConsents', {})],
      childrenFor(call, start.childId),
    )
    if (!all.ok) {
      state.set({ show: troubleWith(all.error) })
      return
    }
    const [me, { items: circles }, limits, consents, forOne] = all.data
    secondsAllowed = limits.messageSeconds
    mayUseAi = consents.items.some(({ kind, granted }) => kind === 'ai_processing' && granted)
    if (circles.length === 0) {
      state.set({ show: 'no_circle' })
      return
    }
    const [only] = circles.length === 1 ? circles : circles.filter(({ id }) => id === start.circleId)
    state.set({
      ...{ show: 'writing', me, circles, chosen: only ? [only.id] : [], words: '', files: [], happened: null },
      ...{ recorder: recorder.now(), secondsAllowed, when: { is: 'now' }, reading: { is: 'none' } },
      ...forOne,
      ...{ sending: false, trouble: null, cityNeeded: [], sentTo: [], sound: player.now() },
    })
  }

  async function send(): Promise<void> {
    const now = state.now()
    if (now.show !== 'writing' || now.sending || !isReadyToPost(now)) return
    const at = now.when.is === 'day' ? morningOf(now.when.day) : null
    if (now.when.is === 'day' && at === null) {
      change(() => ({ trouble: 'wrong_day' }))
      return
    }
    player.stop()
    change(() => ({ sending: true, trouble: null, cityNeeded: [], notAllowed: [] }))
    const refused = now.when.is === 'now' ? await post(now) : await letters(now, at ? { at } : 'post')
    if (refused) await stay(refused, now)
    else showShared()
  }

  type No = Extract<Result<unknown>, { ok: false }>
  async function stay({ error, people = [] }: No, { forChild, chosen, me }: Writing): Promise<void> {
    const isChild = error === 'child_not_allowed_here' && forChild !== null
    const notAllowed = isChild ? await whereNotAllowed(call, { childId: forChild, me: me.id }, chosen) : []
    // A file may have been cleared meanwhile. AI's reading needs the ones it was made from.
    if (error === 'invalid_request' && !reading.draft()) filesUp.forget()
    change(({ circles }) => {
      const missing = new Map(circles.flatMap(({ members }) => members).map((member) => [member.id, member]))
      return {
        ...{ sending: false, trouble: postTrouble(error), sentTo: gone.flatMap(({ circleIds }) => circleIds) },
        notAllowed,
        cityNeeded: people.flatMap((id) => missing.get(id) ?? []),
      }
    })
  }

  async function post(now: Writing) {
    return share(now, placeOf(now), (written) => sharing.post(written, now.chosen))
  }

  async function letters(now: Writing, sendAs: 'post' | { at: string }) {
    const done = new Set(gone.flatMap(({ circleIds }) => circleIds))
    for (const circleId of now.chosen.filter((id) => !done.has(id))) {
      const refused = await share(now, placeOf(now, circleId), (it) => sharing.letter(it, circleId, sendAs))
      if (refused) return refused
    }
    return null
  }

  /** Null when it went. */
  async function share(now: Writing, into: string, go: (written: Written) => Promise<Result<Shared>>) {
    const draft = reading.draft()
    // Its pages come with the reading.
    const sent = await filesUp.send(filesOf(now, draft?.from === 'pages'), into)
    if (!sent.ok) return sent
    const { words, happened, forChild } = now
    const written = { text: words.trim() || null, mediaIds: sent.data, happened, forChild }
    const shared = await go({ ...written, draftId: draft?.id ?? null, sendId })
    if (!shared.ok) return shared
    gone = [...gone, shared.data]
    sendId = newSendId()
    return null
  }

  function showShared(): void {
    const now = state.now()
    if (now.show !== 'writing') return
    reading.close()
    state.set({ show: 'shared', circles: now.circles, things: gone })
    after.begin(gone)
  }

  return {
    now: state.now,
    watch: state.watch,
    open,
    stopSharing: after.stop,
    close() {
      after.close()
      recorder.close()
      reading.close()
      player.stop()
      for (const leave of watching.splice(0)) leave()
    },
    choose(circleId) {
      change((before) => ({ chosen: chosenAfter(before, circleId), trouble: null, notAllowed: [] }))
    },
    write(words) {
      change(() => ({ words }))
    },
    record() {
      player.stop()
      return recorder.start()
    },
    stop: recorder.stop,
    playBack() {
      const heard = recorder.now()
      if (heard.is === 'recorded') void player.play('mine', heard.recording.audio)
    },
    quiet: player.stop,
    recordAgain() {
      player.stop()
      reading.forget()
      recorder.put(null)
    },
    add(some, kind) {
      change(({ files }) => {
        const picked = [...some].map((file) => pick(file, kind))
        const usable = picked.filter((one) => one !== null)
        const all = [...files, ...usable].slice(0, MOST_FILES)
        return { files: all, trouble: usable.length < picked.length ? 'file_refused' : null }
      })
      if (kind === 'page') reading.forget()
    },
    remove(key) {
      const now = state.now()
      if (now.show === 'writing' && now.files.some((one) => one.key === key && one.kind === 'page')) reading.forget()
      change(({ files }) => ({ files: files.filter((one) => one.key !== key) }))
    },
    chooseChild(forChild) {
      change(() => ({ forChild, trouble: null, notAllowed: [] }))
    },
    async allowChild() {
      const now = state.now()
      if (now.show !== 'writing' || now.sending || now.forChild === null) return
      const said = await sayYesTo(call, now.forChild, now.notAllowed)
      if (said?.ok) await send()
      else if (said) change(() => ({ trouble: postTrouble(said.error) }))
    },
    happenedIn(happened) {
      change(() => ({ happened }))
    },
    when(when) {
      change((before) => oneIfRead({ ...before, when, trouble: null }))
    },
    read(what) {
      wanted = what
      return begin()
    },
    async allowAi() {
      const said = await call('setConsent', { kind: 'ai_processing', granted: true })
      mayUseAi = said.ok
      if (said.ok) await begin()
      else change(() => ({ trouble: postTrouble(said.error) }))
    },
    send,
    async agree() {
      const agreed = await call('agree', {})
      if (agreed.ok) await send()
      else change(() => ({ trouble: postTrouble(agreed.error) }))
    },
  }

  async function begin(): Promise<void> {
    const now = state.now()
    if (now.show === 'writing') await reading.begin(toRead(now, wanted), mayUseAi)
  }
}
