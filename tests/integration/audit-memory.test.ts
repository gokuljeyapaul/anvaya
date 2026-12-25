import { expect, it } from 'vitest'
import { newPerson } from '../support/circles'
import { allowAi, draftWorld, startDraft } from '../support/letter-drafts'
import { join, number } from '../support/made/bytes'
import { sends } from '../support/media'
import { appaTellsAStory, must } from '../support/people'
import { createWorld } from '../support/world'

/** Security audit. This passes while the hole is open: it describes what happens today. */

const MB = 1024 * 1024
const chunk = (type: string, content: Uint8Array) => join(number(content.length, 4), type, content, [0, 0, 0, 0])
const bigPage = (seed: number) =>
  join(
    [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
    chunk('IHDR', join(number(100, 4), number(100, 4), [8, 2, 0, 0, 0])),
    chunk('IDAT', new Uint8Array(9.9 * MB).fill(seed)),
    chunk('IEND', new Uint8Array()),
  )

it('TODAY: ten pages are all held in memory at once, before anybody asks whether there is money', async () => {
  const world = await draftWorld({ dailyLimitPaise: 1 })
  const { call } = await newPerson(world, 'Diya')
  await allowAi(call)
  const pages: string[] = []
  for (let i = 0; i < 10; i += 1)
    pages.push(await sends(world, call, bigPage(i), { kind: 'page', contentType: 'image/png' }))

  let read = 0
  const real = world.files.read.bind(world.files)
  world.files.read = async (path, part) => {
    const size = (await world.files.size(path)) ?? 0
    if (!part) read += size
    return real(path, part)
  }
  must(await startDraft(call, pages))
  await world.settle()
  // A Worker has 128 MB for everything, and the same again is needed to send them.
  expect(read).toBeGreaterThan(98 * MB)
  expect(world.helpers.steps).toEqual([])
})

it('TODAY: while there is no money, every waiting recording is opened again each minute, and never closed', async () => {
  const world = await createWorld({ dailyLimitPaise: 1 })
  await appaTellsAStory(world)
  await world.settle()
  let [opened, closed] = [0, 0]
  world.files.read = () => {
    opened += 1
    return Promise.resolve(
      new ReadableStream({
        cancel: () => {
          closed += 1
        },
      }),
    )
  }
  for (let minute = 0; minute < 5; minute += 1) await world.tick()
  expect([opened, closed]).toEqual([5, 0])
})
