import { connectLine } from './live-line'
import { createKeepUp } from './keep-up'
import type { KeepUp, KeepUpNeeds } from './keep-up'
import type { Call } from '../api/client'
import type { ChildsPhone } from '../flows/childs-phone'
import type { Kept, KeptList } from '../flows/looking'
import type { Overheard } from '../flows/overheard'

/** A flow may need only some of it. Not all of them play, or show something of their own. */
export type Joining = Pick<Kept, 'look'> & Partial<KeptList>

interface TruePageNeeds {
  call: Call
  overheard: Pick<Overheard, 'watch' | 'moment'>
  childsPhone: Pick<ChildsPhone, 'now' | 'watch'>
  connect?: KeepUpNeeds['connect']
}
export interface TruePage {
  /** While it is open. Gives back how to leave. */
  join: (flow: Joining) => () => void
  /** Something was opened or heard, so every open list asks what is still new. Also without a line. */
  seen: () => void
  /** Whether anybody can see the page. Say it again when the phone is online again. */
  inFront: (is: boolean) => void
}

/**
 * Keeps everything true that is open on this page, with one live line for all of it. It begins once somebody is signed
 * in, and ends with that, with a child's view, and when it is somebody else.
 */
export function createTruePage({ call, overheard, childsPhone, connect = connectLine }: TruePageNeeds): TruePage {
  const flows = new Set<Joining>()
  let who: { id: string; keepUp: KeepUp } | null = null
  let isInFront = false
  let areRung = false
  /** What was asked for before this may still say who was here. */
  let endedAt = 0
  let isLess: boolean | null = null

  /** What is taken away and what is new come together, and are asked for once. */
  function look(less: boolean): void {
    if (isLess === null) {
      queueMicrotask(() => {
        const wasLess = isLess === true
        isLess = null
        for (const flow of flows) flow.look(wasLess)
      })
    }
    isLess = less || isLess === true
  }

  function ring(are: boolean): void {
    areRung = are
    for (const flow of flows) flow.rings?.(are)
  }

  function begin(id: string): void {
    // The first answer says to start anew, and nobody has lost anything by then.
    let isFirst = false
    const keepUp = createKeepUp({
      async ask(since) {
        isFirst = since === undefined
        const said = await call('seeChanges', since === undefined ? {} : { since })
        if (said.ok) return said.data
        if (said.error === 'sign_in_required' && who?.keepUp === keepUp) end()
        throw new Error('Nobody said what has changed')
      },
      connect,
      drop() {
        look(!isFirst)
      },
      look() {
        look(false)
      },
      cover() {
        for (const flow of flows) flow.cover?.()
      },
      uncover() {
        for (const flow of flows) flow.uncover?.()
      },
      rings: ring,
      now: () => Date.now(),
      random: Math.random,
    })
    who = { id, keepUp }
    if (isInFront) keepUp.wake()
  }

  /** Whatever is still open asks for itself, and hears that it isn't theirs. */
  function end(): void {
    if (who === null) return
    who.keepUp.rest()
    who = null
    endedAt = overheard.moment()
    ring(false)
    look(true)
  }

  overheard.watch((whose, asked) => {
    if (whose.who === 'nobody') end()
    if (whose.who !== 'person' || asked < endedAt || childsPhone.now() || who?.id === whose.id) return
    end()
    begin(whose.id)
  })
  childsPhone.watch(() => {
    if (childsPhone.now()) end()
  })

  return {
    join(flow) {
      flows.add(flow)
      flow.rings?.(areRung)
      return () => flows.delete(flow)
    },
    seen() {
      for (const flow of flows) flow.seen?.()
    },
    inFront(is) {
      isInFront = is
      if (is) who?.keepUp.wake()
      else who?.keepUp.rest()
    },
  }
}

/** Tells it when the page is hidden, shown again, or online again. Phones that sleep hide it first. */
export function watchFront({ inFront }: Pick<TruePage, 'inFront'>): void {
  const look = () => {
    inFront(document.visibilityState === 'visible')
  }
  document.addEventListener('visibilitychange', look)
  window.addEventListener('online', look)
  window.addEventListener('pageshow', look)
  window.addEventListener('pagehide', () => {
    inFront(false)
  })
  look()
}
