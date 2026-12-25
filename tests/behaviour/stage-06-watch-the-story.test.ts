import { beforeEach, describe, expect, it } from 'vitest'
import { TOOTH_SHOW } from '../../api/src/integrations/fake'
import { appaJoins, appaTellsAStory, cousinIn, must, storyIn } from '../support/people'
import type { Asked } from '../support/people'
import { createWorld } from '../support/world'
import type { World } from '../support/world'
import { WEBM } from '../support/made/voices'

const NOTHING = { status: 'not_offered', scenes: [] }
const [tooth, laugh] = TOOTH_SHOW.scenes as Record<string, unknown>[]

describe('6. Watch the story', () => {
  let world: World
  let asked: Asked

  beforeEach(async () => {
    world = await createWorld()
    asked = await appaTellsAStory(world)
  })

  const showFor = async (scenes: unknown[], judged = { kind: 'memory', mood: 'gentle' }) => {
    world.judge.says = judged
    world.ai.direction = { ...TOOTH_SHOW, scenes }
    await world.settle()
    const { id: turnId } = await storyIn(asked)
    return must(await asked.arjun('seeShow', { turnId }))
  }

  it('6.1 Every scene points to words Appa really said, or it is dropped.', async () => {
    const madeUp = { ...laugh, quote: 'பாட்டி அழுதா.' }
    const elsewhere = { ...laugh, fromWord: 0, toWord: 1 }
    const pastTheEnd = { ...laugh, toWord: 60 }

    const show = await showFor([tooth, madeUp, elsewhere, pastTheEnd])

    expect(show).toEqual({ status: 'preview', scenes: [{ ...tooth, kept: true }] })
    expect(world.problems).toEqual([])
  })

  it('6.2 Only puppets from our own set appear. If one is missing, his word appears instead.', async () => {
    const show = await showFor([
      { ...tooth, place: 'space_station', people: ['child', 'astronaut'], objects: ['molar'], missingWord: 'பல்' },
      { ...laugh, missingWord: 'spaceship' },
    ])

    expect(show.scenes).toEqual([
      { ...tooth, place: null, people: ['child'], objects: [], missingWord: 'பல்', kept: true },
      // He never said "spaceship", so it isn't shown.
      { ...laugh, missingWord: null, kept: true },
    ])
  })

  it.each([
    ['sad', { kind: 'memory', mood: 'sad' }],
    ['unsure', { kind: 'memory', mood: 'unsure' }],
    ['a recipe', { kind: 'recipe', mood: 'gentle' }],
    ['something else', { kind: 'other', mood: 'gentle' }],
    ['judged in words we do not know', { kind: 'memory', mood: 'mostly gentle' }],
  ])('6.3 A show is offered only when a story is judged gentle: not when it is %s.', async (_name, judged) => {
    expect(await showFor(TOOTH_SHOW.scenes, judged)).toEqual(NOTHING)
  })

  it('6.3 A show is offered only when a story is judged gentle. Sad, unsure, recipe and quick replies are not.', async () => {
    expect((await showFor(TOOTH_SHOW.scenes)).status).toBe('preview')

    const appa = await appaJoins(world, asked)
    const directed = world.ai.calls.filter((call) => call === 'direct').length
    const { audioId, uploadUrl } = must(await appa('startUpload', WEBM))
    world.upload(uploadUrl)
    const reply = must(await appa('reply', { threadId: asked.thread.id, said: { kind: 'audio', audioId } }))
    await world.settle()

    expect(must(await appa('seeShow', { turnId: reply.id }))).toEqual(NOTHING)
    expect(world.ai.calls.filter((call) => call === 'direct')).toHaveLength(directed)
  })

  it('6.4 Nobody else sees the show until Arjun has previewed it, and he can remove any scene.', async () => {
    await world.settle()
    const { id: turnId } = await storyIn(asked)
    must(await asked.arjun('confirmSpeaker', { turnId }))
    const cousin = await cousinIn(world, asked.circle)
    const appa = await appaJoins(world, asked)

    expect(must(await cousin('seeShow', { turnId }))).toEqual(NOTHING)
    expect(must(await appa('seeShow', { turnId }))).toEqual(NOTHING)
    expect(must(await asked.arjun('seeShow', { turnId })).scenes).toHaveLength(2)

    const approved = must(await asked.arjun('directShow', { turnId, status: 'approved', keepScenes: [1] }))

    expect(approved).toEqual({
      status: 'approved',
      scenes: [
        { ...tooth, kept: false },
        { ...laugh, kept: true },
      ],
    })
    const seen = { status: 'approved', scenes: [{ ...laugh, kept: true }] }
    expect(must(await cousin('seeShow', { turnId }))).toEqual(seen)
    expect(must(await appa('seeShow', { turnId }))).toEqual(seen)
  })

  it('6.5 If the theatre fails, the original story still plays.', async () => {
    world.ai.broken.add('direct')
    await world.settle()
    for (let i = 0; i < 4; i += 1) await world.tick()

    const story = await storyIn(asked)
    must(await asked.arjun('play', { turnId: story.id }))
    // The captions and words are ready too: a failed theatre is not a failed story.
    expect(story.understanding).toMatchObject({ status: 'ready', nextQuestion: 'What did Paati say?' })
    expect(must(await asked.arjun('seeShow', { turnId: story.id }))).toEqual(NOTHING)
    expect(world.problems.map(String).join()).not.toContain('பல்')
  })
})
