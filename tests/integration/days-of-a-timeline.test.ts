import type { Circle } from '@anvaya/shared'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { newPerson, relativeIn, startAlone, updateProfile } from '../support/circles'
import type { Someone } from '../support/circles'
import { asks } from '../support/conversations'
import { must } from '../support/people'
import { everyPage, sees, seesIn, seeCircleTimeline, seeTimeline, wordsOf, writes } from '../support/timelines'
import type { Happened, Paging } from '../support/timelines'
import { createWorld } from '../support/world'
import type { World } from '../support/world'

/** SPEC 13.11. */
const REFUSED = { ok: false, error: 'invalid_request' }
let world: World
let arjun: Someone
let meera: Someone
let circle: Circle
beforeEach(async () => {
  world = await createWorld()
  arjun = await newPerson(world, 'Arjun')
  circle = must(await startAlone(arjun.call, 'Raman family'))
  meera = await relativeIn(world, circle, 'Meera')
})
afterEach(() => {
  expect(world.problems).toEqual([])
})

const on = (from: string, to = from): Paging => ({ from, to })
const happenedOn = (from: string, to = from) => ({ ...on(from, to), order: 'happened' })
const happens = (text: string, happened: Happened) => writes(arjun.call, text, [circle], { happened })
/** As if it had been written, and shared, at this moment. */
async function arrives(text: string, at: string): Promise<void> {
  const id = await writes(arjun.call, text, [circle])
  await world.db.query('update post set created_at = $2 where id = $1', [id, at])
  await world.db.query('update post_circle set shared_at = $2 where post_id = $1', [id, at])
}
const livesIn = async ({ call }: Someone, timeZone: string) =>
  must(await updateProfile(call, { name: 'Somebody', language: 'en-IN', city: null, timeZone }))

it('a rough date is there on its first and its last day, and on no day beside them', async () => {
  await happens('1971', { year: 1971 })
  await happens('February 1972', { year: 1972, month: 2 })
  await happens('December 1973', { year: 1973, month: 12 })
  const days: [string, string[]][] = [
    ['1970-12-31', []],
    ['1971-01-01', ['1971']],
    ['1971-12-31', ['1971']],
    ['1972-01-31', []],
    ['1972-02-01', ['February 1972']],
    ['1972-02-29', ['February 1972']],
    ['1972-03-01', []],
    ['1973-12-31', ['December 1973']],
    ['1974-01-01', []],
  ]
  for (const [day, there] of days) expect(await sees(meera.call, happenedOn(day)), day).toEqual(there)
  expect(await sees(meera.call, { from: '1972-02-10', order: 'happened' })).toEqual(['December 1973', 'February 1972'])
  expect(await sees(meera.call, { to: '1972-02-10', order: 'happened' })).toEqual(['February 1972', '1971'])
})

it('a day begins and ends where the person looking lives, also when the clocks change', async () => {
  await arrives('Late at night', '2026-03-28T22:59:59.999999Z')
  await arrives('Just after midnight', '2026-03-28T23:00:00Z')
  await arrives('Just before midnight', '2026-03-29T21:59:59.999999Z')
  await arrives('The day after', '2026-03-29T22:00:00Z')
  await livesIn(meera, 'Europe/Berlin')
  expect(await sees(meera.call, on('2026-03-29'))).toEqual(['Just before midnight', 'Just after midnight'])
  await livesIn(meera, 'Asia/Kolkata')
  expect(await seesIn(meera.call, circle, on('2026-03-29'))).toEqual(['Just after midnight', 'Late at night'])
  // Nobody said where Arjun lives.
  expect(await sees(arjun.call, on('2026-03-28'))).toEqual(['Just after midnight', 'Late at night'])
})

it('questions are there by the day they came, and by when they happened they are not', async () => {
  const { id } = await asks(arjun, circle, meera)
  await world.settle()
  await world.db.query(`update turn set created_at = '2026-03-10T12:00:00Z' where thread_id = $1`, [id])
  expect(await sees(meera.call, on('2026-03-10'))).toEqual(['question'])
  expect(await sees(meera.call, on('2026-03-11'))).toEqual([])
  expect(await sees(meera.call, happenedOn('2026-03-10'))).toEqual([])
})

it('it comes in pages as always, with none missed or repeated, whatever arrives meanwhile', async () => {
  for (const day of [1, 2, 3, 4, 5]) await arrives(`Day ${String(day)}`, `2026-03-0${String(day)}T12:00:00Z`)
  for (const month of [5, 6, 7]) await happens(`Month ${String(month)}`, { year: 1974, month })
  await happens('1974', { year: 1974 })
  const between = async () => {
    await happens('Meanwhile', { year: 1980 })
    await arrives('Meanwhile', '2026-04-01T12:00:00Z')
  }
  const see = (paging: Paging) => seeCircleTimeline(meera.call, circle, paging)
  const byDay = await everyPage(see, { ...on('2026-03-02', '2026-03-04'), limit: 1 }, between)
  expect(byDay.flatMap(wordsOf)).toEqual(['Day 4', 'Day 3', 'Day 2'])
  const byDate = await everyPage(see, { ...happenedOn('1974-06-10', '1974-07-10'), limit: 1 }, between)
  expect(byDate.flatMap(wordsOf)).toEqual(['Month 7', 'Month 6', '1974'])
})

it('where a page ended is good only for the same days', async () => {
  for (const day of [1, 2, 3]) await arrives(`Day ${String(day)}`, `2026-03-0${String(day)}T12:00:00Z`)
  const days = on('2026-03-01', '2026-03-03')
  const { next } = must(await seeTimeline(meera.call, { ...days, limit: 1 }))
  const before = next ?? ''
  for (const other of [{}, on('2026-03-01', '2026-03-02'), { from: days.from ?? '' }, { to: days.to ?? '' }]) {
    expect(await seeTimeline(meera.call, { ...other, before })).toEqual(REFUSED)
  }
  must(await seeTimeline(meera.call, { ...days, before }))
})

it('only whole days are taken, the first one first', async () => {
  const odd = ['1974', '1974-06', '1974-6-1', '1974-02-30', '0000-01-01', '1974-06-01T00:00:00Z', 'yesterday']
  for (const day of odd) {
    for (const paging of [{ from: day }, { to: day }]) {
      expect(await seeTimeline(meera.call, paging), day).toEqual(REFUSED)
      expect(await seeCircleTimeline(meera.call, circle, paging), day).toEqual(REFUSED)
    }
  }
  expect(await seeTimeline(meera.call, on('1974-06-02', '1974-06-01'))).toEqual(REFUSED)
  must(await seeTimeline(meera.call, on('0001-01-01', '9999-12-31')))
})
