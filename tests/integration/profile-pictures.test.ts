import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Circle } from '@anvaya/shared'
import { invite, membersOf, newPerson, relativeIn, removeMember, seeProfile, updateProfile } from '../support/circles'
import type { Someone } from '../support/circles'
import { jpeg } from '../support/made/jpeg'
import { png } from '../support/made/png'
import { webm } from '../support/made/webm'
import { deleteMedia, opens, seeMedia, sends, uploads } from '../support/media'
import { arjunStartsACircle, must } from '../support/people'
import { createWorld } from '../support/world'
import type { World } from '../support/world'
import { atHome } from '../support/home'

const PROFILE = { name: 'Meera', language: 'en-IN', city: null, timeZone: null }
const JPEG = { contentType: 'image/jpeg' }
const HIDDEN = { ok: false, error: 'not_found' }
const INVALID = { ok: false, error: 'invalid_request' }

describe('a profile picture', () => {
  let world: World
  let arjun: Someone['call']
  let circle: Circle
  let meera: Someone

  beforeEach(async () => {
    world = await createWorld()
    ;({ arjun, circle } = await arjunStartsACircle(world))
    meera = await relativeIn(world, circle, 'Meera')
  })
  afterEach(() => {
    expect(world.problems).toEqual([])
  })

  const picture = (file = jpeg()) => sends(world, meera.call, file, JPEG)
  const use = (pictureId: string | null) => updateProfile(meera.call, { ...PROFILE, pictureId })
  const shownIn = async (call: Someone['call'], home: Pick<Circle, 'id'>) =>
    (await membersOf(call, home)).find(({ id }) => id === meera.id)?.pictureId
  const files = () => [...world.files.stored]

  it('is there for the whole family, and there is none to begin with', async () => {
    expect(must(await seeProfile(meera.call)).pictureId).toBeNull()
    expect(await shownIn(arjun, circle)).toBeNull()

    const pictureId = await picture()
    expect(must(await use(pictureId)).pictureId).toBe(pictureId)
    expect(must(await seeProfile(meera.call)).pictureId).toBe(pictureId)
    expect(await shownIn(arjun, circle)).toBe(pictureId)
    expect(await opens(world, arjun, pictureId)).toEqual(await opens(world, meera.call, pictureId))
    // Seeing it is not owning it.
    expect(await deleteMedia(arjun, pictureId)).toEqual(HIDDEN)
  })

  it("must be one's own, a picture, and ready", async () => {
    const mine = await picture()
    must(await use(mine))
    const wrong = {
      'not finished': await uploads(world, meera.call, jpeg(), JPEG),
      refused: await sends(world, meera.call, png(), JPEG),
      'a film': await sends(world, meera.call, webm(), { kind: 'video', contentType: 'video/webm' }),
      'a letter': await sends(world, meera.call, jpeg(), { ...JPEG, kind: 'page' }),
      "Arjun's": await sends(world, arjun, jpeg(), JPEG),
      'made up': crypto.randomUUID(),
      'not an id': 'https://example.com/me.jpg',
    }
    for (const [what, pictureId] of Object.entries(wrong)) expect(await use(pictureId), what).toEqual(INVALID)
    expect(must(await seeProfile(meera.call)).pictureId).toBe(mine)
    expect(await opens(world, arjun, mine)).not.toBeNull()
  })

  it.each(['Meera leaves', 'Arjun leaves'])('is hidden at once when they no longer share a circle: %s', async (who) => {
    const pictureId = await picture()
    must(await use(pictureId))
    const me = must(await atHome(arjun)).me.id
    must(await seeMedia(arjun, pictureId))

    await world.db.query('update circle_member set removed_at = now() where circle_id = $1 and person_id = $2', [
      circle.id,
      who === 'Meera leaves' ? meera.id : me,
    ])
    expect(await seeMedia(arjun, pictureId)).toEqual(HIDDEN)
    expect(await opens(world, meera.call, pictureId)).not.toBeNull()
  })

  it('stays visible to someone who still shares another circle', async () => {
    const pictureId = await picture()
    must(await use(pictureId))
    const kavya = await relativeIn(world, circle, 'Kavya')
    must(await removeMember(arjun, circle, kavya.id))
    expect(await seeMedia(kavya.call, pictureId)).toEqual(HIDDEN)

    const other = must(
      await arjun('startCircle', { name: 'Cousins', teller: { name: 'Lakshmi', callName: 'Amma', language: 'ta-IN' } }),
    )
    for (const { id } of [kavya, meera]) {
      await world.db.query(`insert into circle_member (circle_id, person_id, role) values ($1, $2, 'member')`, [
        other.id,
        id,
      ])
    }
    expect(await opens(world, kavya.call, pictureId)).not.toBeNull()
  })

  it('is not shown to someone who has only been invited', async () => {
    const pictureId = await picture()
    must(await use(pictureId))
    must(await invite(arjun, circle, 'Diya'))
    const diya = await newPerson(world, 'Diya')
    expect(await seeMedia(diya.call, pictureId)).toEqual(HIDDEN)
  })

  it('takes the old one with it when it is replaced or taken away', async () => {
    const [first, second] = [await picture(), await picture(jpeg({ orientation: 3 }))]
    must(await use(first))
    // Saving the profile again without a new picture must not lose it.
    must(await use(first))
    await world.settle()
    expect(await opens(world, arjun, first)).not.toBeNull()

    must(await use(second))
    await world.settle()
    expect(files()).toHaveLength(1)
    expect(await seeMedia(meera.call, first)).toEqual(HIDDEN)
    expect(await opens(world, arjun, second)).not.toBeNull()

    must(await use(null))
    await world.settle()
    expect(files()).toEqual([])
    expect(await shownIn(arjun, circle)).toBeNull()
  })

  it('leaves the profile when the picture itself is deleted', async () => {
    const pictureId = await picture()
    must(await use(pictureId))
    must(await deleteMedia(meera.call, pictureId))
    await world.settle()

    expect(must(await seeProfile(meera.call))).toMatchObject({ name: 'Meera', pictureId: null })
    expect(await shownIn(arjun, circle)).toBeNull()
    expect(files()).toEqual([])
  })
})
