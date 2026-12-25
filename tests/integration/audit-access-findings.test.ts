/**
 * What an adversarial review found. Each test says what should be true, so each one fails until its finding is fixed.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { leaveCircle, newPerson, relativeIn, removeMember, setRole, startAlone } from '../support/circles'
import type { Someone } from '../support/circles'
import { beforeAppaJoins, joinsAsAppa, linkToPlace, saysIsThem, SECRETS } from '../support/confirming'
import { aFamily } from '../support/family'
import { answerTo } from '../support/requests'
import { accepts } from '../support/invitations'
import { letterWorld, seeLetter } from '../support/letters'
import type { LetterWorld } from '../support/letters'
import { jpeg } from '../support/made/jpeg'
import { VOICES } from '../support/made/voices'
import { opens, seeMedia, sends } from '../support/media'
import { changeMemory, createMemory, seeCircleMemories, seeMemory } from '../support/memories'
import { lends, lendVoice, seeVoice } from '../support/readings'
import { appaAnswers, appaIn, arjunStartsACircle, ask, must, QUESTION } from '../support/people'
import { changePost, seeCircleTimeline, writes } from '../support/timelines'

vi.setConfig({ testTimeout: 40_000, hookTimeout: 30_000 })

const NOT_FOUND = { ok: false, error: 'not_found' }
const UNUSABLE = { ok: false, error: 'link_unusable' }

let world: LetterWorld
beforeEach(async () => {
  world = await letterWorld()
})
afterEach(() => {
  expect(world.problems).toEqual([])
})

/** Does something once, at the first query like this one that a request sends outside a transaction. */
function meanwhile(like: RegExp, work: () => Promise<unknown>): void {
  let isDone = false
  world.beforeQuery = async (sql) => {
    if (isDone || !like.test(sql)) return
    isDone = true
    await work()
  }
}

describe('F1: a yes about one person opens another person’s secrets', () => {
  it('Meera’s yes that an account is Paati doesn’t say that it is Appa', async () => {
    const family = await beforeAppaJoins(world)
    const { arjun, circle, meera, appaId } = family
    // Paati has a place too. Her account takes it, and Meera knows that it is her.
    const paatiId = await somebodyKnown(circle.id, 'Kamala')
    const account = await newPerson(world, 'Kamala')
    must(await accepts(account.call, await linkToPlace(arjun, circle, paatiId)))
    must(await saysIsThem(meera.call, circle, account.id, true))
    expect.soft(await account.call('seeThread', { threadId: family.threadId })).toEqual(NOT_FOUND)

    // She leaves, and Appa's link reaches her instead of him.
    must(await leaveCircle(account.call, circle))
    must(await accepts(account.call, await linkToPlace(arjun, circle, appaId)))

    const thread = await account.call('seeThread', { threadId: family.threadId })
    const letter = await seeLetter(account.call, family.letterId)
    expect.soft(JSON.stringify([thread, letter])).not.toContain(SECRETS.reply)
    expect.soft(JSON.stringify([thread, letter])).not.toContain(SECRETS.letter)
  })

  it('nor does having invited the account as Paati count as a yes that it is Appa', async () => {
    const { arjun, circle, meera, appaId, arjunsThreadId, arjunsLetterId } = await beforeAppaJoins(world)
    must(await setRole(arjun, circle, meera.id, 'core'))
    const paatiId = await somebodyKnown(circle.id, 'Kamala')
    const account = await newPerson(world, 'Kamala')
    must(await accepts(account.call, await linkToPlace(arjun, circle, paatiId)))
    must(await leaveCircle(account.call, circle))
    // Now it is Meera who takes this account for Appa. Arjun has said nothing about that.
    must(await accepts(account.call, await linkToPlace(meera.call, circle, appaId)))
    expect.soft(await seeLetter(account.call, arjunsLetterId)).toEqual(NOT_FOUND)
    expect.soft(await account.call('seeThread', { threadId: arjunsThreadId })).toEqual(NOT_FOUND)
  })
})

/** Somebody in the circle who hasn't joined. */
async function somebodyKnown(circleId: string, name: string): Promise<string> {
  const { rows } = await world.db.query<{ id: string }>(
    `insert into person (name, language) values ($1, 'ta-IN') returning id`,
    [name],
  )
  const id = rows[0]?.id ?? ''
  await world.db.query(`insert into circle_member (circle_id, person_id, role) values ($1, $2, 'member')`, [
    circleId,
    id,
  ])
  return id
}

