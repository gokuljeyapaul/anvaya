import { expect, it, vi } from 'vitest'
import { newPerson } from '../support/circles'
import { arjunAsksAppa, ARJUN, invitationToken, must, storyIn, appaIn, authorOf } from '../support/people'
import { createWorld } from '../support/world'
import { minutesPass } from '../support/letter-drafts'
import { accepts } from '../support/invitations'
import { WEBM } from '../support/made/voices'

const ORDERS = [
  { first: 'joining', aiAllowed: true },
  { first: 'joining', aiAllowed: false },
  { first: 'answering', aiAllowed: true },
  { first: 'answering', aiAllowed: false },
]

/** He was here without a login, and turns out to have an account. Whoever the link was for is no longer there. */
it.each(ORDERS)(
  'Appa joins with the account he has while his story is on its way, $first first: it is kept once, and his (AI: $aiAllowed)',
  async ({ first, aiAllowed }) => {
    const world = await createWorld()
    const { arjun, circle, thread, linkUrl } = await arjunAsksAppa(world)
    const appa = await newPerson(world, 'Appa')
    must(await appa.call('setConsent', { kind: 'ai_processing', granted: !aiAllowed }))
    const who = { kind: 'already_here', personId: appaIn(circle) } as const
    must(await arjun('invite', { circleId: circle.id, email: 'appa@example.com', who }))
    await world.settle()
    const invitation = invitationToken(world)
    const link = world.browser(linkUrl)
    const { audioId, uploadUrl } = must(await link('startAnswerUpload', WEBM))
    world.upload(uploadUrl)

    let letGo = (): void => undefined
    const held = new Promise<void>((resolve) => (letGo = resolve))
    const size = world.files.size.bind(world.files)
    const looking = vi.spyOn(world.files, 'size').mockImplementationOnce(async (path) => {
      await held
      return size(path)
    })
    const answer = () => link('answer', { audioId, aiAllowed })
    const answering = answer()
    await vi.waitFor(() => {
      expect(looking).toHaveBeenCalled()
    })
    if (first === 'answering') {
      letGo()
      await answering
    }
    must(await accepts(appa.call, invitation))
    letGo()
    expect(await answering).toMatchObject({ ok: true })
    await world.settle()
    // He joined while it was being written down and cleaned. Then it is looked at once more, a minute later.
    if (first === 'answering' && aiAllowed) {
      await minutesPass(world, 2)
      await world.tick()
    }
    const told = world.email.sent.filter(({ subject }) => subject.endsWith('left you something'))
    expect(told.map(({ to }) => to)).toEqual([ARJUN.email])

    // The phone never heard back, so it sends the same again.
    expect(await answer()).toMatchObject({ ok: true })
    await world.settle()
    const { turns } = must(await appa.call('seeThread', { threadId: thread.id }))
    expect(turns.filter(({ kind }) => kind === 'story').map(({ author }) => author.personId)).toEqual([appa.id])
    const { rows } = await world.db.query('select person_id, granted from consent')
    expect(rows).toEqual([{ person_id: appa.id, granted: !aiAllowed }])
    expect(world.problems).toEqual([])
  },
)

it('Appa joins just before we look for his recording: it is found in his account', async () => {
  const world = await createWorld()
  const asked = await arjunAsksAppa(world)
  const appa = await newPerson(world, 'Appa')
  const who = { kind: 'already_here', personId: appaIn(asked.circle) } as const
  must(await asked.arjun('invite', { circleId: asked.circle.id, email: 'appa@example.com', who }))
  await world.settle()
  const invitation = invitationToken(world)
  const link = world.browser(asked.linkUrl)
  const { audioId, uploadUrl } = must(await link('startAnswerUpload', WEBM))
  world.upload(uploadUrl)

  let hasJoined = false
  world.beforeQuery = async (sql) => {
    if (hasJoined || !/from media\b/.test(sql)) return
    hasJoined = true
    must(await accepts(appa.call, invitation))
  }
  expect(await link('answer', { audioId, aiAllowed: true })).toMatchObject({ ok: true })
  expect(hasJoined).toBe(true)
  await world.settle()
  expect(authorOf(await storyIn(asked)).personId).toBe(appa.id)
  expect(world.problems).toEqual([])
})
