import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { PASSWORD, setRole } from '../support/circles'
import { closeAccount } from '../support/closing'
import { daysPass, everything } from '../support/housekeeping'
import {
  allowAi,
  catchUp,
  draftWorld,
  lettersLeft,
  seeDraft,
  showsPage,
  speaks,
  SPOKEN,
  startDraft,
  WRITTEN,
} from '../support/letter-drafts'
import type { DraftWorld } from '../support/letter-drafts'
import { sendLetter, twoWriters } from '../support/letters'
import type { Writers } from '../support/letters'
import { opens } from '../support/media'
import { must } from '../support/people'

describe('a draft that is never sent', () => {
  let world: DraftWorld
  let family: Writers

  beforeEach(async () => {
    world = await draftWorld()
    family = await twoWriters(world)
    await allowAi(family.arjun.call)
  })
  afterEach(() => {
    expect(world.problems).toEqual([])
  })
  async function begin(): Promise<string[]> {
    const { call } = family.arjun
    const ids: string[] = []
    for (const media of [await speaks(world, call), await showsPage(world, call)]) {
      ids.push(must(await startDraft(call, [media])).id)
    }
    await catchUp(world)
    return ids
  }
  const nothingLeft = async () => {
    expect(world.files.stored.size).toBe(0)
    const left = JSON.stringify(await everything(world))
    for (const gone of [SPOKEN, WRITTEN]) expect(left).not.toContain(gone)
  }

  it('is there the same day, and gone with its files after one', async () => {
    const ids = await begin()
    await world.cleanUp()
    for (const id of ids) expect(must(await seeDraft(family.arjun.call, id)).status).toBe('ready')
    expect(world.files.stored.size).toBe(2)

    await daysPass(world, 2)
    await world.cleanUp({ confirm: false })
    expect(world.files.stored.size).toBe(2)
    await world.cleanUp()
    await catchUp(world)
    for (const id of ids) expect(await seeDraft(family.arjun.call, id)).toEqual({ ok: false, error: 'not_found' })
    await nothingLeft()
  })

  it('is forgotten at Dictate too, even if it was still being worked on', async () => {
    world.helpers.working = true
    await begin()
    await daysPass(world, 2)
    await world.cleanUp()
    await catchUp(world)
    expect(lettersLeft(world.helpers)).toBe(0)
    await nothingLeft()
  })

  it('keeps its files for as long as it does, however long ago they were sent', async () => {
    const { call } = family.arjun
    const page = await showsPage(world, call)
    await daysPass(world, 2)
    world.helpers.working = true
    const { id } = must(await startDraft(call, [page]))
    await world.cleanUp()
    world.helpers.working = false
    await catchUp(world)
    expect(must(await seeDraft(call, id))).toMatchObject({ status: 'ready', media: [{ id: page }] })
    expect(await opens(world, call, page)).not.toBeNull()
  })

  it('leaves what was sent alone', async () => {
    const { arjun, meera, circle } = family
    const page = await showsPage(world, arjun.call)
    const { id: draftId } = must(await startDraft(arjun.call, [page]))
    await catchUp(world)
    must(await sendLetter(arjun.call, circle, { to: { personId: meera.id }, text: WRITTEN, draftId }))
    await daysPass(world, 2)
    await world.cleanUp()
    expect(await opens(world, meera.call, page)).not.toBeNull()
  })

  it('goes when its writer closes their account, and at Dictate as soon as that can be done', async () => {
    const { arjun, meera, circle } = family
    must(await setRole(arjun.call, circle, meera.id, 'core'))
    world.helpers.working = true
    world.helpers.tooEarlyToForget = true
    await begin()
    must(await closeAccount(arjun.call, { password: PASSWORD }))
    await catchUp(world)
    await nothingLeft()
    expect(JSON.stringify(await everything(world))).not.toContain(arjun.id)
    expect(lettersLeft(world.helpers)).toBe(1)

    world.helpers.tooEarlyToForget = false
    await catchUp(world, 4)
    expect(lettersLeft(world.helpers)).toBe(0)
  })
})
