import { beforeEach, describe, expect, it } from 'vitest'
import { PASSWORD, setRole, startAlone } from '../support/circles'
import { closeAccount, closeCircle } from '../support/closing'
import {
  asPrinted,
  countOf,
  daysPass,
  everything,
  expectNothingPrivate,
  lineOf,
  tablesInUse,
} from '../support/housekeeping'
import { ARJUN, FAMILY, must } from '../support/people'
import {
  askFor,
  hears,
  kamalaReads,
  lends,
  readingsIn,
  readingWorld,
  recordsASample,
  SAMPLE,
  seeReading,
  seeVoice,
  SQUIRREL,
  statusOf,
} from '../support/readings'
import { seeMedia } from '../support/media'

let family: Awaited<ReturnType<typeof kamalaReads>>
beforeEach(async () => {
  family = await kamalaReads()
  return () => {
    expect(family.world.problems).toEqual([])
  }
})
const HIDDEN = { ok: false, error: 'not_found' }

describe('closing an account', () => {
  it('takes the sample and everything read in that voice, in every circle, even if nobody can remove files yet', async () => {
    const { world, arjun, circle, kamala, sampleId, readingId } = family
    world.files.stuck = true
    must(await closeAccount(kamala.call, { password: PASSWORD }))
    await world.settle()
    expect(await seeReading(arjun, readingId)).toEqual(HIDDEN)
    expect(await readingsIn(arjun, circle)).toEqual([])
    const left = JSON.stringify(await everything(world))
    for (const gone of ['Kamala', 'voice_cloning']) expect(left).not.toContain(gone)
    expect(await seeMedia(arjun, sampleId)).toEqual(HIDDEN)
    world.files.stuck = false
    world.problems.length = 0
    await world.tick()
    expect([...world.files.stored]).toEqual([])
  })

  it('stops a reading that is under way', async () => {
    const { world, voices, arjun, circle, kamala } = family
    voices.spoken.length = 0
    let closed = false
    voices.whileReading = async () => {
      if (closed) return
      closed = true
      must(await closeAccount(kamala.call, { password: PASSWORD }))
    }
    must(await askFor(arjun, circle, { language: 'ta-IN', voiceOf: kamala.id }))
    await world.settle()
    await world.tick()
    expect(closed).toBe(true)
    expect(voices.spoken).toHaveLength(1)
    expect([...world.files.stored]).toEqual([])
    expect(await readingsIn(arjun, circle)).toEqual([])
  })

  it('of the one who asked leaves the tale with the others, without a name', async () => {
    const { world, arjun, circle, kamala, readingId } = family
    must(await setRole(arjun, circle, kamala.id, 'core'))
    must(await closeAccount(arjun, { password: ARJUN.password }))
    await world.settle()
    expect(must(await seeReading(kamala.call, readingId)).askedBy).toBeNull()
    expect(await hears(world, kamala.call, readingId)).toBe(`copied(${SQUIRREL})`)
  })
})

it('closing a circle takes its readings, and a voice lent only there', async () => {
  const { world, arjun, circle, kamala, readingId } = family
  must(await closeCircle(arjun, circle, FAMILY.name))
  await world.settle()
  expect(await seeReading(arjun, readingId)).toEqual(HIDDEN)
  expect(must(await seeVoice(kamala.call))).toEqual({ voice: null })
  expect([...world.files.stored]).toEqual([])
})

it('closing one circle leaves a voice lent to another', async () => {
  const { world, arjun, circle, kamala } = await readingWorld()
  const cousins = must(await startAlone(arjun, 'Cousins'))
  await world.db.query(`insert into circle_member (circle_id, person_id, role) values ($1, $2, 'member')`, [
    cousins.id,
    kamala.id,
  ])
  const sampleId = await lends(world, kamala.call, [circle, cousins])
  for (const one of [circle, cousins]) must(await askFor(arjun, one, { voiceOf: kamala.id }))
  await world.settle()
  must(await closeCircle(arjun, circle, FAMILY.name))
  await world.settle()
  expect(must(await seeVoice(kamala.call)).voice).toMatchObject({ mediaId: sampleId, circles: [{ id: cousins.id }] })
  expect(await readingsIn(arjun, cousins)).toHaveLength(1)
  expect(world.files.stored.size).toBe(2)
})

describe('housekeeping', () => {
  it('wipes voices and readings with everything else', async () => {
    const { world } = family
    await world.wipe({ appName: 'anvaya' })
    expect(await tablesInUse(world)).toEqual([])
    expect([...world.files.stored]).toEqual([])
  })

  it('clears a sample nobody said yes with, and never one that is lent', async () => {
    const { world, arjun, kamala, sampleId } = family
    const unused = await recordsASample(world, arjun)
    await daysPass(world, 2)
    const report = await world.cleanUp()
    expect(lineOf(report, 'unusedUploads')).toMatchObject({ count: 1, bytes: SAMPLE.length })
    expect(countOf(report, 'lostFiles')).toBe(0)
    expect(await seeMedia(arjun, unused)).toEqual(HIDDEN)
    expect(await statusOf(kamala.call, sampleId)).toBe('ready')
    expect(world.files.stored.size).toBe(2)
  })

  it('counts a sample or a reading whose file is gone, names neither, and leaves the rest alone', async () => {
    const { world, arjun, readingId } = family
    const before = [...world.files.stored]
    expect(before).toHaveLength(2)
    for (const path of before) await world.files.vanish(path)
    await daysPass(world, 2)
    const report = await world.cleanUp()
    expect(report.missingFiles).toBe(2)
    expectNothingPrivate(asPrinted(report), ['Kamala', 'squirrel'])
    must(await seeReading(arjun, readingId))
  })
})
