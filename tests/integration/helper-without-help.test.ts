import { describe, expect, it, vi } from 'vitest'
import {
  HELPER_PRICES,
  household,
  readyToSend,
  waitingIn,
  records,
  seeHelper,
  startHelper,
  talksToHelper,
} from '../support/helper'
import { has, letterWorld, sendLetter } from '../support/letters'
import type { WorldOptions } from '../support/world'
import { must } from '../support/people'

vi.setConfig({ testTimeout: 30_000 })
const UNAVAILABLE = { ok: false, error: 'helper_unavailable' }

async function open(options: WorldOptions = {}) {
  const world = await letterWorld(undefined, options)
  return { world, family: await household(world) }
}
type Open = Awaited<ReturnType<typeof open>>

const spent = async ({ world }: Open) => {
  const { rows } = await world.db.query<{ paise: number }>('select coalesce(sum(paise), 0)::int as paise from spending')
  return rows[0]?.paise ?? 0
}
const noMoneyLeft = ({ world }: Open) =>
  world.db.query(`insert into spending (day, paise) values ((now() at time zone 'Asia/Kolkata')::date, 7500)
    on conflict (day) do update set paise = 7500`)
/** The way of the buttons. */
async function tapsALetter({ world, family }: Open) {
  const mediaIds = [await records(world, family.paati.call)]
  must(await sendLetter(family.paati.call, family.circle, { to: { personId: family.arjun.id }, mediaIds }))
  expect((await has(family.arjun.call)).letters).toHaveLength(1)
}

describe('HELPER=off', () => {
  it('there is no helper, and everything else works', async () => {
    const here = await open({ hasHelper: false })
    const { call } = here.family.paati
    expect(await seeHelper(call)).toEqual({ ok: true, data: { isThere: false } })
    expect(await startHelper(call)).toEqual(UNAVAILABLE)
    await tapsALetter(here)
    expect(here.world.problems).toEqual([])
  })
})

describe('money', () => {
  it('each thing she says is paid for from the budget of the day', async () => {
    const here = await open()
    const talk = await talksToHelper(here.world, here.family.paati.call)
    const before = await spent(here)
    await talk.says('Hmm')
    expect(await spent(here)).toBeGreaterThanOrEqual(before + HELPER_PRICES.hearClip + HELPER_PRICES.understand)
  })

  it('nothing is asked of anybody once it has run out, and the buttons still work', async () => {
    const here = await open()
    const { world, family } = here
    const talk = await talksToHelper(world, family.paati.call)
    await noMoneyLeft(here)
    const calls = world.ai.calls.length
    expect(await talk.trySaying('Any new messages?')).toEqual(UNAVAILABLE)
    expect(world.ai.calls).toHaveLength(calls)
    await tapsALetter(here)
  })

  it('what waits for her yes can still be sent with a tap', async () => {
    const here = await open()
    const { world, family } = here
    const talk = await talksToHelper(world, family.paati.call)
    const ready = await readyToSend(world, talk)
    await noMoneyLeft(here)
    expect(must(await talk.tell({ kind: 'tap', pendingId: waitingIn(ready), yes: true }))).toMatchObject({
      speech: null,
    })
    expect((await has(family.arjun.call)).letters).toHaveLength(1)
  })
})

describe('when Sarvam fails', () => {
  it.each(['hear', 'understand'])('at "%s", she is told, nothing is done, and she can try again', async (broken) => {
    const { world, family } = await open()
    const talk = await talksToHelper(world, family.paati.call)
    world.ai.broken.add(broken)
    expect(await talk.trySaying('Send a message to Arjun')).toEqual(UNAVAILABLE)
    world.ai.broken.clear()
    world.helper.words.length = 0
    expect((await talk.says('Send a message to Arjun')).wants).toBe('recording')
  })

  it('a helper that cannot speak still shows its words', async () => {
    const { world, family } = await open()
    world.ai.broken.add('read_aloud')
    const talk = await talksToHelper(world, family.paati.call)
    expect(talk.started.says).not.toBe('')
    expect(talk.started.speech).toBeNull()
    await readyToSend(world, talk)
    await talk.says('Yes')
    expect((await has(family.arjun.call)).letters).toHaveLength(1)
  })
})
