import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Circle } from '@anvaya/shared'
import { leaveCircle, newPerson, relativeIn, removeMember, startAlone } from '../support/circles'
import type { Someone } from '../support/circles'
import { appaAnswers, appaIn, appaJoins, arjunStartsACircle, ask, must, QUESTION, storyIn } from '../support/people'
import type { Asked } from '../support/people'
import {
  joins,
  seeCircleTimeline,
  sees,
  seesIn,
  seeTimeline,
  sharePost,
  unsharePost,
  writes,
} from '../support/timelines'
import { createWorld } from '../support/world'
import type { World } from '../support/world'

const HIDDEN = { ok: false, error: 'not_found' }

describe('a timeline', () => {
  let world: World
  let arjun: Someone['call']
  let family: Circle
  let cousins: Circle
  let meera: Someone

  beforeEach(async () => {
    world = await createWorld()
    ;({ arjun, circle: family } = await arjunStartsACircle(world))
    cousins = must(await startAlone(arjun, 'Cousins'))
    meera = await relativeIn(world, family, 'Meera')
  })
  afterEach(() => {
    expect(world.problems).toEqual([])
  })

  const askAppa = async (): Promise<Asked> => {
    const question = { circleId: family.id, tellerId: appaIn(family), question: QUESTION, withoutJoining: true }
    return { arjun, circle: family, ...must(await ask(arjun, question)) }
  }
  const entryOf = async ({ call }: Pick<Someone, 'call'>, words: string) =>
    must(await seeTimeline(call)).items.find(({ kind, post }) => (post?.text ?? kind) === words)

  it('is empty for someone new, and nobody opens one without signing in', async () => {
    const suresh = await newPerson(world, 'Suresh')
    expect(must(await seeTimeline(suresh.call))).toEqual({ items: [], next: null })
    await writes(arjun, 'For the family', [family])
    expect(await seeCircleTimeline(suresh.call, family)).toEqual(HIDDEN)
    for (const see of [seeTimeline, (call: Someone['call']) => seeCircleTimeline(call, family)]) {
      expect(await see(world.browser())).toEqual({ ok: false, error: 'sign_in_required' })
    }
  })

  it('says what each entry is, who it is from and where it belongs', async () => {
    const postId = await writes(meera.call, 'Rain at last', [family])
    const asked = await askAppa()
    await appaAnswers(world, asked.linkUrl)
    const story = await storyIn(asked)
    const [question, post, ...others] = must(await seeTimeline(arjun)).items
    const home = [{ id: family.id, name: family.name }]

    expect(post).toMatchObject({
      kind: 'post',
      from: { personId: meera.id, name: 'Meera' },
      circles: home,
      private: false,
      happened: null,
      post: { id: postId, text: 'Rain at last' },
      turn: null,
    })
    // With its story inside.
    const from = { personId: appaIn(asked.circle), name: 'Raman' }
    expect(question).toMatchObject({
      kind: 'question',
      from: { name: 'Arjun' },
      circles: home,
      happened: null,
      post: null,
      turn: { threadId: asked.thread.id, turnId: asked.thread.turns[0]?.id },
      gathering: { latest: { kind: 'story', turnId: story.id, from } },
    })
    expect(others).toEqual([])
  })

  it('shows a post once, and names only the circles the person looking is in', async () => {
    const kavya = await relativeIn(world, cousins, 'Kavya')
    await joins(world, family, kavya)
    await writes(arjun, 'For everyone', [family, cousins])
    await writes(arjun, 'Only for me')

    const named = async (person: Pick<Someone, 'call'>) =>
      (await entryOf(person, 'For everyone'))?.circles.map(({ name }) => name).toSorted()
    expect(await named({ call: arjun })).toEqual(['Cousins', 'Raman family'])
    expect(await named(kavya)).toEqual(['Cousins', 'Raman family'])
    expect(await named(meera)).toEqual(['Raman family'])
    expect(JSON.stringify(must(await seeTimeline(meera.call)))).not.toContain(cousins.id)
    expect(JSON.stringify(must(await seeCircleTimeline(meera.call, family)))).not.toContain(cousins.id)
    expect(await sees(kavya.call)).toEqual(['For everyone'])
    expect(await entryOf({ call: arjun }, 'Only for me')).toMatchObject({ private: true, circles: [] })
    expect(await entryOf({ call: arjun }, 'For everyone')).toMatchObject({ private: false })
  })

  it('names no circle that they have left, though the others stay', async () => {
    await joins(world, cousins, meera)
    await writes(meera.call, 'For everyone', [family, cousins])
    must(await leaveCircle(meera.call, cousins))
    const circles = [{ id: family.id, name: family.name }]
    expect(await entryOf(meera, 'For everyone')).toMatchObject({ circles, private: false })
    expect((await entryOf({ call: arjun }, 'For everyone'))?.circles).toHaveLength(2)
  })

  it('dates a post by when it first reached the person looking', async () => {
    const kavya = await relativeIn(world, cousins, 'Kavya')
    const both = await relativeIn(world, family, 'Diya')
    await joins(world, cousins, both)
    const postId = await writes(arjun, 'Kept for a while')
    await writes(arjun, 'First', [family, cousins])
    must(await sharePost(arjun, postId, family))
    await writes(arjun, 'Second', [family, cousins])
    must(await sharePost(arjun, postId, cousins))
    await writes(arjun, 'Third', [family, cousins])
    // Sharing it again is not news.
    must(await sharePost(arjun, postId, family))
    must(await sharePost(arjun, postId, cousins))

    expect(await sees(arjun)).toEqual(['Third', 'Second', 'First', 'Kept for a while'])
    expect(await sees(meera.call)).toEqual(['Third', 'Second', 'Kept for a while', 'First'])
    expect(await sees(kavya.call)).toEqual(['Third', 'Kept for a while', 'Second', 'First'])
    expect(await sees(both.call)).toEqual(['Third', 'Second', 'Kept for a while', 'First'])
  })

  it('dates a post in one circle by when it reached that circle', async () => {
    const both = await relativeIn(world, family, 'Diya')
    await joins(world, cousins, both)
    const postId = await writes(arjun, 'Kept for a while', [family])
    await writes(arjun, 'In between', [family, cousins])
    must(await sharePost(arjun, postId, cousins))
    for (const call of [arjun, both.call]) {
      expect(await seesIn(call, family)).toEqual(['In between', 'Kept for a while'])
      expect(await seesIn(call, cousins)).toEqual(['Kept for a while', 'In between'])
      expect(await sees(call)).toEqual(['In between', 'Kept for a while'])
    }

    // Only the circles they are in now count.
    must(await removeMember(arjun, family, both.id))
    expect(await sees(both.call)).toEqual(['Kept for a while', 'In between'])
  })

  it('counts a post that was taken back and shared again as new', async () => {
    const postId = await writes(arjun, 'On second thought', [family])
    await writes(arjun, 'In between', [family])
    must(await unsharePost(arjun, postId, family))
    must(await sharePost(arjun, postId, family))
    expect(await sees(meera.call)).toEqual(['On second thought', 'In between'])
  })

  it('dates a story by when it was told for the two talking, and by when it was confirmed for the rest', async () => {
    const asked = await askAppa()
    await appaAnswers(world, asked.linkUrl)
    await writes(arjun, 'Later that day', [family])
    const turnId = (await storyIn(asked)).id
    must(await arjun('confirmSpeaker', { turnId }))
    await writes(arjun, 'The next day', [family])
    must(await arjun('confirmSpeaker', { turnId }))

    const appa = await appaJoins(world, asked)
    const talking = ['The next day', 'Later that day', 'question']
    expect(await sees(arjun)).toEqual(talking)
    expect(await sees(appa)).toEqual(talking)
    // For her the question is as new as the story it belongs to.
    expect(await sees(meera.call)).toEqual(['The next day', 'question', 'Later that day'])
  })

  it('shows a question and the story that brought it as one, the last one confirmed first', async () => {
    const kamala = await relativeIn(world, family, 'Kamala')
    const threads: string[] = []
    for (let i = 0; i < 6; i += 1) {
      const question = { circleId: family.id, tellerId: kamala.id, question: QUESTION, withoutJoining: false }
      const threadId = must(await ask(arjun, question)).thread.id
      const said = { kind: 'text', text: 'You hid the key.' } as const
      must(await arjun('confirmSpeaker', { turnId: must(await kamala.call('reply', { threadId, said })).id }))
      threads.unshift(threadId)
    }
    const { items } = must(await seeTimeline(meera.call))
    expect(items.map(({ kind, turn }) => [kind, turn?.threadId])).toEqual(threads.map((id) => ['question', id]))
  })

  it('gives someone who joins later what the circle already had, with the dates it had', async () => {
    await writes(arjun, 'Before', [family])
    const asked = await askAppa()
    await appaAnswers(world, asked.linkUrl)
    must(await arjun('confirmSpeaker', { turnId: (await storyIn(asked)).id }))
    const diya = await relativeIn(world, family, 'Diya')
    const [forDiya, forMeera] = [must(await seeTimeline(diya.call)), must(await seeTimeline(meera.call))]
    // All the same, but that a post from before she came isn't new to her.
    const isNew = ({ items }: typeof forDiya) => items.find(({ kind }) => kind === 'post')?.isNew
    expect([isNew(forDiya), isNew(forMeera)]).toEqual([false, true])
    const without = ({ items, ...rest }: typeof forDiya) => ({
      ...rest,
      items: items.map((one) => ({ ...one, isNew: null })),
    })
    expect(without(forDiya)).toEqual(without(forMeera))
    expect(await sees(diya.call)).toHaveLength(2)
  })

  it('loses a story that is deleted', async () => {
    const asked = await askAppa()
    await appaAnswers(world, asked.linkUrl)
    const turnId = (await storyIn(asked)).id
    must(await arjun('confirmSpeaker', { turnId }))
    const appa = await appaJoins(world, asked)
    must(await appa('deleteTurn', { turnId }))
    for (const call of [arjun, appa]) {
      expect(must(await seeTimeline(call)).items).toMatchObject([{ kind: 'question', gathering: { waiting: true } }])
    }
    // Its question was only for the two of them again.
    expect(await sees(meera.call)).toEqual([])
  })

  it('goes by the day too, when more is known of one month', async () => {
    const written = { Second: { day: 2 }, Twentieth: { day: 20 }, Ninth: { day: 9 }, 'Some day': {} }
    for (const [text, day] of Object.entries(written)) {
      await writes(arjun, text, [family], { happened: { year: 1974, month: 6, ...day } })
    }
    expect(await sees(meera.call, { order: 'happened' })).toEqual(['Twentieth', 'Ninth', 'Second', 'Some day'])
  })

  it('can go by when things happened instead, and leaves out what nobody can date', async () => {
    const dates = { Wedding: { year: 1974, month: 6 }, Moon: { year: 1969, month: 7, day: 20 }, School: { year: 1981 } }
    for (const [text, happened] of Object.entries(dates)) await writes(arjun, text, [family], { happened })
    await writes(arjun, 'Harvest', [cousins], { happened: { year: 1974, month: 1, day: 15 } })
    await writes(arjun, 'Who knows when', [family])
    await askAppa()

    const order = 'happened'
    expect(await sees(arjun, { order })).toEqual(['School', 'Wedding', 'Harvest', 'Moon'])
    expect(await sees(meera.call, { order })).toEqual(['School', 'Wedding', 'Moon'])
    expect(await seesIn(arjun, family, { order })).toEqual(['School', 'Wedding', 'Moon'])
    expect(await sees(arjun, { order: 'arrived' })).toEqual(await sees(arjun))
  })
})
