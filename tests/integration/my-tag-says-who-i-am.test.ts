import { expect, it, vi } from 'vitest'
import { openView, VIEW_OPEN } from '../support/children'
import { newPerson, removeMember } from '../support/circles'
import type { Call } from '../../web/src/api/client'
import { twoCircles } from '../support/parents'
import { must } from '../support/people'
import { members, seeMyTag, setMyTag } from '../support/tags'

/** SPEC 30.1: whoever asks who they are in a circle hears which of its members that is, and nobody hears more by it. */
vi.setConfig({ testTimeout: 60_000 })
const NOT_FOUND = { ok: false, error: 'not_found' }
const SIGNED_OUT = { ok: false, error: 'sign_in_required' }

it('is only ever the one who asks, whoever they are and whomever they name', async () => {
  const { arjun, meera, suresh, circle, cousins } = await twoCircles()
  for (const [one, home] of [
    [arjun, circle],
    [meera, circle],
    [arjun, cousins],
    [suresh, cousins],
  ] as const) {
    expect(must(await seeMyTag(one.call, home))).toEqual({ me: one.id, tag: null, suggested: null })
    const named = one.id === meera.id ? arjun.id : meera.id
    expect(must(await setMyTag(one.call, home, members(named, 'cousin')))).toMatchObject({ me: one.id })
    expect(must(await seeMyTag(one.call, home)).me).toBe(one.id)
  }
})

it('says nothing to an outsider, somebody taken out, a phone in a child’s view, or somebody without an account', async () => {
  const { world, arjun, meera, suresh, circle, cousins, child } = await twoCircles()
  const refuses = async (call: Call, refusal: object) => {
    expect(await seeMyTag(call, cousins)).toEqual(refusal)
    expect(await setMyTag(call, cousins, { words: 'Chotu' })).toEqual(refusal)
  }
  await refuses((await newPerson(world, 'Ravi')).call, NOT_FOUND)
  expect(await seeMyTag(suresh.call, circle)).toEqual(NOT_FOUND)
  must(await seeMyTag(arjun.call, cousins))
  must(await removeMember(meera.call, cousins, arjun.id))
  await refuses(arjun.call, NOT_FOUND)
  await refuses(world.browser(), SIGNED_OUT)
  must(await openView(meera.call, child.id))
  await refuses(meera.call, VIEW_OPEN)
})