describe('F2: somebody who was taken out can go on speaking to the circle', () => {
  let arjun: Someone
  let ravi: Someone
  let circle: { id: never }
  beforeEach(async () => {
    arjun = await newPerson(world, 'Arjun')
    circle = must(await startAlone(arjun.call, 'Raman family')) as never
    ravi = await relativeIn(world, circle, 'Ravi')
  })

  it('by correcting a post that is still there', async () => {
    const postId = await writes(ravi.call, 'Happy Pongal', [circle])
    must(await removeMember(arjun.call, circle, ravi.id))
    await changePost(ravi.call, postId, { text: 'You will all be sorry' })
    expect.soft(JSON.stringify(await seeCircleTimeline(arjun.call, circle))).not.toContain('You will all be sorry')
  })

  it('or by putting new words and new pictures in a memory', async () => {
    const memory = must(await createMemory(ravi.call, { title: 'Pongal', circleIds: [circle.id] }))
    must(await removeMember(arjun.call, circle, ravi.id))
    const id = await sends(world, ravi.call, jpeg(), { contentType: 'image/jpeg' })
    await changeMemory(ravi.call, memory.id, { title: 'You will all be sorry', things: [{ kind: 'media', id }] })
    expect.soft(JSON.stringify(await seeCircleMemories(arjun.call, circle))).not.toContain('sorry')
    const seen = await seeMemory(arjun.call, memory.id)
    expect.soft(seen.ok ? seen.data.things : []).toEqual([])
    expect.soft((await seeMedia(arjun.call, id)).ok).toBe(false)
  })
})

describe('F3: a private link outlives whoever made it', () => {
  async function meeraAsksAppa() {
    const { arjun, circle } = await arjunStartsACircle(world)
    const meera = await relativeIn(world, circle, 'Meera')
    must(await setRole(arjun, circle, meera.id, 'core'))
    const question = { circleId: circle.id, tellerId: appaIn(circle), question: QUESTION, withoutJoining: true }
    return { arjun, circle, meera, ...must(await ask(meera.call, question)) }
  }

  it('once she is taken out, nobody can answer as Appa with it', async () => {
    const { arjun, circle, meera, linkUrl } = await meeraAsksAppa()
    must(await removeMember(arjun, circle, meera.id))
    // She has the link herself, and nobody who is left can cancel it.
    const holder = world.browser(linkUrl)
    expect.soft(await holder('seeQuestion', {})).toEqual(UNUSABLE)
  })

  it('nor once she no longer runs the circle, which making such a link needs', async () => {
    const { arjun, circle, meera, linkUrl } = await meeraAsksAppa()
    must(await setRole(arjun, circle, meera.id, 'member'))
    expect.soft(await world.browser(linkUrl)('seeQuestion', {})).toEqual(UNUSABLE)
  })

  it('nor say yes to AI for him, nor use up the one story he can tell without joining', async () => {
    const { arjun, circle, meera, linkUrl } = await meeraAsksAppa()
    const question = { circleId: circle.id, tellerId: appaIn(circle), question: QUESTION, withoutJoining: true }
    const arjuns = must(await ask(arjun, question))
    must(await removeMember(arjun, circle, meera.id))
    await appaAnswers(world, linkUrl, true).catch(() => undefined)
    const { rows } = await world.db.query('select granted from consent where person_id = $1', [appaIn(circle)])
    expect.soft(rows).toEqual([])
    expect.soft((await world.browser(arjuns.linkUrl)('seeQuestion', {})).ok).toBe(true)
  })
})

