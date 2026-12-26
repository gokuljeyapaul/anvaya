import type { Circle, Output } from '@anvaya/shared'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Call, Result } from '../../web/src/api/client'
import { newPerson, send } from '../support/circles'
import { closeAccount, closeCircle } from '../support/closing'
import { clearsAll, daysPass, everything } from '../support/housekeeping'
import { allowAi, draftWorld, showsPage, startDraft, WRITTEN } from '../support/letter-drafts'
import { sendLetter, takeBack } from '../support/letters'
import { jpeg } from '../support/made/jpeg'
import { WEBM } from '../support/made/voices'
import { sends } from '../support/media'
import { createMemory, deleteMemory, put } from '../support/memories'
import { appaAnswers, appaIn, ARJUN, arjunStartsACircle, must, QUESTION } from '../support/people'
import { answerTo } from '../support/requests'
import { createPost, deletePost, seePosts } from '../support/timelines'
import { createWorld } from '../support/world'
import type { World } from '../support/world'

const ID = '11111111-1111-4111-8111-111111111111'
const NOT_FOUND = { ok: false, error: 'not_found' }
const ALREADY = { ok: false, error: 'already_sent' }

let world: World
let arjun: Call
let circle: Circle
beforeEach(async () => {
  world = await createWorld()
  ;({ arjun, circle } = await arjunStartsACircle(world))
})
afterEach(() => {
  expect(world.problems).toEqual([])
})

const countOf = async (table: string) => (await world.db.query(`select 1 from ${table}`)).rows.length
const asks = (more: object = {}) =>
  send<Output<'ask'>>(arjun, 'ask', {
    ...{ circleId: circle.id, tellerId: appaIn(circle), question: QUESTION, withoutJoining: true, sendId: ID },
    ...more,
  })
const shares = (more: object = {}) =>
  createPost(arjun, { text: 'Mangoes!', circleIds: [circle.id], sendId: ID, ...more })
const writes = (more: object = {}) =>
  sendLetter(arjun, circle, { to: 'everyone', text: 'Dear all', ...{ sendId: ID }, ...more })
const gathers = (more: object = {}) => createMemory(arjun, { title: 'Summer', sendId: ID, ...more })
const showsPicture = () => sends(world, arjun, jpeg(), { contentType: 'image/jpeg' })

describe('the phone lost the answer, and sends it again', () => {
  it.each([
    ['createPost', () => ({ text: 'Hi', mediaIds: [], happened: null, circleIds: [circle.id] })],
    ['createMemory', () => ({ title: 'Hi', text: null, happened: null, things: [], circleIds: [circle.id] })],
    ['sendLetter', () => ({ circleId: circle.id, to: 'everyone', text: 'Hi', mediaIds: [], sendAs: 'now' })],
    ['ask', () => ({ circleId: circle.id, tellerId: appaIn(circle), question: QUESTION, withoutJoining: true })],
    ['startCircle', () => ({ name: 'Another' })],
  ])('%s gives back the first with 200, and changes nothing more', async (name, input) => {
    const once = async () => answerTo(world, arjun, name, { ...input(), sendId: ID })
    const first = await once()
    expect(first.status).toBe(201)
    await world.settle()
    const [before, mails] = [await everything(world), world.email.sent.length]
    const again = await once()
    expect(again.status, await again.clone().text()).toBe(200)
    expect(again.headers.has('location')).toBe(false)
    const [one, other] = [await first.json(), await again.json()] as { id?: string; thread?: { id: string } }[]
    expect(other?.id).toBe(one?.id)
    expect(other?.thread?.id).toBe(one?.thread?.id)
    await world.settle()
    expect([await everything(world), world.email.sent.length]).toEqual([before, mails])
  })

  it('without an id, or with another, it is a new thing as before', async () => {
    await shares({ sendId: undefined })
    await shares({ sendId: undefined })
    await shares()
    await shares({ sendId: ID.replaceAll('1', '2') })
    expect(must(await seePosts(arjun)).items).toHaveLength(4)
  })

  it('its files are used by then, and that is no reason to refuse', async () => {
    const picture = await showsPicture()
    const post = must(await shares({ mediaIds: [picture] }))
    expect(must(await shares({ mediaIds: [picture] })).id).toBe(post.id)
    const kept = { things: [put('media', await showsPicture())], sendId: ID.replaceAll('1', '3') }
    expect(must(await gathers(kept)).id).toBe(must(await gathers(kept)).id)
  })

  it('nor is a recording', async () => {
    const { audioId, uploadUrl } = must(await arjun('startUpload', WEBM))
    world.upload(uploadUrl)
    const question = { kind: 'audio', audioId }
    expect(must(await asks({ question })).thread.id).toBe(must(await asks({ question })).thread.id)
    expect(await countOf('thread')).toBe(1)
  })

  it('nor is a draft', async () => {
    world = await draftWorld()
    const { call } = await newPerson(world, 'Meera')
    await allowAi(call)
    const { id: draftId } = must(await startDraft(call, [await showsPage(world, call)]))
    await world.settle()
    const once = () => createPost(call, { text: WRITTEN, draftId, sendId: ID })
    expect(must(await once()).id).toBe(must(await once()).id)
  })

  it('an id belongs to one person, so another can have the same', async () => {
    const { call } = await newPerson(world, 'Meera')
    must(await shares())
    must(await createPost(call, { text: 'My own', sendId: ID }))
    expect(must(await seePosts(call)).items).toMatchObject([{ text: 'My own' }])
  })
})

