import { beforeEach, expect, it, vi } from 'vitest'
import { calmFamily } from '../support/calm'
import type { CalmFamily } from '../support/calm'
import { membersOf, relativeIn, updateProfile } from '../support/circles'
import type { Someone } from '../support/circles'
import { must } from '../support/people'
import { decide, onlyCase, report, twoAdmins } from '../support/safety'
import { seeMyTag, setMyTag, tagSeen } from '../support/tags'

/** SPEC 22.12 and 30.6: words in a tag are a name. Said to be about a child they stay away, but others can take their place. */
vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 })

let family: CalmFamily
let kavya: Someone
let admin: Someone
beforeEach(async () => {
  family = await calmFamily()
  kavya = await relativeIn(family.world, family.circle, 'Kavya')
  admin = (await twoAdmins(family.world)).first
})

interface Named {
  says: (words: string) => Promise<unknown>
  thing: () => Promise<{ kind: string; id: string }>
  seen: () => Promise<string | null | undefined>
}
const NAMES: Record<string, Named> = {
  'words in a tag': {
    says: async (words) => must(await setMyTag(family.arjun.call, family.circle, { words })),
    thing: async () => ({ kind: 'tag', id: must(await seeMyTag(family.arjun.call, family.circle)).tag?.id ?? '' }),
    seen: () => tagSeen(kavya.call, family.circle, family.arjun.id),
  },
  'a name': {
    says: async (name) =>
      must(await updateProfile(family.arjun.call, { name, language: 'en-IN', city: null, timeZone: null })),
    thing: () => Promise.resolve({ kind: 'person', id: family.arjun.id }),
    seen: async () => (await membersOf(kavya.call, family.circle)).find(({ id }) => id === family.arjun.id)?.name,
  },
}

const ORDERS = [
  ['child_sexual', 'other'],
  ['other', 'child_sexual'],
] as const
const EACH = Object.keys(NAMES).flatMap((which) => ORDERS.map((said) => [which, ...said] as const))

it.each(EACH)(
  '%s that was reported as %s and then as %s can become another, once an admin has answered',
  async (which, earlier, later) => {
    const { world, meera, appa } = family
    const one = NAMES[which]
    if (!one) throw new Error(which)
    const says = async (words: string) => {
      await one.says(words)
      await world.settle()
      return one.seen()
    }
    expect(await says('Chotu')).toBe('Chotu')
    const thing = (await one.thing()) as never
    must(await report(meera.call, thing, earlier))
    must(await report(appa.call, thing, later))
    await world.settle()
    expect(await one.seen()).not.toBe('Chotu')
    // While it waits, nothing opens it.
    expect(await says('Our Chotu')).not.toBe('Our Chotu')
    must(await decide(admin.call, (await onlyCase(admin.call)).id, 'closed'))
    await world.settle()
    expect(await says('Chotu')).not.toBe('Chotu')
    expect(await says('The tall one')).toBe('The tall one')
    expect(world.problems).toEqual([])
  },
)
