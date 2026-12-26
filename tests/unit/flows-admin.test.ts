import type { AdminCaseId } from '@anvaya/shared'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createAdmin } from '../../web/src/flows/admin'
import type { Passkeys } from '../../web/src/flows/passkeys'
import { no, NO_PASSKEYS, scripted, yes } from '../support/flows'

const C1 = 'c1' as AdminCaseId
const ONE = { id: C1, version: 3, why: 'disputed' }
const SEEN = { words: 'The jackfruit war', files: [] }
const DONE = yes({ done: true })
const cases = (items: unknown[], next: string | null = null) => yes({ items, next })
const WITH_PASSWORD = yes({ hasPassword: true })

beforeEach(() => {
  vi.useFakeTimers()
})
afterEach(() => {
  vi.useRealTimers()
})

async function open(answers = {}, passkeys: Passkeys = NO_PASSKEYS) {
  const backend = scripted({ seeCases: cases([ONE]), seeCase: yes(ONE), lookAtCase: yes(SEEN), ...answers })
  const flow = createAdmin(backend.call, passkeys)
  await flow.open()
  return { ...backend, flow }
}
const outside = { seeCases: no('not_found'), startAdmin: no('invalid_request'), seeWaysIn: WITH_PASSWORD }

it.each([
  { seeCases: no('not_found'), startAdmin: no('not_found') },
  { seeCases: no('offline') },
  { seeCases: no('internal_error') },
  { ...outside, startAdmin: no('offline') },
  { ...outside, startAdmin: no('internal_error') },
])('shows nothing to anybody who may be a stranger, with %o', async (answers) => {
  const seen: unknown[] = []
  const flow = createAdmin(scripted(answers).call, NO_PASSKEYS)
  seen.push(flow.now())
  flow.watch(() => seen.push(flow.now()))
  await flow.open()
  for (const one of seen) expect(one).toEqual({ show: 'nothing_here' })
})

it('says to an admin that there is no connection', async () => {
  const { flow, answers } = await open()
  answers.seeCases = no('offline')
  await flow.back()
  expect(flow.now()).toEqual({ show: 'offline' })
  answers.seeCases = no('internal_error')
  await flow.open()
  expect(flow.now()).toEqual({ show: 'failed' })
})

it('lets an admin in with a password, after a wrong one', async () => {
  const { flow, answers, asked } = await open(outside)
  expect(flow.now()).toMatchObject({ show: 'door', provesBy: 'password', isOver: false, trouble: null })
  answers.startAdmin = no('wrong_credentials')
  await flow.enter('typo')
  expect(flow.now()).toMatchObject({ show: 'door', isWorking: false, trouble: 'wrong' })
  answers.startAdmin = DONE
  answers.seeCases = cases([ONE])
  await flow.enter('murukku-1996')
  expect(asked.findLast(({ name }) => name === 'startAdmin')?.input).toEqual({ proof: { password: 'murukku-1996' } })
  expect(flow.now()).toMatchObject({ show: 'cases', cases: [ONE], hasMore: false })
})

it('takes a passkey where there is no password', async () => {
  const passkeys = { ...NO_PASSKEYS, use: () => Promise.resolve({ id: 'used' } as never) }
  const startProof = yes({ options: {} })
  const ways = { ...outside, seeWaysIn: yes({ hasPassword: false }), startProof }
  const { flow, answers, asked } = await open(ways, passkeys)
  Object.assign(answers, { startAdmin: DONE, seeCases: cases([]) })
  await flow.enter()
  expect(asked.findLast(({ name }) => name === 'startAdmin')?.input).toEqual({ proof: { passkey: { id: 'used' } } })
  const refused = await open(ways)
  await refused.flow.enter()
  expect(refused.flow.now()).toMatchObject({ show: 'door', trouble: 'no_passkey' })
})

it('shows no evidence before a tap, and lets nothing be seen unread', async () => {
  const { flow, times, asked } = await open({ decideCase: DONE })
  await flow.choose(C1)
  expect(flow.now()).toMatchObject({ show: 'case', evidence: null, whose: null })
  expect(times('lookAtCase')).toBe(0)
  await flow.decide('open')
  expect(times('decideCase')).toBe(0)
  await flow.look()
  expect(asked.at(-1)?.input).toEqual({ caseId: 'c1' })
  expect(flow.now()).toMatchObject({ evidence: SEEN })
  await flow.decide('open')
  expect(asked.find(({ name }) => name === 'decideCase')?.input).toEqual({
    ...{ caseId: 'c1', decision: 'open', version: 3 },
  })
  expect(flow.now()).toMatchObject({ show: 'cases', did: 'open' })
  expect(JSON.stringify(flow.now())).not.toContain('jackfruit')
})

it('says that a child may be in it only after they said yes to that', async () => {
  const { flow, asked } = await open()
  await flow.choose(C1)
  await flow.look(true)
  expect(asked.at(-1)?.input).toEqual({ caseId: 'c1', mayShowAChild: true })
})

it('looks anew when something was added meanwhile', async () => {
  const { flow, answers } = await open({ decideCase: no('look_again') })
  await flow.choose(C1)
  await flow.look()
  answers.seeCase = yes({ ...ONE, version: 4 })
  await flow.decide('open')
  expect(flow.now()).toMatchObject({ show: 'case', one: { version: 4 }, evidence: null, trouble: 'look_again' })
})

it('goes back to the list when a case is gone, and to the door when their time is', async () => {
  const { flow, answers } = await open()
  await flow.choose(C1)
  answers.lookAtCase = no('not_found')
  await flow.look()
  expect(flow.now()).toMatchObject({ show: 'cases', trouble: 'look_again' })
  await flow.choose(C1)
  Object.assign(answers, outside)
  await flow.look()
  expect(flow.now()).toMatchObject({ show: 'door', isOver: true })
})

it('keeps nothing on the screen after 15 minutes, or when the page is put away', async () => {
  const { flow, answers } = await open()
  await flow.choose(C1)
  await flow.look()
  Object.assign(answers, outside)
  await vi.advanceTimersByTimeAsync(15 * 60_000)
  expect(flow.now()).toMatchObject({ show: 'door', isOver: true })

  Object.assign(answers, { seeCases: cases([ONE]) })
  await flow.open()
  await flow.choose(C1)
  const looking = flow.look()
  flow.close()
  await looking
  expect(flow.now()).toEqual({ show: 'nothing_here' })
  expect(vi.getTimerCount()).toBe(0)
})

it('adds older ones, each once', async () => {
  const { flow, answers } = await open({ seeCases: cases([ONE], 'older') })
  answers.seeCases = cases([ONE, { ...ONE, id: 'c2' }])
  await flow.more()
  expect(flow.now()).toMatchObject({ cases: [{ id: 'c1' }, { id: 'c2' }], hasMore: false, isWorking: false })
})

it('stops when they say so, and only says so when it did', async () => {
  const { flow, answers } = await open()
  await flow.leave()
  expect(flow.now()).toEqual({ show: 'offline' })
  answers.endAdmin = DONE
  await flow.leave()
  expect(flow.now()).toEqual({ show: 'left' })
})
