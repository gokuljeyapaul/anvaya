import { afterEach, beforeEach, expect, it } from 'vitest'
import { newPerson, startAlone } from '../support/circles'
import { allowsAi, startHelper, tellHelper, waitingIn } from '../support/helper'
import { has } from '../support/letters'
import { finishMedia } from '../support/media'
import { must } from '../support/people'
import { realDatabase } from './support/database'
import { createOutside } from './support/servers'
import type { Outside } from './support/servers'
import { WEBM } from '../support/made/voices'

const database = realDatabase()
const ROUNDS = 8
let outside: Outside

beforeEach(async () => {
  await database().pool.query('truncate person, circle cascade')
  outside = createOutside(database())
})
afterEach(async () => {
  await outside.settle()
  expect(outside.problems).toEqual([])
})

it('two yeses at the same moment send one message', async () => {
  const server = outside.startServer()
  const arjun = await newPerson(server, 'Arjun')
  const paati = await newPerson(server, 'Kamala')
  const circle = must(await startAlone(arjun.call, 'Raman family'))
  const add = `insert into circle_member (circle_id, person_id, role) values ($1, $2, 'member')`
  await database().pool.query(add, [circle.id, paati.id])
  await allowsAi(paati.call)
  const sound = async () => {
    const { audioId, uploadUrl } = must(await paati.call('startUpload', WEBM))
    outside.files.receive(uploadUrl)
    return audioId
  }

  for (let round = 1; round <= ROUNDS; round += 1) {
    const { conversationId } = must(await startHelper(paati.call))
    outside.helper.words.push('Send a message to Arjun')
    must(await tellHelper(paati.call, conversationId, { kind: 'said', audioId: await sound(), pendingId: null }))
    const audioId = await sound()
    must(await finishMedia(paati.call, audioId))
    await server.settle()
    const ready = must(await tellHelper(paati.call, conversationId, { kind: 'recording', audioId }))
    const yes = { kind: 'tap', pendingId: waitingIn(ready), yes: true } as const
    const told = await Promise.all([1, 2, 3].map(() => tellHelper(paati.call, conversationId, yes)))
    expect(told.filter(({ ok }) => ok)).toHaveLength(1)
    await server.settle()
    expect((await has(arjun.call)).letters).toHaveLength(round)
  }
}, 30_000)
