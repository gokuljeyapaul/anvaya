import type { EndpointName, Language, Output, Person } from '@anvaya/shared'
import type { Call } from '../api/client'

/** Whose language to show. `isNew`: they said it just now, for a new account. */
export type Whose =
  | { who: 'person'; id: string; language: Language; isNew: boolean }
  /** Whoever answers from a private link. */
  | { who: 'link'; language: Language }
  | { who: 'nobody' }

export interface Overheard {
  /** The same requests. What their answers say about who is here goes to whoever watches. */
  listenIn: (call: Call) => Call
  /** `asked` is when it was asked for, as `moment` counts. */
  watch: (heard: (whose: Whose, asked: number) => void) => void
  moment: () => number
}

/** So that no screen has to tell the language who signed in or out. */
export function createOverheard(): Overheard {
  const watching = new Set<(whose: Whose, asked: number) => void>()
  let count = 0
  const moment = () => (count += 1)
  return {
    listenIn: (call) => async (name, input) => {
      const asked = moment()
      const result = await call(name, input)
      const whose = result.ok ? WHO[name]?.(result.data) : undefined
      if (whose) for (const heard of watching) heard(whose, asked)
      return result
    },
    watch(heard) {
      watching.add(heard)
    },
    moment,
  }
}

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
