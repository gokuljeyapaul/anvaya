import { beforeEach, describe, expect, it, vi } from 'vitest'
import { relativeIn } from '../support/circles'
import { asksHer, household, isCalled, talksToHelper } from '../support/helper'
import type { Household, Talk } from '../support/helper'
import { letterWorld } from '../support/letters'
import type { LetterWorld } from '../support/letters'
import { must } from '../support/people'

vi.setConfig({ testTimeout: 30_000 })

let world: LetterWorld
let family: Household
let talk: Talk
beforeEach(async () => {
  world = await letterWorld()
  family = await household(world)
  talk = await talksToHelper(world, family.paati.call)
  // As Sarvam-105B did when it was really asked: it knows that something is unclear, and loses the name.
  world.helper.answers = ({ said }) => {
    if (/message/i.test(said)) return { want: 'message', name: null }
    return { want: /question/i.test(said) ? 'ask' : 'unclear', name: null }
  }
})
const call = (id: string, name: string) =>
  world.db.query('insert into call_name (circle_id, caller_id, person_id, name) values ($1, $2, $3, $4)', [
    family.circle.id,
    family.paati.id,
    id,
    name,
  ])
/** She was asked who it is for. Says what happens next, and how often the model was asked about it. */
async function answersWith(words: string, first = 'Send a message') {
  expect((await talk.says(first)).wants).toBe('words')
  const before = world.helper.understood.length
  const reply = await talk.says(words)
  return { reply, asked: world.helper.understood.length - before }
}

describe('a name alone, after "Who is it for?"', () => {
  it.each(['Arjun', 'arjun', 'ARJUN.', '  Arjun  ', 'Arjun।'])(
    'is enough, and no model is asked: %j',
    async (words) => {
      const { reply, asked } = await answersWith(words)
      expect(reply.wants).toBe('recording')
      expect(asked).toBe(0)
      expect((await talk.records()).pending).toMatchObject({ kind: 'letter', to: 'Arjun' })
    },
  )

  it('keeps what she wanted to send', async () => {
    await answersWith('Arjun', 'Ask a question')
    expect((await talk.records()).pending).toMatchObject({ kind: 'question', to: 'Arjun' })
  })

  it.each([
    ['அர்ஜுன்', 'அர்ஜுன்.'],
    ['Little  Star', 'little star'],
  ])('can be what she calls them: %s', async (name, words) => {
    await call(family.arjun.id, name)
    const { reply, asked } = await answersWith(words)
    expect([reply.wants, asked]).toEqual(['recording', 0])
    expect((await talk.records()).pending?.to).toBe(name)
  })

  it('that fits two people asks which', async () => {
    const other = await relativeIn(world, family.circle, 'Ravi')
    await isCalled(world, other, 'arjun')
    await call(family.meera.id, 'ARJUN')
    const { reply, asked } = await answersWith('Arjun')
    expect([reply.wants, asked]).toEqual(['choice', 0])
    expect(reply.choices.map(({ personId }) => personId).toSorted()).toEqual(
      [family.arjun.id, family.meera.id, other.id].toSorted(),
    )
    expect(must(await talk.tell({ kind: 'choice', personId: other.id })).wants).toBe('recording')
  })
})

describe('the model is asked, as ever,', () => {
  it.each(['Arjun, my dear', 'Arjun?', 'To Arjun', 'Arj', 'Sunita', '...'])(
    'about anything else: %j',
    async (words) => {
      const { reply, asked } = await answersWith(words)
      expect([reply.wants, asked]).toEqual(['words', 1])
    },
  )

  it('about a name that nobody asked her for', async () => {
    expect((await talk.says('Arjun')).wants).toBe('words')
    expect(world.helper.understood).toHaveLength(1)
  })

  it('about a name said later, once she wants something else', async () => {
    expect((await answersWith('Never mind')).reply.wants).toBe('words')
    const before = world.helper.understood.length
    expect((await talk.says('Arjun')).wants).toBe('words')
    expect(world.helper.understood.length).toBe(before + 1)
  })
})

it('opening something for her never says that she has heard it', async () => {
  await asksHer(family)
  world.helper.answers = () => ({ want: 'play', name: null })
  const news = async () => must(await family.paati.call('seeNews', {})).items
  const before = await news()
  expect(before).toHaveLength(1)
  expect((await talk.says('Did anybody send me anything?')).open).toMatchObject({ kind: 'question' })
  expect(await news()).toEqual(before)
})
