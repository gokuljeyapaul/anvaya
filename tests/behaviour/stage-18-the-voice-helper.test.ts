import { contract } from '@anvaya/shared'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { relativeIn } from '../support/circles'
import {
  asksHer,
  household,
  isCalled,
  readyToSend,
  waitingIn,
  records,
  seeHelper,
  talksToHelper,
} from '../support/helper'
import { tellHelper, voiceLetter } from '../support/helper'
import type { Household } from '../support/helper'
import { has, letterWorld, seeLetters } from '../support/letters'
import type { LetterWorld } from '../support/letters'
import { must } from '../support/people'

vi.setConfig({ testTimeout: 30_000 })

describe('18. The voice helper', () => {
  let world: LetterWorld
  let family: Household
  beforeEach(async () => {
    world = await letterWorld()
    family = await household(world)
  })
  const talk = () => talksToHelper(world, family.paati.call)
  const lettersOf = async (who: keyof Pick<Household, 'arjun' | 'meera'>) =>
    (await has(family[who].call)).letters.length

  it("18.1 It can check for news, play something, ask a question, record a message and send it, and nothing else. It can't delete, invite, remove, share, or change a setting or a consent.", async () => {
    const question = await asksHer(family)
    const talking = await talk()
    expect((await talking.says('Any new messages?')).news).toHaveLength(1)
    expect((await talking.says('Play the one from Arjun')).open?.id).toBe(question)
    await readyToSend(world, talking, 'Ask Meera a question')
    await talking.says('Yes')
    await readyToSend(world, talking, 'Send a message to Arjun')
    await talking.says('Yes')
    expect(await lettersOf('arjun')).toBe(1)
    world.helper.answers = () => ({ want: 'remove', name: 'Arjun' })
    expect(await talking.says('Remove Arjun')).toMatchObject({ wants: 'words', pending: null })
    expect(must(await family.arjun.call('seeCircles', {})).items).toHaveLength(1)
  })

  it('18.2 It can never do or see more than the person it is helping. Its conversation belongs to that person on that one phone, and ends after 10 minutes.', async () => {
    await voiceLetter(world, family.arjun, family.meera, family.circle)
    const talking = await talk()
    expect((await talking.says('Any new messages?')).news).toEqual([])
    expect((await talking.says('Play the one from Arjun')).open).toBeNull()
    const tap = { kind: 'choice', personId: family.arjun.id } as const
    expect((await tellHelper(family.arjun.call, talking.conversationId, tap)).ok).toBe(false)
    world.clock.pass({ minutes: 11 })
    expect(await talking.trySaying('Any new messages?')).toEqual({ ok: false, error: 'not_found' })
  })

  it('18.3 Before sending, it says who it is for and plays back what she recorded, and waits for a clear yes. If two people could be meant, it asks which.', async () => {
    const other = await relativeIn(world, family.circle, 'Ravi')
    await isCalled(world, other, 'Meera')
    const talking = await talk()
    const ready = await readyToSend(world, talking)
    expect(ready.says).toContain('Arjun')
    await talking.says('Maybe')
    expect(await lettersOf('arjun')).toBe(0)
    await talking.says('Yes')
    expect(await lettersOf('arjun')).toBe(1)
    expect((await talking.says('Send a message to Meera')).choices).toHaveLength(2)
  })

  it('18.4 A message goes in her own recorded voice. The helper never speaks as her.', async () => {
    const talking = await talk()
    await talking.says('Send a message to Arjun')
    const audioId = await records(world, family.paati.call)
    must(await talking.tell({ kind: 'recording', audioId }))
    await talking.says('Yes')
    const [letter] = must(await seeLetters(family.arjun.call)).items
    expect(letter?.text).toBeNull()
    expect(letter?.media.map(({ id }) => id)).toEqual([audioId])
    expect(world.ai.calls).not.toContain('clone_voice')
    // Her message is for Arjun, so Sarvam never heard it.
    expect(world.helper.heard).toHaveLength(2)
  })

  // The button itself is tested in tests/unit/listening-to-her.test.ts.
  it('18.5 It listens only after she presses the button, shows that it is listening, and stops when she does or after a silence.', async () => {
    const { conversationId } = await talk()
    expect(world.helper.heard).toEqual([])
    // It gets one finished sound at a time. There is no open line.
    const ways = Object.entries(contract).filter(([, { path }]) => path.startsWith('/helper'))
    expect(ways.map(([name]) => name).toSorted()).toEqual(['endHelper', 'seeHelper', 'startHelper', 'tellHelper'])
    const never = { kind: 'said', audioId: conversationId, pendingId: null } as const
    expect(await tellHelper(family.paati.call, conversationId, never)).toEqual({ ok: false, error: 'not_found' })
    expect(world.helper.heard).toEqual([])
  })

  it('18.6 It says it is a computer. It plays family messages but never makes up what one says.', async () => {
    await voiceLetter(world, family.arjun, family.paati, family.circle)
    const talking = await talk()
    expect(talking.started.says).toMatch(/computer/i)
    const played = await talking.says('Play the one from Arjun')
    expect(played.open).toMatchObject({ kind: 'letter', from: 'Arjun' })
    must(
      await family.paati.call('updateProfile', {
        name: 'Kamala',
        language: 'ta-IN',
        city: null,
        timeZone: null,
        pictureId: null,
      }),
    )
    expect((await talk()).started.says).toMatch(/[\u0b80-\u0bff]/)
  })

  it("18.7 If it fails or the day's money runs out, the same buttons are still there.", async () => {
    const talking = await talk()
    const ready = await readyToSend(world, talking)
    for (const job of ['hear', 'understand', 'read_aloud']) world.ai.broken.add(job)
    expect(await talking.trySaying('Yes')).toEqual({ ok: false, error: 'helper_unavailable' })
    must(await talking.tell({ kind: 'tap', pendingId: waitingIn(ready), yes: true }))
    expect(await lettersOf('arjun')).toBe(1)
    expect(must(await seeHelper(family.paati.call)).isThere).toBe(true)
    must(await family.paati.call('seeNews', {}))
  })
})
