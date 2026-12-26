import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createAsk } from '../../web/src/flows/ask'
import { fakeMicrophone, fakeSound, no, scripted, VOICE, yes } from '../support/flows'

const ARJUN = { id: 'arjun', name: 'Arjun', language: 'en-IN', joined: true }
const member = (id: string, more: object) => ({ id, name: id, joined: true, role: 'member', callName: null, ...more })
const CIRCLE = {
  id: 'circle',
  name: 'Raman family',
  members: [member('arjun', { role: 'core' }), member('raman', { joined: false, callName: 'Appa' })],
}
const LIMITS = yes({ messageSeconds: 60, storySeconds: 300 })
const sent = () => Promise.resolve(true)

beforeEach(() => {
  vi.useFakeTimers()
})
afterEach(() => {
  vi.useRealTimers()
})

describe('asking', () => {
  const people = { seeProfile: yes(ARJUN), seeCircles: yes({ items: [CIRCLE], next: null }), seeLimits: LIMITS }
  const upload = yes({ audioId: 'audio-1', uploadUrl: 'https://files.test/1' })
  const thread = { id: 'thread', turns: [{ kind: 'question' }] }
  const asked = (more = {}) => yes({ thread, linkUrl: 'https://anvaya.test/answer#x', expiresAt: 'soon', ...more })

  async function appaChosen(answers: object) {
    const backend = scripted({ ...people, ...answers })
    const ask = createAsk({ call: backend.call, put: sent, listen: fakeMicrophone().listen, sound: fakeSound })
    await ask.open()
    const state = ask.now()
    if (state.show !== 'question') throw new Error(`It shows ${state.show}`)
    ask.choose(state.people[0] ?? null)
    return { ask, backend }
  }
  async function recorded(answers: object) {
    const { ask, backend } = await appaChosen(answers)
    await ask.record()
    await vi.advanceTimersByTimeAsync(3000)
    await ask.stop()
    return { ask, backend }
  }

  it('offers everybody but oneself, by the name one calls them', async () => {
    const { ask } = await appaChosen({})
    expect(ask.now()).toMatchObject({ people: [{ personId: 'raman', name: 'Appa', circleName: 'Raman family' }] })
  })

  it('loads once when React opens it twice, so nothing they chose is lost', async () => {
    const backend = scripted(people)
    const ask = createAsk({ call: backend.call, put: sent, listen: fakeMicrophone().listen, sound: fakeSound })
    const first = ask.open()
    ask.close()
    await Promise.all([first, ask.open()])
    expect(backend.times('seeCircles')).toBe(1)
    expect(ask.now()).toMatchObject({ show: 'question' })
  })

  it('says so when there is nobody to ask yet', async () => {
    const { call } = scripted({ ...people, seeCircles: yes({ items: [], next: null }) })
    const ask = createAsk({ call, put: sent, listen: fakeMicrophone().listen, sound: fakeSound })
    await ask.open()
    expect(ask.now()).toEqual({ show: 'nobody' })
  })

  describe('somebody who isn’t in the circle yet', () => {
    const PAATI = { name: ' Kamala ', callName: 'Paati', language: 'ta-IN' } as const
    const paati = member('kamala', { joined: false, callName: 'Paati' })
    const alone = { ...CIRCLE, members: [CIRCLE.members[0]] }
    const where = [{ circleId: 'circle', circleName: 'Raman family' }]

    it('is added without an account, and chosen', async () => {
      const { ask, backend } = await appaChosen({ addMember: yes(paati) })
      expect(ask.now()).toMatchObject({ addTo: where, adding: { is: 'no' } })
      await ask.add('circle' as never, PAATI)
      expect(backend.asked.at(-1)).toEqual({
        name: 'addMember',
        input: { circleId: 'circle', name: 'Kamala', callName: 'Paati', language: 'ta-IN' },
      })
      const chosen = { personId: 'kamala', name: 'Paati', circleId: 'circle', byLink: true, joined: false }
      expect(ask.now()).toMatchObject({ people: [{ personId: 'raman' }, chosen], who: chosen, adding: { is: 'no' } })
    })

    it('can be the first one to ask', async () => {
      const seeCircles = yes({ items: [alone], next: null })
      const { call } = scripted({ ...people, seeCircles, addMember: yes(paati) })
      const ask = createAsk({ call, put: sent, listen: fakeMicrophone().listen, sound: fakeSound })
      await ask.open()
      expect(ask.now()).toMatchObject({ show: 'question', people: [], who: null, addTo: where })
      await ask.add('circle' as never, PAATI)
      expect(ask.now()).toMatchObject({ who: { name: 'Paati' } })
    })

    it('can only be added by whoever runs the circle', async () => {
      const members = [member('arjun', {}), member('raman', { callName: 'Appa' })]
      const { ask } = await appaChosen({ seeCircles: yes({ items: [{ ...CIRCLE, members }], next: null }) })
      expect(ask.now()).toMatchObject({ addTo: [] })
    })

    it.each([
      ['circle_full', 'circle_full'],
      ['not_found', 'not_allowed'],
      ['offline', 'offline'],
    ])('%s shows as %s, and what was asked stays', async (error, trouble) => {
      const { ask } = await appaChosen({ addMember: no(error) })
      ask.write('Why?')
      await ask.add('circle' as never, PAATI)
      expect(ask.now()).toMatchObject({ words: 'Why?', who: { name: 'Appa' }, adding: { is: 'refused', trouble } })
      await ask.add('circle' as never, { ...PAATI, name: ' ' })
      expect(ask.now()).toMatchObject({ adding: { is: 'refused', trouble: 'name' } })
    })
  })

  it.each([
    ['offline', 'offline'],
    ['sign_in_required', 'signed_out'],
    ['check_needed', 'check_needed'],
    ['too_many_tries', 'too_many_links'],
    ['storage_full', 'links_full'],
    ['said_not_them', 'said_not_them'],
    ['you_blocked_them', 'you_blocked_them'],
    ['too_long_to_share', 'too_long'],
    ['not_found', 'not_found'],
    ['internal', 'failed'],
  ])('%s shows as %s, and the recording stays', async (error, trouble) => {
    const { ask, backend } = await recorded({ startUpload: upload, ask: no(error) })
    await ask.send()
    expect(ask.now()).toMatchObject({ trouble, sending: false, recorder: { is: 'recorded', recording: VOICE } })

    backend.answers.ask = asked()
    await ask.send()
    expect(ask.now()).toMatchObject({ show: 'sent', reach: 'link' })
    // What had arrived isn't sent twice.
    expect(backend.times('startUpload')).toBe(1)
    ask.close()
  })

  it('agrees once to the check, and then sends', async () => {
    const { ask, backend } = await recorded({
      startUpload: upload,
      ask: no('check_needed'),
      agree: yes({ done: true }),
    })
    await ask.send()
    backend.answers.ask = asked()
    await ask.agree()
    expect(ask.now()).toMatchObject({ show: 'sent' })
  })

  it('sends the recording again when it was cleared meanwhile', async () => {
    const { ask, backend } = await recorded({ startUpload: upload, ask: no('invalid_request') })
    await ask.send()
    expect(backend.times('startUpload')).toBe(2)
    expect(backend.times('ask')).toBe(2)
    expect(ask.now()).toMatchObject({ trouble: 'failed' })
  })

  it('sends just the same again when no answer came', async () => {
    const { ask, backend } = await recorded({ startUpload: upload, ask: no('offline') })
    await ask.send()
    await ask.send()
    const [first, second] = backend.asked.filter(({ name }) => name === 'ask').map(({ input }) => input)
    expect(first).toMatchObject({ sendId: expect.any(String) as string, question: { audioId: 'audio-1' } })
    expect(second).toEqual(first)
    backend.answers.ask = no('already_sent')
    ask.recordAgain()
    ask.write('Something else')
    await ask.send()
    expect(ask.now()).toMatchObject({ show: 'question', trouble: 'already_sent' })
  })

  it('sends nothing without a question, and one tap sends once', async () => {
    const { ask, backend } = await appaChosen({ ask: asked() })
    await ask.send()
    expect(backend.times('ask')).toBe(0)
    ask.write('What were you afraid of?')
    await Promise.all([ask.send(), ask.send()])
    expect(backend.times('ask')).toBe(1)
  })

  it('says that they have to join, once they have told their first story, and invites them', async () => {
    const link = 'https://anvaya.test/join#y'
    const { ask } = await appaChosen({ ask: asked({ expiresAt: null }), invite: yes({ done: true, linkUrl: link }) })
    ask.write('And then?')
    await ask.send()
    expect(ask.now()).toMatchObject({ reach: 'must_join', invitation: { is: 'none' } })
    await ask.invite()
    expect(ask.now()).toMatchObject({ invitation: { is: 'ready', linkUrl: link } })
  })
})
