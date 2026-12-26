import { expect, it } from 'vitest'
import { thingAt } from '../../web/src/flows'

const ID = 'c0a8012e-7b1f-4c7e-9d0a-3f2b1a4c5d6e'

it.each([
  [`https://dabll.ing/posts/${ID}`, 'post'],
  [` /letters/${ID} `, 'letter'],
  [`/memories/${ID}?from=circle#here`, 'memory'],
  [`/circles/${ID}`, 'circle'],
  [`/threads/${ID}`, 'thread'],
  [`/report?turn=${ID}`, 'turn'],
  [`https://dabll.ing/report?person=${ID}`, 'person'],
])('reads %s', (address, kind) => {
  expect(thingAt(address)).toEqual({ kind, id: ID })
})

it.each(['', 'https://', '/posts/', '/posts/not-an-id', `/circles/${ID}/invite`, `/report?cat=${ID}`, '/report', ID])(
  'finds nothing at %j',
  (address) => {
    expect(thingAt(address)).toBeNull()
  },
)
