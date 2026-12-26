import type { CircleId, Output, PersonId, RequestInput, ThreadId } from '@anvaya/shared'
import { createAfterAsking } from './after-asking'
import { belongsTo, placesFor } from './ask-start'
import type { AskFlow, AskNeeds, AskState } from './ask-state'
import { askTrouble, troubleThere, uploadTrouble } from './ask-trouble'
import { askable, firstOf } from './askable'
import type { Askable } from './askable'
import { asForChild, childrenFor, sayYesTo, whereNotAllowed } from './for-child'
import { hold } from './held'
import { newcomerTrouble, readNewcomer } from './newcomer'
import type { Newcomer } from './newcomer'
import { troubleWith } from './page'
import { createPlayer } from './player'
import { createRecorder } from './recorder'
import { newSendId } from './sharing'
import { together } from './together'
import { createUploads } from './upload'
import type { Used } from './upload'

type Asking = Extract<AskState, { show: 'question' }>
type Sent = Extract<AskState, { show: 'sent' }>

export function createAsk({ call, put, listen, sound, start = {} }: AskNeeds): AskFlow {
  const state = hold<AskState>({ show: 'loading' })
  const uploads = createUploads(call, put)
  const sendId = newSendId()
  const player = createPlayer(sound)
  const after = createAfterAsking(call)
  let secondsAllowed = 0
  let myId: PersonId | null = null
  const recorder = createRecorder(() => secondsAllowed, listen)
  let watching: (() => void)[] = []

  const change = (more: Partial<Asking>) => {
    const before = state.now()
    if (before.show === 'question') state.set({ ...before, ...more })
  }
  const changeSent = (more: Partial<Sent>) => {
    const before = state.now()
    if (before.show === 'sent') state.set({ ...before, ...more })
  }

  /** React opens twice while building. The second answer would undo what they chose after the first. */
  let loading: Promise<void> | null = null

  async function open(): Promise<void> {
    if (watching.length === 0) {
      watching = [
        recorder.watch(() => {
          change({ recorder: recorder.now() })
        }),
        player.watch(() => {
          change({ sound: player.now() })
        }),
        after.watch(showAfter),
      ]
    }
    const before = state.now()
    if (before.show === 'sent') after.open()
    if (before.show !== 'question' && before.show !== 'sent' && before.show !== 'stopped') {
      await (loading ??= load().finally(() => (loading = null)))
    }
  }

  async function load(): Promise<void> {
    state.set({ show: 'loading' })
    const all = await together(
      call('seeProfile', {}),
      call('seeCircles', {}),
      call('seeLimits', {}),
      childrenFor(call, start.childId),
    )
    if (!all.ok) {
      state.set({ show: troubleWith(all.error) })
      return
    }
    const [me, circles, limits, forOne] = all.data
    const before = await questionBefore()
    if (before && !before.ok) {
      state.set({ show: troubleWith(before.error) })
      return
    }
    secondsAllowed = limits.messageSeconds
    myId = me.id
    const { people, addTo, instead } = placesFor(circles.items, me.id, start, before?.data ?? null)
    if (people.length === 0 && addTo.length === 0) {
      state.set({ show: 'nobody' })
      return
    }
    state.set({
      ...{ show: 'question', people, who: firstOf(people, start), words: start.words ?? '', secondsAllowed },
      ...{ addTo, adding: { is: 'no' }, instead, ...forOne },
      ...{ recorder: recorder.now(), sending: false, trouble: null, sound: player.now() },
    })
  }

  const questionBefore = async () =>
    start.insteadOf === undefined ? null : call('seeThread', { threadId: start.insteadOf })

  async function ask({ recorder: heard, words, forChild }: Asking, who: Askable): Promise<void> {
    const { circleId, personId: tellerId, byLink } = who
    const send = (question: RequestInput<'ask'>['question']) =>
      call('ask', {
        circleId,
        tellerId,
        question,
        withoutJoining: byLink,
        sendId,
        ...belongsTo(start),
        ...asForChild(forChild),
      })
    const asked: Used<Output<'ask'>> =
      heard.is === 'recorded'
        ? await uploads.use(heard.recording, (audioId) => send({ kind: 'audio', audioId }))
        : await send({ kind: 'text', text: words.trim() })
    if (!asked.ok && asked.error === 'child_not_allowed_here' && forChild !== null && myId !== null)
      change({ notAllowed: await whereNotAllowed(call, { childId: forChild, me: myId }, [circleId]) })
    if (asked.ok) showSent(who, asked.data)
    else change({ sending: false, trouble: (asked.uploading ? uploadTrouble : troubleOf(byLink))(asked.error) })
  }

  async function handOver(who: Askable): Promise<void> {
    const threadId = start.insteadOf as ThreadId
    const asked = await call('handOver', { threadId, tellerId: who.personId, withoutJoining: who.byLink })
    if (asked.ok) showSent(who, asked.data)
    else change({ sending: false, trouble: troubleOf(who.byLink)(asked.error) })
  }

  /** In a gathering `too_many_tries` can mean either, so without a link it is the gathering. */
  const troubleOf = (byLink: boolean) => (byLink ? askTrouble : troubleThere)

  function showSent(who: Askable, { thread, linkUrl, expiresAt }: Output<'ask'>): void {
    const notByLink = who.joined ? 'joined' : 'must_join'
    after.begin(thread)
    const now = after.now()
    if (now.is === 'stopped') return
    const { check, opensAt, stopping } = now
    state.set({
      ...{ show: 'sent', who, threadId: thread.id, linkUrl, reach: expiresAt === null ? notByLink : 'link' },
      ...{ check, opensAt, stopping, invitation: { is: 'none' } },
    })
  }

  function showAfter(): void {
    const before = state.now()
    const now = after.now()
    if (before.show !== 'sent') return
    if (now.is === 'stopped') state.set({ show: 'stopped', who: before.who, how: now.how })
    else changeSent({ check: now.check, opensAt: now.opensAt, stopping: now.stopping })
  }

  async function add(circleId: CircleId, typed: Newcomer): Promise<void> {
    const before = state.now()
    if (before.show !== 'question' || before.adding.is === 'sending') return
    const place = before.addTo.find((one) => one.circleId === circleId)
    const newcomer = readNewcomer(typed)
    if (!place || !newcomer) {
      change({ adding: { is: 'refused', trouble: place ? 'name' : 'not_allowed' } })
      return
    }
    change({ adding: { is: 'sending' } })
    const added = await call('addMember', { circleId, ...newcomer })
    if (added.ok) {
      const who = askable(place, added.data, true)
      change({ people: [...before.people, who], who, trouble: null, adding: { is: 'no' } })
    } else change({ adding: { is: 'refused', trouble: newcomerTrouble(added.error) } })
  }

  async function send(): Promise<void> {
    const asking = state.now()
    if (asking.show !== 'question' || asking.sending || !asking.who || !isReady(asking)) return
    player.stop()
    change({ sending: true, trouble: null, notAllowed: [] })
    if (asking.instead) await handOver(asking.who)
    else await ask(asking, asking.who)
  }

  return {
    now: state.now,
    watch: state.watch,
    open,
    close() {
      after.close()
      recorder.close()
      player.stop()
      for (const leave of watching.splice(0)) leave()
    },
    choose(who) {
      change({ who, trouble: null, notAllowed: [] })
    },
    add,
    chooseChild(forChild) {
      change({ forChild, trouble: null, notAllowed: [] })
    },
    async allowChild() {
      const now = state.now()
      if (now.show !== 'question' || now.sending || now.forChild === null) return
      const said = await sayYesTo(call, now.forChild, now.notAllowed)
      if (said?.ok) await send()
      else if (said) change({ trouble: askTrouble(said.error) })
    },
    write(words) {
      change({ words })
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
      uploads.forget()
      recorder.put(null)
    },
    send,
    stopQuestion: after.stop,
    async agree() {
      const agreed = await call('agree', {})
      if (agreed.ok) await send()
      else change({ trouble: askTrouble(agreed.error) })
    },
    async invite() {
      const sent = state.now()
      if (sent.show !== 'sent' || sent.invitation.is === 'making') return
      changeSent({ invitation: { is: 'making' } })
      const { circleId, personId } = sent.who
      const invited = await call('invite', { circleId, who: { kind: 'already_here', personId } })
      changeSent({ invitation: invited.ok ? { is: 'ready', linkUrl: invited.data.linkUrl } : { is: 'failed' } })
    },
  }
}

/** Is there something to send? */
export const isReady = ({
  who,
  instead,
  recorder,
  words,
}: Pick<Asking, 'who' | 'instead' | 'recorder' | 'words'>): boolean =>
  who !== null &&
  (instead !== null || recorder.is === 'recorded' || (recorder.is !== 'recording' && words.trim() !== ''))
