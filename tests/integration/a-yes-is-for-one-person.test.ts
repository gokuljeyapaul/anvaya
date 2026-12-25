import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { leaveCircle, newPerson, setRole } from '../support/circles'
import type { Someone } from '../support/circles'
import { beforeAppaJoins, joinsAsAppa, linkToPlace, memberSeenBy, saysIsThem, SECRETS } from '../support/confirming'
import type { Before } from '../support/confirming'
import { accepts } from '../support/invitations'
import { goingTo, letterWorld, seeLetter, takeBack, writeTo } from '../support/letters'
import type { LetterWorld } from '../support/letters'
import { opens, seeMedia } from '../support/media'
import { must } from '../support/people'
import { askFor, hears, lends, listenTo, seeReading, seeVoices, SQUIRREL, TALES } from '../support/readings'

vi.setConfig({ testTimeout: 30_000 })
const HIDDEN = { ok: false, error: 'not_found' }

let world: LetterWorld
let family: Before
beforeEach(async () => {
  world = await letterWorld(undefined, { tales: TALES })
  listenTo(world.ai)
  family = await beforeAppaJoins(world)
})
afterEach(() => {
  expect(world.problems).toEqual([])
})

/** SPEC 9.6 to 9.9. A yes is about who somebody is, so it can't outlive that they were taken for this person. */
describe('an account that was Paati and then takes the place of Appa', () => {
  let account: Someone

  beforeEach(async () => {
    const { arjun, circle } = family
    const { rows } = await world.db.query<{ id: string }>(
      `with paati as (insert into person (name, language) values ('Kamala', 'ta-IN') returning id)
       insert into circle_member (circle_id, person_id, role) select $1, id, 'member' from paati returning person_id as id`,
      [circle.id],
    )
    account = await newPerson(world, 'Kamala')
    must(await accepts(account.call, await linkToPlace(arjun, circle, rows[0]?.id ?? '')))
  })
  async function becomesAppa(invitedBy = family.arjun): Promise<void> {
    must(await leaveCircle(account.call, family.circle))
    must(await accepts(account.call, await linkToPlace(invitedBy, family.circle, family.appaId)))
  }

  it('is asked about again, and until then opens nothing that Meera said to Appa', async () => {
    const { meera, circle, threadId, letterId } = family
    must(await saysIsThem(meera.call, circle, account.id, true))
    await becomesAppa()
    expect.soft(await memberSeenBy(meera.call, circle, account.id)).toMatchObject({ confirmed: 'waiting' })
    expect.soft(await account.call('seeThread', { threadId: threadId })).toEqual(HIDDEN)
    expect.soft(await seeLetter(account.call, letterId)).toEqual(HIDDEN)

    must(await saysIsThem(meera.call, circle, account.id, true))
    expect(must(await seeLetter(account.call, letterId)).text).toBe(SECRETS.letter)
  })

  it('isn’t known by whoever invited the account as Paati, when somebody else invites it as Appa', async () => {
    const { arjun, meera, circle, arjunsThreadId, arjunsLetterId } = family
    must(await setRole(arjun, circle, meera.id, 'core'))
    await becomesAppa(meera.call)
    expect.soft(await seeLetter(account.call, arjunsLetterId)).toEqual(HIDDEN)
    expect.soft(await account.call('seeThread', { threadId: arjunsThreadId })).toEqual(HIDDEN)
  })

  it('stays closed to whoever has said "Not them", because closed wins', async () => {
    const { arjun, meera, circle, letterId } = family
    must(await saysIsThem(meera.call, circle, account.id, false))
    await becomesAppa(arjun)
    expect(await memberSeenBy(meera.call, circle, account.id)).toMatchObject({ confirmed: 'no' })
    expect(await seeLetter(account.call, letterId)).toEqual(HIDDEN)
  })

  /** SPEC 16.7. */
  it('has a voice that nobody hears until they have said yes to Appa', async () => {
    const { arjun, meera, circle } = family
    for (const call of [arjun, meera.call]) must(await saysIsThem(call, circle, account.id, true))
    await becomesAppa()
    await lends(world, account.call, [circle])
    const { id } = must(await askFor(account.call, circle, { voiceOf: account.id }))
    await world.settle()
    expect(await hears(world, account.call, id)).toBe(`copied(${SQUIRREL})`)
    for (const call of [arjun, meera.call]) {
      expect.soft(must(await seeVoices(call, circle)).items).toEqual([])
      expect.soft(await seeReading(call, id)).toEqual(HIDDEN)
    }
  })
})

describe('until Meera says that it is Appa', () => {
  it('his account can’t open the recording of what he told her, though the file is now its own', async () => {
    const appa = await joinsAsAppa(world, family)
    expect(await appa.call('play', { turnId: family.storyId })).toEqual(HIDDEN)
    const { rows } = await world.db.query<{ id: string }>(
      'select media.id from media join turn on turn.audio_path = media.path where turn.id = $1',
      [family.storyId],
    )
    const recording = rows[0]?.id ?? ''
    expect(await seeMedia(appa.call, recording)).toEqual(HIDDEN)
    must(await saysIsThem(family.meera.call, family.circle, appa.id, true))
    expect(await opens(world, appa.call, recording)).not.toBeNull()
  })

  /** SPEC 14.3. Landed or not, nobody but her could read it. */
  it('she can take back what she wrote to him, and he never learns of it', async () => {
    const { meera, circle, letterId } = family
    const appa = await joinsAsAppa(world, family)
    const later = must(await writeTo(meera.call, circle, appa, SECRETS.later))
    await world.tick()
    for (const id of [letterId, later.id]) {
      expect(await goingTo(meera.call, id)).toEqual({ Raman: 'waits_for_you' })
      expect.soft(await takeBack(meera.call, id)).toMatchObject({ ok: true })
    }
    must(await saysIsThem(meera.call, circle, appa.id, true))
    for (const id of [letterId, later.id]) expect.soft(await seeLetter(appa.call, id)).toEqual(HIDDEN)
    // From now on he could have read it.
    const { id } = must(await writeTo(meera.call, circle, appa, 'Come for lunch'))
    expect(await takeBack(meera.call, id)).toEqual({ ok: false, error: 'letter_landed' })
  })
})
