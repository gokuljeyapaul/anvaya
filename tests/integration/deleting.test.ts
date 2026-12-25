import { beforeEach, describe, expect, it } from 'vitest'
import { appaJoins, appaTellsAStory, must, storyIn, appaIn } from '../support/people'
import type { Asked } from '../support/people'
import { createWorld } from '../support/world'
import type { World } from '../support/world'

describe('deleting', () => {
  let world: World
  let asked: Asked

  beforeEach(async () => {
    world = await createWorld()
    asked = await appaTellsAStory(world)
  })

  const filesOfAppa = () => [...world.files.stored].filter((path) => path.startsWith(appaIn(asked.circle)))

  it('keeps trying until the recording is really gone', async () => {
    const { id: turnId } = await storyIn(asked)
    const appa = await appaJoins(world, asked)
    world.files.stuck = true
    must(await appa('deleteTurn', { turnId }))
    await world.settle()
    expect(filesOfAppa()).toHaveLength(1)
    expect(await asked.arjun('play', { turnId })).toEqual({ ok: false, error: 'not_found' })
    // The report names no file.
    expect(world.problems).toHaveLength(1)
    expect(String(world.problems[0])).not.toContain(appaIn(asked.circle))

    world.files.stuck = false
    await world.tick()

    expect(filesOfAppa()).toEqual([])
    expect((await world.db.query('select * from file_to_delete')).rows).toEqual([])
  })

  it('deletes the sound made from a reply', async () => {
    const appa = await appaJoins(world, asked)
    const said = { kind: 'text', text: 'And then she laughed.' } as const
    const reply = must(await appa('reply', { threadId: asked.thread.id, said }))
    await world.settle()
    expect(filesOfAppa().filter((path) => path.includes('read-aloud'))).toHaveLength(1)

    must(await appa('deleteTurn', { turnId: reply.id }))
    await world.settle()

    expect(filesOfAppa().filter((path) => path.includes('read-aloud'))).toEqual([])
  })

  it('leaves nothing behind when a reply is deleted while its sound is being made', async () => {
    const appa = await appaJoins(world, asked)
    const said = { kind: 'text', text: 'And then she laughed.' } as const
    const write = world.files.write.bind(world.files)
    world.files.write = async (file) => {
      await write(file)
      // The delete lands after the sound is stored, but before the step can note it down.
      const [reply] = (await world.db.query<{ id: string }>(`select id from turn where kind = 'reply'`)).rows
      must(await appa('deleteTurn', { turnId: reply?.id ?? '' }))
    }
    must(await appa('reply', { threadId: asked.thread.id, said }))
    await world.settle()
    await world.tick()

    expect(filesOfAppa().filter((path) => path.includes('read-aloud'))).toEqual([])
  })

  it("can't delete a question, only stories and replies", async () => {
    const question = asked.thread.turns[0]?.id ?? ''
    expect(await asked.arjun('deleteTurn', { turnId: question })).toEqual({ ok: false, error: 'not_found' })
  })
})
