import type { Changes, EndpointName } from '@anvaya/shared'
import { vi } from 'vitest'
import type { OnLine } from '../../web/src/changes/keep-up'
import { createTruePage } from '../../web/src/changes/true-page'
import { createChildsPhone } from '../../web/src/flows/childs-phone'
import { createOverheard } from '../../web/src/flows/overheard'
import { createThing } from '../../web/src/flows/thing'
import { no, scripted, yes } from './flows'

const HOME = { id: 'home', name: 'Raman family', members: [] }
const NOTHING: Changes = { startAnew: false, gone: [], hasNew: false, live: true, next: 'n', askAgainInSeconds: 5 }
export const says = (more: Partial<Changes> = {}) => yes({ ...NOTHING, ...more })
export const list = (...items: unknown[]) => yes({ items, next: null })
export const meera = yes({ id: 'meera', name: 'Meera', language: 'en-IN', joined: true })
export const aThing = (by = 'arjun') => yes({ id: 'p', author: { personId: by } })

export const aChildsPhone = () =>
  createChildsPhone({ getItem: () => null, setItem: () => undefined, removeItem: () => undefined })

/** Meera has looked at something of Arjun's for a second, with a line that is only made up. The clock is a test's own. */
export async function opensPage({
  answers = {},
  hasLine = true,
  opens = true,
}: { answers?: object; hasLine?: boolean | 'never'; opens?: boolean } = {}) {
  const people = { seeProfile: meera, seeCircles: list(HOME), seeCircle: yes(HOME), seePost: aThing() }
  const script = scripted({ ...people, seeChanges: says(), signOut: yes({ done: true }), ...answers })
  const overheard = createOverheard()
  const childsPhone = aChildsPhone()
  const call = childsPhone.listenIn(overheard.listenIn(script.call))
  const lines: { on: OnLine; isOpen: boolean }[] = []
  const page = createTruePage({
    ...{ call, overheard, childsPhone },
    connect(on) {
      if (hasLine === 'never') throw new Error('This phone opens none')
      const line = { on, isOpen: true }
      lines.push(line)
      queueMicrotask(() => {
        if (hasLine) on.opened()
        else {
          line.isOpen = false
          on.closed(1006)
        }
      })
      return () => {
        line.isOpen = false
      }
    },
  })
  page.inFront(true)
  const thing = createThing(call, { kind: 'post', id: 'p' as never }, 10_000)
  page.join(thing.kept)
  // Or a test opens another page first.
  if (opens) await thing.open()
  await vi.advanceTimersByTimeAsync(1000)
  const open = () => lines.filter(({ isOpen }) => isOpen)
  const backend = Object.assign(script, {
    /** No request gets through, or these are the answers again. */
    isOffline(is: boolean, others: typeof script.answers = {}) {
      for (const name of Object.keys(script.answers) as EndpointName[])
        script.answers[name] = is ? no('offline') : others[name]
    },
  })
  return {
    ...{ backend, call, page, thing, lines, open },
    rings: async () => {
      open()[0]?.on.rang()
      await vi.advanceTimersByTimeAsync(0)
    },
    breaks: (code = 1006) => {
      const [line] = open()
      if (!line) throw new Error('There is no line')
      line.isOpen = false
      line.on.closed(code)
    },
  }
}
