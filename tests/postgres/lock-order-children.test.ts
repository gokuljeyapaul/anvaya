import { expect, it } from 'vitest'
import { leaveCircle, removeMember } from '../support/circles'
import { realDatabase } from './support/database'
import { meetings } from './support/meetings'
import type { Family, Write } from './support/writes'

const database = realDatabase()
const { meetAll, meetSome } = meetings(database)

/** All that Ravi does for his child, or to where the child may be. */
const FOR_THE_CHILD = `askForChild createPostForChild changePostForChild sendLetterForChild handOver setMyTagOfChild
  inviteAsSomebodys allowChild keepChildOut keepOutChildren`.split(/\s+/)

/** Those that lock more than a row or two. The others only share their locks with whatever isn't here. */
it.each(['keepChildOut'])(
  '%s and every other change never wait for each other',
  async (name) => {
    expect(await meetAll(name)).toEqual({})
  },
  // What is shared is looked at too, and open screens are told, so there are many more places to stop at.
  480_000,
)

/** Meera has said yes, so it is the place of a parent that goes, and not of whoever makes something for the child. */
async function isParentToo({ childId, meera, circle }: Family) {
  await database().pool.query('update guardian set agreed_at = now() where child_id = $1 and person_id = $2', [
    childId,
    meera.id,
  ])
  const says = 'insert into child_circle (child_id, circle_id, person_id) values ($1, $2, $3)'
  await database().pool.query(says, [childId, circle.id, meera.id])
}
const GOES: Record<string, Write> = {
  'leaves the circle': ({ meera, circle }) => leaveCircle(meera.call, circle),
  'is taken out of it': ({ arjun, meera, circle }) => removeMember(arjun.call, circle, meera.id),
}

it.each(Object.keys(GOES))(
  'the other parent %s, and whatever is done for the child never waits for that',
  async (how) => {
    const goes = GOES[how]
    if (!goes) throw new Error(how)
    expect(await meetSome(goes, FOR_THE_CHILD, isParentToo)).toEqual({})
  },
  480_000,
)
