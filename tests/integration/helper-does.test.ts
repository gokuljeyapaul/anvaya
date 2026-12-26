import { beforeEach, describe, expect, it, vi } from 'vitest'
import { relativeIn, startAlone } from '../support/circles'
import { asksHer, household, isCalled, records, talksToHelper, tellHelper, voiceLetter } from '../support/helper'
import type { Household } from '../support/helper'
import { everything } from '../support/housekeeping'
import { has, letterWorld, seeLetter, seeLetters, writeTo } from '../support/letters'
import type { LetterWorld } from '../support/letters'
import { must } from '../support/people'

vi.setConfig({ testTimeout: 30_000 })

let world: LetterWorld
let family: Household
beforeEach(async () => {
  world = await letterWorld()
  family = await household(world)
})
const talk = () => talksToHelper(world, family.paati.call)

describe('news', () => {
  it('names each thing she has not heard, and letters that landed this week', async () => {
    await writeTo(family.meera.call, family.circle, family.paati, 'An old letter.')
    world.clock.pass({ days: 8 })
    const letter = must(await writeTo(family.meera.call, family.circle, family.paati, 'A new letter.')).id
    const question = await asksHer(family)
    const { news, says, wants } = await (await talk()).says('Any new messages?')
    expect(news).toHaveLength(2)
    expect(news).toEqual(
      expect.arrayContaining([
        { kind: 'question', id: question, from: 'Arjun' },
        { kind: 'letter', id: letter, from: 'Meera' },
      ]),
    )
    for (const name of ['Arjun', 'Meera']) expect(says).toContain(name)
    expect(wants).toBe('words')
  })

  it('says so when there is nothing, and does not count her own letters', async () => {
    await writeTo(family.paati.call, family.circle, family.arjun, 'From me.')
    expect(await (await talk()).says('Any new messages?')).toMatchObject({ news: [], open: null, wants: 'words' })
  })

  it('says nothing about a letter that is still on its way', async () => {
    const landsLater = { at: world.clock.in({ days: 1 }) }
    must(await writeTo(family.meera.call, family.circle, family.paati, 'Not yet.', landsLater))
    expect((await (await talk()).says('Any new messages?')).news).toEqual([])
  })
})

describe('playing', () => {
  it('opens the newest from the person she names, for the page to play', async () => {
    await voiceLetter(world, family.meera, family.paati, family.circle)
    world.clock.pass({ minutes: 5 })
    const newest = await voiceLetter(world, family.meera, family.paati, family.circle)
    const question = await asksHer(family)
    const talking = await talk()
    const played = await talking.says('Play the one from Meera')
    expect(played.open).toEqual({ kind: 'letter', id: newest, from: 'Meera' })
    expect((await talking.says('Play the one from Arjun')).open).toEqual({
      kind: 'question',
      id: question,
      from: 'Arjun',
    })
  })

  it('never says what is in it', async () => {
    await writeTo(family.meera.call, family.circle, family.paati, 'The jackfruit fell on the car.')
    expect(JSON.stringify(await (await talk()).says('Play the one from Meera'))).not.toContain('jackfruit')
  })
})

describe('sending', () => {
  it('sends a letter with her own recording, and nothing written', async () => {
    const talking = await talk()
    expect(await talking.says('Send a message to Arjun')).toMatchObject({ wants: 'recording', pending: null })
    const audioId = await records(world, family.paati.call)
    const ready = must(await talking.tell({ kind: 'recording', audioId }))
    expect(ready).toMatchObject({ wants: 'yes', pending: { kind: 'letter', to: 'Arjun' } })
    expect(ready.says).toContain('Arjun')
    expect(await has(family.arjun.call)).toEqual({ letters: [], coming: 0 })

    expect(await talking.says('Yes.')).toMatchObject({ pending: null, wants: 'words' })
    const [letter] = must(await seeLetters(family.arjun.call)).items
    expect(letter).toMatchObject({ from: { name: 'Kamala' }, text: null, media: [{ id: audioId }] })
    expect(await has(family.meera.call)).toEqual({ letters: [], coming: 0 })
  })

  it('asks a question in her own voice, and never makes a private link', async () => {
    const talking = await talk()
    await talking.says('Ask Meera a question')
    expect(await talking.records()).toMatchObject({ pending: { kind: 'question', to: 'Meera' } })
    await talking.says('Yes')
    await world.settle()
    const { items: news } = must(await family.meera.call('seeNews', {}))
    expect(news).toMatchObject([{ kind: 'question', from: { name: 'Kamala' } }])
    const [question] = news
    const seen = question && must(await family.meera.call('seeThread', { threadId: question.threadId }))
    expect(seen?.turns).toMatchObject([{ kind: 'question', text: null, hasAudio: true }])
    expect((await everything(world)).link).toEqual([])
  })
})

