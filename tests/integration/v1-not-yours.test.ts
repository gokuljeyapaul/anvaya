import { expect, it, vi } from 'vitest'
import { createChild, KAVYA } from '../support/children'
import { invite, newPerson, PASSWORD } from '../support/circles'
import { aFamily } from '../support/family'
import { seeInvitations } from '../support/invited'
import { allowAi, showsPage, startDraft } from '../support/letter-drafts'
import { writeToAll } from '../support/letters'
import { createMemory } from '../support/memories'
import { must } from '../support/people'
import { startHelper } from '../support/helper'
import { askFor } from '../support/readings'
import { admin, postOf, report } from '../support/safety'
import { writes } from '../support/timelines'
import { answerTo, everythingIn, expectNowhere, isForAdmins, REQUESTS } from '../support/requests'
import { createWorld } from '../support/world'

vi.setConfig({ testTimeout: 30_000 })

/** Enough to be asked for properly, so that only whose it is can make a difference. */
const SAID: Record<string, object> = {
  closeCircle: { name: 'Raman family', proof: { password: PASSWORD } },
  changeCircle: { name: 'Mine now' },
  changePost: { text: 'Mine now' },
  changeMember: { role: 'member' },
  changeRelationship: { isThem: true },
  invite: { who: { kind: 'new', name: 'Kamala', callName: 'Paati', language: 'ta-IN' } },
  ask: { tellerId: crypto.randomUUID(), question: { kind: 'text', text: 'What was it like?' }, withoutJoining: false },
  reply: { said: { kind: 'text', text: 'And then?' } },
  addSide: { said: { kind: 'text', text: 'And then?' } },
  seeSideHint: { text: 'And then?' },
  handOver: { tellerId: crypto.randomUUID(), withoutJoining: false },
  keepWord: { word: 0 },
  directShow: { status: 'off', keepScenes: [] },
  sendLetter: { to: 'everyone', text: 'Hello', mediaIds: [], sendAs: 'now' },
  readLetterIn: { language: 'ta-IN' },
  seeLetterIn: { language: 'ta-IN' },
  markHeard: { turnId: crypto.randomUUID() },
  finishMedia: { status: 'sent' },
  previewForChild: { title: 'Mine' },
  changeMemory: { title: 'Mine now', text: null, happened: null, things: [], changedAt: '2026-12-30T09:00:00.000Z' },
  sharePost: { mark: 'made-up' },
  shareMemory: { mark: 'made-up' },
  setMyTag: { tag: { words: 'Me' } },
  createChild: KAVYA,
  updateChild: { name: 'Mine', ageBand: '4-6' },
  putOnShelf: { title: 'Mine', mark: 'seen' },
  tellHelper: { turn: { kind: 'tap', pendingId: crypto.randomUUID(), yes: true } },
  lookAtCase: { mayShowAChild: true },
  askWhoItIs: { because: 'police_report' },
  decideCase: { decision: 'open', version: 1 },
  shutDown: { of: 'account', for: 'now' },
  openAgain: { of: 'account' },
  askForReading: { what: { kind: 'tale', taleId: 'the-squirrel' }, language: 'en-IN', voiceOf: null },
}
/** These name what they are about in the body, and that is guarded all the same. */
const IN_BODY: Record<string, string[]> = {
  sendLetter: ['circleId'],
  createChild: ['circleId'],
  openChildView: ['childId'],
  previewForChild: ['childId', 'turnId'],
}
/**
 * A stranger's phone isn't a child's. What a child's phone can't open is in child-in-v1.test.ts. And whoever is asked to
 * be a parent isn't one yet, so that is refused by its handler: see 30.9 and who-am-i-here-attacked.test.ts.
 */
const NOT_FOR_STRANGERS = ['removePasskey', 'seeChildStory', 'becomeParent', 'stepBack']
/** Blocking and reports have checks of their own: 21.17 and 21.18. */
const SAFETY = /\/(blocks|reports)\b/
const isGuarded = ([name, { asks }]: [string, { asks: string }]) =>
  name in IN_BODY || (asks.includes('Id') && !NOT_FOR_STRANGERS.includes(name) && !SAFETY.test(asks))
const guarded = Object.entries(REQUESTS).filter(isGuarded)

it('what isn’t yours looks exactly like what isn’t there, in every byte and header', async () => {
  const world = await createWorld()
  const { arjun, meera, circle, threadId, storyId, postId, pictureId } = await aFamily(world)
  await allowAi(arjun)
  const memory = { title: 'The beach', text: null, happened: null, things: [], circleIds: [circle.id] }
  must(await invite(arjun, circle, 'Diya'))
  await world.settle()
  must(await report(meera.call, postOf(await writes(arjun, 'Look at this', [circle])), 'child_sexual'))
  await admin(world)
  const cases = await world.db.query<{ id: string }>('select id from admin_case')
  const theirs: Record<string, string> = {
    invitationId: must(await seeInvitations(arjun, circle)).items[0]?.id ?? '',
    wordId: must(await arjun('keepWord', { turnId: storyId, word: 0 })).id,
    caseId: cases.rows[0]?.id ?? '',
    circleId: circle.id,
    personId: meera.id,
    threadId,
    turnId: storyId,
    postId,
    mediaId: pictureId,
    letterId: must(await writeToAll(arjun, circle, 'The mangoes came.')).id,
    memoryId: must(await createMemory(arjun, memory)).id,
    readingId: must(await askFor(arjun, circle, { what: { kind: 'story', turnId: storyId }, language: 'ta-IN' })).id,
    childId: must(await createChild(arjun, circle)).id,
    conversationId: must(await startHelper(arjun)).conversationId,
    draftId: must(await startDraft(arjun, [await showsPage(world, arjun)])).id,
  }
  const { call: stranger } = await newPerson(world, 'Somebody')
  for (const [name, { asks }] of guarded) {
    const params = IN_BODY[name] ?? [...asks.matchAll(/:(\w+Id)/g)].map(([, param = '']) => param)
    const askWith = (idOf: (param: string) => string | undefined) =>
      answerTo(world, stranger, name, {
        ...SAID[name],
        ...Object.fromEntries(params.map((param) => [param, idOf(param)])),
      })
    expect(
      params.filter((param) => theirs[param] === undefined),
      name,
    ).toEqual([])
    const [isTheirs, isNowhere] = [await askWith((param) => theirs[param]), await askWith(() => crypto.randomUUID())]
    expect([name, isTheirs.status, isTheirs.headers.has('location')]).toEqual([name, 404, false])
    expect(await everythingIn(isTheirs), name).toEqual(await everythingIn(isNowhere))
    // Of an admin's address, not even that there could be something.
    if (isForAdmins(name)) await expectNowhere(world, stranger, name, { ...SAID[name], caseId: theirs.caseId })
  }
  // And nothing came of it.
  must(await arjun('seeCircle', { circleId: circle.id }))
  expect(world.problems).toEqual([])
})
