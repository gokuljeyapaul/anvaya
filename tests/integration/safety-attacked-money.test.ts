import { expect, it } from 'vitest'
import { createCloudflareCopies } from '../../api/src/integrations/cloudflare'
import { AiFailed, STILL_LISTENING } from '../../api/src/integrations/ports'
import { leaveCircle, newPerson, PASSWORD, startAlone } from '../support/circles'
import { closeAccount } from '../support/closing'
import { daysPass } from '../support/housekeeping'
import { mp4 } from '../support/made/mp4'
import { sends } from '../support/media'
import { appaTellsAStory, must, storyIn } from '../support/people'
import { safeFamily } from '../support/safety'
import type { SafeFamily } from '../support/safety'
import { changePost, createPost, deletePost, seePost, writes } from '../support/timelines'
import { createWorld } from '../support/world'
import type { World } from '../support/world'

const SHARE = 500
/** Today's, and nothing spent yet. */
const freshDay = async (world: World) => {
  await world.settle()
  await world.db.exec('delete from safety_spending')
}

/** Six films of 9 minutes, small enough to be taken for a minute each. Says how many were listened to. */
async function manyFilms({ world, arjun, circle }: SafeFamily): Promise<number> {
  const films: string[] = []
  for (const brand of ['isom', 'mp42', 'avc1', 'iso2', 'iso4', 'iso5']) {
    films.push(await sends(world, arjun.call, mp4({ brand }), { kind: 'video', contentType: 'video/mp4' }))
  }
  await freshDay(world)
  let isWritten = false
  const listened = new Set<string>()
  world.safety.listen = async ({ path }, { started }) => {
    listened.add(path)
    await started(path)
    if (isWritten) return { text: 'rain', seconds: 540 }
    throw new AiFailed(STILL_LISTENING, { charged: true, next: 'retry' })
  }
  for (const id of films) {
    must(await createPost(arjun.call, { text: null, mediaIds: [id], circleIds: [circle.id] }))
  }
  await world.settle()
  isWritten = true
  await world.db.query(`update safety_check set next_try_at = now() where status in ('checking', 'waiting')`)
  await world.tick()
  return listened.size
}

it('many films at once cost one person no more than their share', async () => {
  // Each of them costs 450 to listen to.
  expect((await manyFilms(await safeFamily())) * 450).toBeLessThanOrEqual(SHARE)
})

it('and leave enough for a word from somebody else that day', async () => {
  const family = await safeFamily()
  const { world, meera, appa, circle } = family
  await manyFilms(family)
  const id = await writes(meera.call, 'Good night', [circle])
  await world.settle()
  must(await seePost(appa.call, id))
})

it('sharing, deleting and changing again and again costs one person no more than their share', async () => {
  const family = await safeFamily({ safetyPersonDailyPaise: 100, safetyDailyLimitPaise: 1000 })
  const { world, arjun, circle } = family
  await freshDay(world)
  world.safety.broken.add('look')
  const ids: string[] = []
  for (let i = 0; i < 60; i++) ids.push(await writes(arjun.call, `Number ${String(i)}`, [circle]))
  await world.settle()
  for (const id of ids.slice(0, 30)) must(await deletePost(arjun.call, id))
  for (const id of ids.slice(30)) must(await changePost(arjun.call, id, { text: `Again ${id}` }))
  world.safety.broken.clear()
  world.safety.asked = []
  world.safety.prices.lookAtWords = 2
  for (let i = 0; i < 3; i++) {
    await world.db.exec(
      `update safety_check set next_try_at = now(); update safety_left set next_try_at = now(); delete from safety_look`,
    )
    await world.tick()
  }
  expect(world.safety.asked.length * 2).toBeLessThanOrEqual(100)
}, 60_000)

it('a film isn’t taken for fine because one still in the middle could not be made', async () => {
  const film = {
    input: () => ({
      transform: () => ({
        output: ({ time }: { time: string }) => ({
          response: () => {
            const at = Number.parseInt(time)
            if (at === 20) return Promise.reject(new Error('Try again'))
            return Promise.resolve(at < 65 ? new Response(`still ${String(at)}`) : new Response(null, { status: 400 }))
          },
        }),
      }),
    }),
  }
  const files = { read: () => Promise.resolve(new Blob(['film']).stream()), size: () => Promise.resolve(4) }
  const stills = await createCloudflareCopies(files, { media: film })
    .stills('film', 540)
    .catch(() => null)
  // Later is fine, and so is closed. Only fine without the rest isn't.
  if (stills) expect(stills.length).toBeGreaterThanOrEqual(6)
})

it('a story reaches whoever asked, though the speech service never says that it is ready', async () => {
  const world = await createWorld()
  world.ai.nextCallback = () => null
  world.ai.speech.fetchTranscript = () => Promise.reject(new Error('Not ready'))
  const asked = await appaTellsAStory(world)
  for (let day = 0; day < 3; day++) {
    await world.settle()
    await daysPass(world, 1)
    await world.tick()
  }
  await storyIn(asked)
})

it('without the service or any money, people still come, write for themselves, leave and close', async () => {
  const family = await safeFamily({ safetyDailyLimitPaise: 0 })
  const { world, arjun, meera, appa, circle } = family
  world.safety.broken.add('look').add('listen')
  const id = await writes(arjun.call, 'Only mine')
  must(await seePost(arjun.call, id))
  must(await deletePost(arjun.call, await writes(arjun.call, 'For all', [circle])))
  const radha = await newPerson(world, 'Radha')
  must(await startAlone(radha.call, 'The Radhas'))
  must(await leaveCircle(meera.call, circle))
  must(await closeAccount(appa.call, { password: PASSWORD }))
})
