import { describe, expect, it } from 'vitest'
import { createBlocking } from '../../web/src/flows/blocking'
import { createDispute, mayAskSomebody } from '../../web/src/flows/dispute'
import { createReport, createReports } from '../../web/src/flows/report'
import { no, scripted, yes } from '../support/flows'

const LETTER = { kind: 'letter', id: 'a-letter' } as const
const list = (items: unknown[], next: string | null = null) => yes({ items, next })
const DONE = yes({ done: true })

describe('something is wrong here', () => {
  it('sends one report however often they tap, and takes back that one', async () => {
    const { call, asked, times } = scripted({ report: yes({ id: 'r1' }), takeBackReport: DONE })
    const flow = createReport(call, LETTER)
    await Promise.all([flow.send('threats'), flow.send('threats')])
    expect(times('report')).toBe(1)
    expect(asked[0]?.input).toEqual({ what: LETTER, category: 'threats' })
    expect(flow.now()).toEqual({ show: 'reported', needsAdmin: false, isWorking: false, trouble: null })
    await Promise.all([flow.takeBack(), flow.takeBack()])
    expect(asked.slice(1)).toEqual([{ name: 'takeBackReport', input: { reportId: 'r1' } }])
    expect(flow.now()).toEqual({ show: 'taken_back', needsAdmin: false })
  })

  it('knows that only an admin opens again what is about a child', async () => {
    const flow = createReport(scripted({ report: yes({ id: 'r1' }), takeBackReport: DONE }).call, LETTER)
    await flow.send('child_sexual')
    expect(flow.now()).toMatchObject({ show: 'reported', needsAdmin: true })
    await flow.takeBack()
    expect(flow.now()).toEqual({ show: 'taken_back', needsAdmin: true })
  })

  it.each([
    ['too_many_tries', 'too_many_tries'],
    ['not_found', 'not_found'],
    ['sign_in_required', 'signed_out'],
    ['offline', 'offline'],
    ['internal_error', 'failed'],
  ])('never says that it was reported after %s', async (error, trouble) => {
    const { call, answers } = scripted({ report: no(error) })
    const flow = createReport(call, LETTER)
    await flow.takeBack()
    await flow.send('fraud')
    expect(flow.now()).toEqual({ show: 'choosing', isSending: false, trouble })
    answers.report = yes({ id: 'r1' })
    await flow.send('fraud')
    expect(flow.now()).toMatchObject({ show: 'reported' })
    answers.takeBackReport = no('offline')
    await flow.takeBack()
    expect(flow.now()).toMatchObject({ show: 'reported', isWorking: false, trouble: 'offline' })
  })

  it('lists what they reported, and says when one was taken back', async () => {
    const { call, answers } = scripted({ seeReports: list([{ id: 'r1' }]), takeBackReport: DONE })
    const flow = createReports(call)
    await flow.open()
    expect(flow.now()).toMatchObject({ show: 'ready', data: { reports: [{ id: 'r1' }], didTakeBack: false } })
    answers.seeReports = list([])
    await flow.takeBack('r1' as never)
    expect(flow.now()).toMatchObject({ data: { reports: [], didTakeBack: true, trouble: null } })
    answers.takeBackReport = no('offline')
    await flow.takeBack('r1' as never)
    expect(flow.now()).toMatchObject({ data: { didTakeBack: false, isWorking: false, trouble: 'offline' } })
  })
})

describe('blocking', () => {
  const [me, appa, chitti] = ['me', 'appa', 'chitti'].map((id) => ({ id, name: id }))
  const answers = {
    ...{ seeProfile: yes(me), seeBlocked: list([]), block: DONE, unblock: DONE },
    seeCircles: list([{ members: [me, appa] }, { members: [me, appa, chitti] }]),
  }

  it('offers everybody else once, and shows whom they blocked', async () => {
    const backend = scripted({ ...answers })
    const flow = createBlocking(backend.call)
    await flow.open()
    expect(flow.now()).toMatchObject({ show: 'ready', data: { members: [appa, chitti], blocked: [], did: null } })
    backend.answers.seeBlocked = list([chitti])
    await flow.block('chitti' as never)
    expect(flow.now()).toMatchObject({ data: { blocked: [chitti], did: 'blocked' } })
    backend.answers.seeBlocked = list([])
    await flow.unblock('chitti' as never)
    expect(flow.now()).toMatchObject({ data: { blocked: [], did: 'unblocked' } })
  })

  it('never says that somebody is blocked who is not', async () => {
    const flow = createBlocking(scripted({ ...answers, block: no('offline') }).call)
    await flow.open()
    await flow.block('chitti' as never)
    expect(flow.now()).toMatchObject({ data: { blocked: [], did: null, isWorking: false, trouble: 'offline' } })
  })
})

describe('asking somebody to look', () => {
  it('asks once, with their yes', async () => {
    const { call, asked } = scripted({ dispute: DONE })
    const flow = createDispute(call, LETTER)
    await Promise.all([flow.ask(), flow.ask()])
    expect(asked).toEqual([{ name: 'dispute', input: { what: LETTER, letsAnAdminSeeIt: true } }])
    expect(flow.now()).toEqual({ doing: 'asked', trouble: null })
  })

  it('can be tried again after ten in a day', async () => {
    const { call, answers } = scripted({ dispute: no('too_many_tries') })
    const flow = createDispute(call, LETTER)
    await flow.ask()
    expect(flow.now()).toEqual({ doing: 'nothing', trouble: 'too_many_tries' })
    answers.dispute = DONE
    await flow.ask()
    expect(flow.now().doing).toBe('asked')
  })

  it('is offered while it can change something', () => {
    expect(mayAskSomebody({ status: 'held' })).toBe(true)
    expect(mayAskSomebody({ status: 'held', answered: 'once' })).toBe(true)
    expect(mayAskSomebody({ status: 'held', answered: 'twice' })).toBe(false)
    expect(mayAskSomebody({ status: 'disputed' })).toBe(false)
    expect(mayAskSomebody({ status: 'checking' })).toBe(false)
  })
})