describe('who she means', () => {
  it('asks which, when two people have one name, and sends only to the one she picks', async () => {
    const cousins = must(await startAlone(family.meera.call, 'Cousins'))
    const other = await relativeIn(world, cousins, 'Ravi')
    await isCalled(world, other, 'Arjun')
    await world.db.query(`insert into circle_member (circle_id, person_id, role) values ($1, $2, 'member')`, [
      cousins.id,
      family.paati.id,
    ])
    const talking = await talk()
    const asked = await talking.says('Send a message to Arjun')
    expect(asked).toMatchObject({ wants: 'choice', pending: null })
    expect(asked.choices).toHaveLength(2)
    expect(asked.choices).toEqual(
      expect.arrayContaining([
        { personId: family.arjun.id, name: 'Arjun', circleName: 'Raman family' },
        { personId: other.id, name: 'Arjun', circleName: 'Cousins' },
      ]),
    )
    // Meera is somebody she could write to, but not somebody she was offered.
    expect(await talking.tell({ kind: 'choice', personId: family.meera.id })).toMatchObject({ ok: false })
    expect(must(await talking.tell({ kind: 'choice', personId: other.id })).wants).toBe('recording')
    await talking.records()
    await talking.says('Yes')
    expect((await has(other.call)).letters).toHaveLength(1)
    expect((await has(family.arjun.call)).letters).toEqual([])
  })

  it('does not ask about one person in two of her circles', async () => {
    const second = must(await startAlone(family.arjun.call, 'Madurai'))
    await world.db.query(`insert into circle_member (circle_id, person_id, role) values ($1, $2, 'member')`, [
      second.id,
      family.paati.id,
    ])
    expect((await (await talk()).says('Send a message to Arjun')).wants).toBe('recording')
  })

  it('knows the names in her circles, and nobody else', async () => {
    const stranger = must(await startAlone(family.meera.call, 'Work'))
    await isCalled(world, await relativeIn(world, stranger, 'Sunita'), 'Sunita')
    await (await talk()).says('Send a message to Sunita')
    expect(world.helper.heard[0]?.names.toSorted()).toEqual(['Arjun', 'Meera'])
    expect(world.helper.understood[0]?.names.toSorted()).toEqual(['Arjun', 'Meera'])
  })

  it('asks who, when nobody was named', async () => {
    const reply = await (await talk()).says('Send a message')
    expect(reply.pending).toBeNull()
    expect(reply.wants).toBe('words')
  })
})

it('ends when she says stop', async () => {
  const talking = await talk()
  expect((await talking.says('Stop')).wants).toBe('nothing')
  const again = await tellHelper(family.paati.call, talking.conversationId, {
    kind: 'choice',
    personId: family.arjun.id,
  })
  expect(again).toEqual({ ok: false, error: 'not_found' })
})

it('the letter she sent is an ordinary one that she can see', async () => {
  const talking = await talk()
  await talking.says('Send a message to Arjun')
  await talking.records()
  await talking.says('Yes')
  const [letter] = must(await seeLetters(family.paati.call)).items
  must(await seeLetter(family.paati.call, letter?.id ?? ''))
  expect(world.problems).toEqual([])
})

it.each([
  ['en-IN', "I can't do that here."],
  ['ta-IN', 'அதை என்னால் இங்கே செய்ய முடியாது.'],
])('asked for what it has no way to do, it says so in %s, and forgets what she had begun', async (language, words) => {
  await world.db.query('update person set language = $2 where id = $1', [family.paati.id, language])
  const talking = await talk()
  await talking.says('Send a message')
  world.helper.answers = () => ({ want: 'unclear', name: null, isBeyondIt: true })
  const told = await talking.says('Delete my letters')
  expect(told).toMatchObject({ wants: 'words', pending: null, open: null })
  expect(told.says).toContain(words)
  world.helper.answers = () => ({ want: 'unclear', name: 'Arjun' })
  expect(await talking.says('Arjun')).toMatchObject({ wants: 'words' })
})
