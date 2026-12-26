import { expect, it } from 'vitest'
import { newPerson, PASSWORD, send } from '../support/circles'
import { must } from '../support/people'
import { admin, NOT_FOUND, seeCases } from '../support/safety'
import { createWorld } from '../support/world'

const OTHER = 'filter-coffee-at-six'

it('a new password by email ends being an admin everywhere', async () => {
  const world = await createWorld()
  const { call } = await admin(world)
  const other = world.browser()
  must(await other('requestPasswordReset', { email: 'lakshmi@example.com' }))
  await world.settle()
  const token = world.signIn.resets[0]?.token ?? ''
  must(await other('finishPasswordReset', { token, password: OTHER }))
  expect(await seeCases(call)).toEqual(NOT_FOUND)
})

it('whoever signs in on the same phone afterwards is no admin there', async () => {
  const world = await createWorld()
  const { call, id } = await admin(world)
  await newPerson(world, 'Meera')
  world.change({ admins: [id] })
  must(await call('signIn', { email: 'meera@example.com', password: PASSWORD }))
  expect(await seeCases(call)).toEqual(NOT_FOUND)
})

it('whoever the settings name has to be taken out of them before their account can close', async () => {
  const world = await createWorld()
  const { call } = await admin(world)
  const close = () => send(call, 'closeAccount', { proof: { password: PASSWORD } })
  expect(await send(call, 'closeAccount', { proof: { password: OTHER } })).toMatchObject({ error: 'wrong_credentials' })
  expect(await close()).toMatchObject({ error: 'still_an_admin' })
  world.change({ admins: [] })
  must(await close())
})