describe('a question by private link', () => {
  it('has the same link again, which opens, and is written down nowhere', async () => {
    const first = must(await asks())
    const again = must(await asks())
    expect([again.linkUrl, again.expiresAt]).toEqual([first.linkUrl, first.expiresAt])
    expect(first.expiresAt).not.toBeNull()
    must(await world.browser(again.linkUrl)('seeQuestion', {}))
    expect(await countOf('link')).toBe(1)
    const token = new URL(first.linkUrl).hash.slice(1)
    expect(JSON.stringify(await everything(world))).not.toContain(token)
  })

  it('comes back also on a day when no more links can be made, and once he has answered', async () => {
    const first = must(await asks())
    for (let i = 0; i < 9; i += 1) must(await asks({ sendId: undefined }))
    expect(await asks({ sendId: undefined })).toEqual({ ok: false, error: 'too_many_tries' })
    expect(must(await asks()).thread.id).toBe(first.thread.id)
    await appaAnswers(world, first.linkUrl)
    expect(must(await asks()).linkUrl).toBe(first.linkUrl)
  })

  it('without a link says so again', async () => {
    const first = must(await asks({ withoutJoining: false }))
    expect(must(await asks({ withoutJoining: false }))).toMatchObject({ linkUrl: first.linkUrl, expiresAt: null })
  })
})

describe('the same id is never something else', () => {
  it.each<[string, () => Promise<Result<unknown>>]>([
    ['other words', () => shares({ text: 'Bananas!' })],
    ['other circles', () => shares({ circleIds: [] })],
    ['a letter', () => writes()],
    ['a question', () => asks()],
    ['a memory', () => gathers()],
  ])('%s: refused, and nothing is made', async (_what, other) => {
    must(await shares())
    const before = await everything(world)
    expect(await other()).toEqual(ALREADY)
    expect(await everything(world)).toEqual(before)
  })
})

describe('once it is gone', () => {
  it.each<[string, () => Promise<Result<unknown>>, (made: string) => Promise<unknown>]>([
    ['a post', () => shares(), async (id) => deletePost(arjun, id)],
    ['a memory', () => gathers(), async (id) => deleteMemory(arjun, id)],
    ['a letter', () => writes({ sendAs: 'post', to: 'everyone' }), async (id) => takeBack(arjun, id)],
  ])('%s that was deleted is not_found, and never made again', async (what, make, remove) => {
    if (what === 'a letter') await livesSomewhere()
    const { id } = must(await make()) as { id: string }
    must((await remove(id)) as Result<unknown>)
    await world.settle()
    expect(await make()).toEqual(NOT_FOUND)
    expect(await make()).toEqual(NOT_FOUND)
    expect([await countOf('post'), await countOf('memory'), await countOf('letter')]).toEqual([0, 0, 0])
  })

  it('a question whose circle was closed is not asked again', async () => {
    must(await asks())
    must(await closeCircle(arjun, circle, circle.name))
    expect(await asks()).toEqual(NOT_FOUND)
    expect(await countOf('thread')).toBe(0)
  })

  const livesSomewhere = () =>
    world.db.query(
      `update person set city_name = case when name = 'Arjun' then 'Pune' else 'Chennai' end, city_country = 'IN',
              time_zone = 'Asia/Kolkata'`,
    )
})

it('what was refused can be sent again with the same id, corrected', async () => {
  expect(await shares({ mediaIds: [ID] })).toEqual({ ok: false, error: 'invalid_request' })
  expect(await countOf('sent_once')).toBe(0)
  must(await shares())
})

describe('what is kept of it', () => {
  it('is nothing that was said, and not even a plain fingerprint of it', async () => {
    must(await shares())
    const { rows } = await world.db.query<Record<string, unknown>>('select * from sent_once')
    expect(rows).toHaveLength(1)
    expect(Object.keys(rows[0] ?? {}).toSorted()).toEqual(['id', 'made_at', 'made_id', 'person_id', 'print', 'send_id'])
    expect(JSON.stringify(rows)).not.toContain('Mangoes')
  })

  it('goes after 30 days, and what was made stays', async () => {
    const { id } = must(await shares())
    await daysPass(world, 29)
    await clearsAll(world)
    expect(must(await shares()).id).toBe(id)
    await daysPass(world, 2)
    await clearsAll(world)
    expect(await countOf('sent_once')).toBe(0)
    expect(await countOf('post')).toBe(1)
  })

  it('goes with the account, also when their question stays for whoever answered it', async () => {
    const { linkUrl } = must(await asks())
    await appaAnswers(world, linkUrl)
    await world.db.query(`update circle_member set role = 'core'`)
    must(await closeAccount(arjun, { password: ARJUN.password }))
    expect(await countOf('sent_once')).toBe(0)
  })
})
