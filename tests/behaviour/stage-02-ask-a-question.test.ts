import { contract } from '@anvaya/shared'
import type { Endpoint } from '@anvaya/shared'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { appaIn, arjunAsksAppa, must, QUESTION, ask } from '../support/people'
import { cardFor, IN_TAMIL, talkers, turnFor } from '../support/own-language'
import { linkTokenIn } from '../support/browser'
import { createWorld } from '../support/world'
import type { World } from '../support/world'

describe('2. Ask a question', () => {
  let world: World

  beforeEach(async () => {
    world = await createWorld()
  })
  afterEach(() => {
    expect(world.problems).toEqual([])
  })

  it("2.1 Appa's private link opens only this question.", async () => {
    const { arjun, circle, thread, linkUrl } = await arjunAsksAppa(world)
    const other = { kind: 'text', text: 'A different question' } as const
    must(await ask(arjun, { circleId: circle.id, tellerId: appaIn(circle), question: other, withoutJoining: true }))

    expect(must(await world.browser(linkUrl)('seeQuestion', {}))).toEqual({
      threadId: thread.id,
      askedBy: 'Arjun',
      tellerName: 'Appa',
      language: 'ta-IN',
      question: QUESTION.text,
      readAloudUrl: null,
      originalUrl: null,
    })

    const ids: Record<string, string> = { circleId: circle.id, threadId: thread.id, turnId: thread.turns[0]?.id ?? '' }
    const closed = Object.values<Endpoint>(contract).filter((e) => ['member', 'signed_in'].includes(e.access.who))
    for (const { method, path } of closed) {
      const address = path.replaceAll(/:(\w+)/g, (_match, param: string) => ids[param] ?? 'x')
      const response = await world.send(method, address, { 'x-anvaya-link': linkTokenIn(linkUrl) })
      expect(response.status, `${method} ${path}`).toBe(401)
    }
  })

  it("2.2 A cancelled or expired link can't be used to record.", async () => {
    const recording = { contentType: 'audio/webm' } as const
    const unusable = { ok: false, error: 'link_unusable' }

    const cancelled = await arjunAsksAppa(world)
    const appa = world.browser(cancelled.linkUrl)
    expect(must(await appa('startAnswerUpload', recording)).uploadUrl).toContain('https://')
    must(await cancelled.arjun('cancelLink', { threadId: cancelled.thread.id }))
    expect(await appa('startAnswerUpload', recording)).toEqual(unusable)
    expect(await appa('seeQuestion', {})).toEqual(unusable)

    const { circleId } = cancelled.thread
    const again = { circleId, tellerId: appaIn(cancelled.circle), question: QUESTION }
    const expired = world.browser(must(await ask(cancelled.arjun, { ...again, withoutJoining: true })).linkUrl)
    must(await expired('seeQuestion', {}))
    await world.db.exec(`update link set expires_at = now() - interval '1 second'`)
    expect(await expired('startAnswerUpload', recording)).toEqual(unusable)
  })

  it('2.3 Someone with an account sees and hears what was said to them in their own language too, and nobody else can tell.', async () => {
    const { arjun, appa, meera, circle, asks } = await talkers(world)
    const { id } = await asks()
    await world.settle()
    const question = await turnFor(appa, id)
    expect(question).toMatchObject({ text: QUESTION.text, readAloud: { text: IN_TAMIL } })
    expect(await world.files.open(question.readAloud?.url ?? '')).not.toBeNull()
    expect((await cardFor(appa, circle, id))?.readAloud?.text).toBe(IN_TAMIL)
    expect(await turnFor(arjun, id)).toMatchObject({ readAloud: null, understanding: null })
    expect(await cardFor(meera.call, circle, id)).toBeUndefined()
  })
})