describe('F4: what was checked is not checked again when it is written', () => {
  const FINDS_RECORDING = /from media where id = \$1 and owner_id = \$2/

  async function aRecording(call: Someone['call']) {
    const id = await sends(world, call, VOICES['audio/wav']?.() ?? new Uint8Array(), {
      kind: 'voice',
      contentType: 'audio/wav',
    })
    return { kind: 'audio' as const, audioId: id as never }
  }

  async function threeOfThem() {
    const arjun = await newPerson(world, 'Arjun')
    const circle = must(await startAlone(arjun.call, 'Raman family'))
    return {
      arjun,
      circle,
      meera: await relativeIn(world, circle, 'Meera'),
      ravi: await relativeIn(world, circle, 'Ravi'),
    }
  }

  it('a question from somebody who was just taken out reaches nobody', async () => {
    const { arjun, circle, meera, ravi } = await threeOfThem()
    const question = await aRecording(ravi.call)
    meanwhile(FINDS_RECORDING, async () => must(await removeMember(arjun.call, circle, ravi.id)))
    await ask(ravi.call, { circleId: circle.id, tellerId: meera.id, question, withoutJoining: false })
    expect.soft(must(await meera.call('seeNews', {})).items).toEqual([])
  })

  it('nor does a reply', async () => {
    const { arjun, circle, meera, ravi } = await threeOfThem()
    const { thread } = must(
      await ask(meera.call, { circleId: circle.id, tellerId: ravi.id, question: QUESTION, withoutJoining: false }),
    )
    const said = await aRecording(ravi.call)
    meanwhile(FINDS_RECORDING, async () => must(await removeMember(arjun.call, circle, ravi.id)))
    await ravi.call('reply', { threadId: thread.id, said })
    expect.soft(must(await meera.call('seeNews', {})).items).toEqual([])
  })

  it('a link that was cancelled before the answer is written takes no answer', async () => {
    const { arjun, circle } = await arjunStartsACircle(world)
    const question = { circleId: circle.id, tellerId: appaIn(circle), question: QUESTION, withoutJoining: true }
    const { thread, linkUrl } = must(await ask(arjun, question))
    const holder = world.browser(linkUrl)
    const { audioId, uploadUrl } = must(await holder('startAnswerUpload', { contentType: 'audio/webm' }))
    world.upload(uploadUrl)
    meanwhile(FINDS_RECORDING, async () => must(await arjun('cancelLink', { threadId: thread.id })))
    const answered = await holder('answer', { audioId, aiAllowed: true })
    expect.soft(answered).toEqual(UNUSABLE)
  })
})

describe('F5: a file’s owner may open it although the story it is in is closed to them', () => {
  it('whoever took Appa’s place can’t play what he told Meera', async () => {
    const family = await beforeAppaJoins(world)
    const appa = await joinsAsAppa(world, family)
    expect.soft(await appa.call('play', { turnId: family.storyId })).toEqual(NOT_FOUND)
    // The id that the page got when he recorded it, on whatever phone that was.
    const { rows } = await world.db.query<{ id: string }>(
      'select media.id from media join turn on turn.audio_path = media.path where turn.id = $1',
      [family.storyId],
    )
    const recording = rows[0]?.id ?? ''
    expect.soft(recording).not.toBe('')
    const heard = (await seeMedia(appa.call, recording)).ok ? await opens(world, appa.call, recording) : null
    expect.soft(heard).toBeNull()
  })
})

describe('F6: a number that is too big for the database', () => {
  it('is refused, and isn’t a fault of ours', async () => {
    const { arjun, storyId } = await aFamily(world)
    const answer = await answerTo(world, arjun, 'directShow', { turnId: storyId, status: 'off', keepScenes: [1e12] })
    expect.soft(answer.status).toBe(400)
    const word = await answerTo(world, arjun, 'keepWord', { turnId: storyId, word: 1e12 })
    expect.soft(word.status).toBeLessThan(500)
  })
})

describe('F7: an id in capitals is the same id for the database, and another one for the code', () => {
  it('nobody can say of themselves who they are, however they write it', async () => {
    const family = await beforeAppaJoins(world)
    const appa = await joinsAsAppa(world, family)
    expect
      .soft(await saysIsThem(appa.call, family.circle, appa.id, true))
      .toEqual({ ok: false, error: 'invalid_request' })
    expect.soft(await saysIsThem(appa.call, family.circle, appa.id.toUpperCase(), true)).toEqual({
      ok: false,
      error: 'invalid_request',
    })
  })

  it('a refused change to a lent voice changes nothing', async () => {
    const arjun = await newPerson(world, 'Arjun')
    const circle = must(await startAlone(arjun.call, 'Raman family'))
    const mediaId = await lends(world, arjun.call, [circle])
    const again = await lendVoice(arjun.call, mediaId, [{ id: circle.id.toUpperCase() } as never])
    const { voice } = must(await seeVoice(arjun.call))
    // Either it worked and is lent there, or it was refused and is lent there as before.
    expect.soft({ ok: again.ok, circles: voice?.circles.map(({ id }) => id) }).toMatchObject({ circles: [circle.id] })
  })
})
