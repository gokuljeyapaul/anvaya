import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { appaTellsAStory, cousinIn, must, storyIn, appaIn } from '../support/people'
import type { Asked } from '../support/people'
import { createWorld } from '../support/world'
import type { World } from '../support/world'
import { ourWords } from '../support/words'

const HIDDEN = { ok: false, error: 'not_found' }
const INVALID = { ok: false, error: 'invalid_request' }

describe('listening and keeping', () => {
  let world: World
  let asked: Asked

  beforeEach(async () => {
    world = await createWorld()
    asked = await appaTellsAStory(world)
    await world.settle()
  })
  afterEach(() => {
    expect(world.problems).toEqual([])
  })

  it('shows the circle a confirmed story, and nothing unconfirmed beside it', async () => {
    const first = await storyIn(asked)
    must(await asked.arjun('confirmSpeaker', { turnId: first.id }))
    const { rows } = await world.db.query<{ id: string }>(
      `insert into turn (thread_id, author_id, kind, audio_path) values ($1, $2, 'story', 'x/y') returning id`,
      [asked.thread.id, appaIn(asked.circle)],
    )
    const second = rows[0]?.id ?? ''
    await world.db.query(`insert into safety_check (turn_id, content, status) values ($1, '', 'fine')`, [second])
    const cousin = await cousinIn(world, asked.circle)

    const seen = must(await cousin('seeThread', { threadId: asked.thread.id }))
    expect(seen.turns.map((turn) => turn.id)).not.toContain(second)
    expect(await cousin('play', { turnId: second })).toEqual(HIDDEN)
    expect(must(await asked.arjun('seeThread', { threadId: asked.thread.id })).turns).toHaveLength(3)
  })

  it('stops someone hearing as soon as they are removed from the circle', async () => {
    const story = await storyIn(asked)
    must(await asked.arjun('confirmSpeaker', { turnId: story.id }))
    const cousin = await cousinIn(world, asked.circle)
    must(await cousin('play', { turnId: story.id }))

    await world.db.query('update circle_member set removed_at = now() where person_id = $1', [
      must(await cousin('signIn', { email: 'meera@example.com', password: 'murukku-1996' })).id,
    ])

    expect(await cousin('play', { turnId: story.id })).toEqual(HIDDEN)
    expect(await cousin('keepWord', { turnId: story.id, word: 1 })).toEqual(HIDDEN)
  })

  it('confirms only a story, and confirming twice changes nothing', async () => {
    const story = await storyIn(asked)
    const question = asked.thread.turns[0]?.id ?? ''

    expect(await asked.arjun('confirmSpeaker', { turnId: question })).toEqual(INVALID)
    const once = must(await asked.arjun('confirmSpeaker', { turnId: story.id }))
    expect(must(await asked.arjun('confirmSpeaker', { turnId: story.id }))).toEqual(once)
  })

  it('keeps a word once, however often it is tapped', async () => {
    const story = await storyIn(asked)
    const once = must(await asked.arjun('keepWord', { turnId: story.id, word: 0 }))

    expect(once.meaning).toBeNull()
    expect(must(await asked.arjun('keepWord', { turnId: story.id, word: 0 }))).toEqual(once)
    expect(must(await ourWords(asked.arjun, asked.circle)).items).toHaveLength(1)
  })

  it('refuses a word that was never said', async () => {
    const story = await storyIn(asked)
    expect(await asked.arjun('keepWord', { turnId: story.id, word: 999 })).toEqual(INVALID)
    expect(await asked.arjun('keepWord', { turnId: asked.thread.turns[0]?.id ?? '', word: 0 })).toEqual(INVALID)
  })

  it("keeps an unconfirmed story's words out of everyone else's list", async () => {
    const story = await storyIn(asked)
    must(await asked.arjun('keepWord', { turnId: story.id, word: 1 }))
    const cousin = await cousinIn(world, asked.circle)
    const seen = async () => must(await ourWords(cousin, asked.circle)).items

    expect(await seen()).toEqual([])
    must(await asked.arjun('confirmSpeaker', { turnId: story.id }))
    expect(await seen()).toHaveLength(1)
  })
})
