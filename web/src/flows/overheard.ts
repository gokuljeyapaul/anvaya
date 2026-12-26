import { contract } from '@anvaya/shared'
import type { Endpoint, EndpointName, Language, Output, Person } from '@anvaya/shared'
import type { Call, Result } from '../api/client'

/** Whose language to show. `isNew`: they said it just now, for a new account. */
export type Whose =
  | { who: 'person'; id: string; language: Language; isNew: boolean }
  /** Whoever answers from a private link. */
  | { who: 'link'; language: Language }
  /** A page behind a private link is opening. */
  | { who: 'link_opened' }
  | { who: 'nobody' }

export interface Overheard {
  /**
   * The same requests. What their answers say about who is here goes to whoever watches. When somebody is signed in and
   * nobody has said who, it asks, because any page can be the first and not each asks for their profile.
   */
  listenIn: (call: Call) => Call
  /** `asked` is when it was asked for, as `moment` counts. */
  watch: (heard: (whose: Whose, asked: number) => void) => void
  /** They have opened or heard something, so it isn't new any more. */
  watchSeen: (heard: () => void) => void
  moment: () => number
}

/** So that no screen has to tell the language who signed in or out. */
export function createOverheard(): Overheard {
  const watching = new Set<(whose: Whose, asked: number) => void>()
  const watchingSeen = new Set<() => void>()
  let count = 0
  const known = createKnown()
  const moment = () => (count += 1)
  const tell = (whose: Whose, asked: number) => {
    for (const heard of watching) heard(whose, asked)
  }

  function listenIn(call: Call): Call {
    const listening: Call = async (name, input) => {
      const asked = moment()
      // Before its answer, because what somebody agrees to there may be in the wrong language already.
      if (name === 'seeQuestion') tell({ who: 'link_opened' }, asked)
      known.asked(name)
      const result = await call(name, input)
      const whose = result.ok ? WHO[name]?.(result.data) : undefined
      if (whose) tell(whose, asked)
      if (result.ok && MARKS.has(name)) for (const heard of watchingSeen) heard()
      if (known.isMissing(name, whose, result)) void listening('seeProfile', {})
      return result
    }
    return listening
  }

  return {
    listenIn,
    watch(heard) {
      watching.add(heard)
    },
    watchSeen(heard) {
      watchingSeen.add(heard)
    },
    moment,
  }
}

/** Whether anybody has said who is here. */
function createKnown() {
  let isKnown = false
  /** Requests that will say it. */
  let coming = 0
  return {
    asked(name: EndpointName) {
      if (name in WHO) coming += 1
    },
    /** Somebody is signed in, and nothing says who. */
    isMissing(name: EndpointName, whose: Whose | undefined, result: Result<unknown>): boolean {
      if (name in WHO) coming -= 1
      if (whose) isKnown = whose.who === 'person'
      else if (!result.ok && NOBODY.has(result.error)) isKnown = false
      return result.ok && !(name in WHO) && !isKnown && coming === 0 && isTheirs(name)
    },
  }
}

/** Another person may be here after these. */
const NOBODY = new Set<string>(['sign_in_required', 'child_view_open'])

/** Answered only to somebody who is signed in. */
function isTheirs(name: EndpointName): boolean {
  const { access }: Endpoint = contract[name]
  return access.who === 'signed_in' || access.who === 'member'
}

const MARKS = new Set<EndpointName>(['markSeen', 'markHeard'])

const person = ({ id, language }: Person, isNew: boolean): Whose => ({ who: 'person', id, language, isNew })

const WHO: { [K in EndpointName]?: (data: Output<K>) => Whose } = {
  seeProfile: (me) => person(me, false),
  signIn: (me) => person(me, false),
  finishPasskeySignIn: (me) => person(me, false),
  updateProfile: (me) => person(me, true),
  signUp: (me) => person(me, true),
  join: (me) => person(me, true),
  finishPasskeyAccount: (made) => person(made.person, true),
  finishPasskeyJoin: (made) => person(made.person, true),
  seeQuestion: ({ language }) => ({ who: 'link', language }),
  signOut: () => ({ who: 'nobody' }),
  closeAccount: () => ({ who: 'nobody' }),
}
