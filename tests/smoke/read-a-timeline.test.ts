import { expect, it } from 'vitest'
import { newPerson, startAlone } from '../support/circles'
import { startsLocally, watchTerminal } from '../support/local'
import { must } from '../support/people'
import { everyPage, seeCircleTimeline, sees, seeTimeline, wordsOf, writes } from '../support/timelines'

const start = startsLocally()

it('a family can write to each other and read back page by page, even after a restart', async () => {
  watchTerminal()
  const local = await start()
  const { call } = await newPerson(local, 'Arjun')
  const circle = must(await startAlone(call, 'Raman family'))
  for (const day of ['Monday', 'Tuesday', 'Wednesday']) await writes(call, day, [circle])
  await writes(call, 'Only for me')

  const { next } = must(await seeTimeline(call, { limit: 2 }))
  await local.restart()
  expect(await sees(call, { before: next ?? '' })).toEqual(['Tuesday', 'Monday'])
  const pages = await everyPage((paging) => seeCircleTimeline(call, circle, paging), { limit: 1 })
  expect(pages.flatMap(wordsOf)).toEqual(['Wednesday', 'Tuesday', 'Monday'])
}, 30_000)
