import type { EndpointName, RequestInput } from '@anvaya/shared'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Call } from '../../web/src/api/client'
import { createAsk } from '../../web/src/flows/ask'
import { createPosting } from '../../web/src/flows/posting'
import { createNewMemory } from '../../web/src/flows/new-memory'
import { createStartCircle } from '../../web/src/flows/start-circle'
import type { PutFile } from '../../web/src/recording/outbox'
import { newPerson, startAlone } from '../support/circles'
import { fakeMicrophone, fakeSound } from '../support/flows'
import { clearsAll, daysPass } from '../support/housekeeping'
import { jpeg } from '../support/made/jpeg'
import { arjunStartsACircle, must } from '../support/people'
import { deletePost, seePosts } from '../support/timelines'
import { createWorld } from '../support/world'
import type { World } from '../support/world'

/** What a phone does that lost the answer although everything arrived. With the real backend. */
vi.setConfig({ testTimeout: 60_000 })

let world: World
let arjun: Call
let circle: { id: string }
beforeEach(async () => {
  world = await createWorld()
  ;({ arjun, circle } = await arjunStartsACircle(world))
})
afterEach(() => {
  expect(world.problems).toEqual([])
})

/** Everything arrives, but of these the answer is lost, as often as it says. */
function losing(call: Call, name: EndpointName, times = 1) {
  let left = times
  const lossy: Call = async <K extends EndpointName>(asked: K, input: RequestInput<K>) => {
    const answer = await call(asked, input)
    if (asked !== name || left === 0) return answer
    expect(answer).toMatchObject({ ok: true })
    left -= 1
    return { ok: false, error: 'offline' }
  }
  return lossy
}
const countOf = async (table: string) => (await world.db.query(`select 1 from ${table}`)).rows.length
/** With what is really in the file, because Anvaya looks at it. */
const put: PutFile = async (url, file) => {
  world.upload(url, new Uint8Array(await file.arrayBuffer()))
  return true
}
const picture = () => new File([Uint8Array.from(jpeg())], 'mango.jpg', { type: 'image/jpeg' })

async function posting(call: Call) {
  const flow = createPosting({
    ...{ call, put, listen: fakeMicrophone().listen, sound: fakeSound },
    start: { circleId: circle.id },
  })
  await flow.open()
  return flow
}

describe('a post', () => {
  it('with a picture that takes a moment to clean goes at the first press', async () => {
    world.files.beforeWriting = () => new Promise((resolve) => setTimeout(resolve, 1500))
    const flow = await posting(arjun)
    flow.add([picture()], 'picture')
    await flow.send()
    flow.close()
    expect(flow.now()).toMatchObject({ show: 'shared' })
    expect(must(await seePosts(arjun)).items).toMatchObject([{ media: [{ status: 'ready' }] }])
  })

  it('closed after the answer was lost is there when they come back, and what they write then is a new one', async () => {
    const before = await posting(losing(arjun, 'createPost'))
    before.write('Mangoes!')
    await before.send()
    before.close()
    // Nothing is kept on the phone, so nobody else who uses it can read it.
    const after = await posting(arjun)
    expect(after.now()).toMatchObject({ show: 'writing', words: '', files: [] })
    expect(must(await seePosts(arjun)).items.map(({ text }) => text)).toEqual(['Mangoes!'])
    after.write('And bananas!')
    await after.send()
    after.close()
    expect(await countOf('post')).toBe(2)
  })

  it('with a picture is there once, however often the answer is lost', async () => {
    const flow = await posting(losing(arjun, 'createPost', 3))
    flow.write('Mangoes!')
    flow.add([picture()], 'picture')
    for (let i = 0; i < 3; i += 1) {
      await flow.send()
      expect(flow.now()).toMatchObject({ show: 'writing', trouble: 'offline', words: 'Mangoes!' })
    }
    await flow.send()
    flow.close()
    const [post] = must(await seePosts(arjun)).items
    expect(flow.now()).toMatchObject({ show: 'shared', things: [{ kind: 'post', id: post?.id }] })
    expect([await countOf('post'), await countOf('media')]).toEqual([1, 1])
  })

  it('whose words were changed after the answer was lost says so, and the first stays as it was', async () => {
    const flow = await posting(losing(arjun, 'createPost'))
    flow.write('Mangoes!')
    await flow.send()
    flow.write('Bananas!')
    await flow.send()
    expect(flow.now()).toMatchObject({ show: 'writing', trouble: 'already_sent', words: 'Bananas!' })
    // Back to what it was, it is the one that arrived.
    flow.write('Mangoes!')
    await flow.send()
    expect(flow.now()).toMatchObject({ show: 'shared' })
    flow.close()
    expect(must(await seePosts(arjun)).items.map(({ text }) => text)).toEqual(['Mangoes!'])
  })

  it('that they turn into a letter after the answer was lost doesn’t go twice', async () => {
    const flow = await posting(losing(arjun, 'createPost'))
    flow.write('Mangoes!')
    await flow.send()
    flow.when({ is: 'day', day: new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10) })
    await flow.send()
    expect(flow.now()).toMatchObject({ show: 'writing', trouble: 'already_sent' })
    flow.close()
    expect([await countOf('post'), await countOf('letter')]).toEqual([1, 0])
  })

  it('that was deleted on another phone meanwhile isn’t made again', async () => {
    const flow = await posting(losing(arjun, 'createPost'))
    flow.write('Mangoes!')
    await flow.send()
    must(await deletePost(arjun, must(await seePosts(arjun)).items[0]?.id ?? ''))
    await flow.send()
    expect(flow.now()).toMatchObject({ show: 'writing', trouble: 'not_found' })
    flow.close()
    expect(await countOf('post')).toBe(0)
  })

  it('written in two tabs is two posts, because they pressed it in both', async () => {
    const tabs = [await posting(losing(arjun, 'createPost')), await posting(arjun)]
    for (const tab of tabs) {
      tab.write('Mangoes!')
      await tab.send()
    }
    await tabs[0]?.send()
    for (const tab of tabs) {
      expect(tab.now()).toMatchObject({ show: 'shared' })
      tab.close()
    }
    expect(await countOf('post')).toBe(2)
  })

  it('pressed again within 30 days is one, and only after that a second', async () => {
    const flow = await posting(losing(arjun, 'createPost', 2))
    flow.write('Mangoes!')
    await flow.send()
    await daysPass(world, 29)
    await clearsAll(world)
    await flow.send()
    expect(await countOf('post')).toBe(1)
    await daysPass(world, 2)
    await clearsAll(world)
    await flow.send()
    expect(await countOf('post')).toBe(2)
    flow.close()
  })
})

it('a letter to two circles goes to each once, when the answer to the second is lost', async () => {
  const cousins = must(await startAlone(arjun, 'Cousins'))
  // Somebody has to be there to read it.
  await world.db.query(
    `with paati as (insert into person (name, language) values ('Paati', 'ta-IN') returning id)
     insert into circle_member (circle_id, person_id, role) select $1, id, 'member' from paati`,
    [cousins.id],
  )
  let sent = 0
  const second: Call = async <K extends EndpointName>(name: K, input: RequestInput<K>) => {
    const answer = await arjun(name, input)
    if (name === 'sendLetter') sent += 1
    return name === 'sendLetter' && sent === 2 ? { ok: false, error: 'offline' } : answer
  }
  const flow = await posting(second)
  flow.write('Come home for Pongal')
  flow.choose(cousins.id)
  flow.when({ is: 'day', day: new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10) })
  await flow.send()
  expect(flow.now()).toMatchObject({ trouble: 'offline', sentTo: [circle.id] })
  await flow.send()
  expect(flow.now()).toMatchObject({ show: 'shared', things: [{ kind: 'letter' }, { kind: 'letter' }] })
  flow.close()
  expect(await countOf('letter')).toBe(2)
})

describe('a question', () => {
  const asking = async (call: Call) => {
    const flow = createAsk({ call, put: world.put, listen: fakeMicrophone().listen, sound: fakeSound })
    await flow.open()
    const now = flow.now()
    if (now.show !== 'question') throw new Error(`Asking shows ${now.show}`)
    flow.choose(now.people.find(({ name }) => name === 'Appa') ?? null)
    return flow
  }

  it('that was spoken is asked once, and its private link opens', async () => {
    const flow = await asking(losing(arjun, 'ask', 2))
    await flow.record()
    await new Promise((resolve) => setTimeout(resolve, 1100))
    await flow.stop()
    for (let i = 0; i < 3; i += 1) await flow.send()
    const sent = flow.now()
    flow.close()
    if (sent.show !== 'sent') throw new Error(`It shows ${JSON.stringify(sent)}`)
    expect(sent.reach).toBe('link')
    await world.settle()
    must(await world.browser(sent.linkUrl)('seeQuestion', {}))
    expect([await countOf('thread'), await countOf('link')]).toEqual([1, 1])
  })

  it('with other words after the answer was lost says that the first arrived', async () => {
    const flow = await asking(losing(arjun, 'ask'))
    flow.write('Did you cry?')
    await flow.send()
    flow.write('Did you laugh?')
    await flow.send()
    expect(flow.now()).toMatchObject({ show: 'question', trouble: 'already_sent', words: 'Did you laugh?' })
    flow.close()
    expect(await countOf('thread')).toBe(1)
  })
})

describe('starting a circle', () => {
  it('is one circle, and with another name it says that it was started', async () => {
    const { call } = await newPerson(world, 'Meera')
    const flow = createStartCircle(losing(call, 'startCircle'))
    await flow.start('Pillais')
    expect(flow.now()).toMatchObject({ show: 'form', trouble: 'offline' })
    await flow.start('Nairs')
    expect(flow.now()).toMatchObject({ show: 'form', trouble: 'already_sent' })
    await flow.start('Pillais')
    expect(flow.now()).toMatchObject({ show: 'started' })
    expect(must(await call('seeCircles', {})).items).toHaveLength(1)
  })
})

it('a memory with a picture is kept once, and other words say that the first is there', async () => {
  const flow = createNewMemory({ call: losing(arjun, 'createMemory'), put })
  flow.call('Mango summer')
  flow.add([picture()])
  await flow.keep()
  expect(flow.now()).toMatchObject({ show: 'writing', trouble: 'offline', title: 'Mango summer' })
  flow.call('Banana summer')
  await flow.keep()
  expect(flow.now()).toMatchObject({ show: 'writing', trouble: 'already_sent' })
  flow.call('Mango summer')
  await flow.keep()
  expect(flow.now()).toMatchObject({ show: 'kept' })
  expect([await countOf('memory'), await countOf('media')]).toEqual([1, 1])
})

it('works in a browser that can’t make an id by itself, as at an address without https', async () => {
  const all = crypto
  vi.stubGlobal('crypto', {
    subtle: all.subtle,
    getRandomValues: (into: Uint8Array<ArrayBuffer>) => all.getRandomValues(into),
  })
  try {
    const flow = createStartCircle(losing(arjun, 'startCircle'))
    await flow.start('Cousins')
    vi.unstubAllGlobals()
    await flow.start('Cousins')
    expect(flow.now()).toMatchObject({ show: 'started' })
    expect(must(await arjun('seeCircles', {})).items).toHaveLength(2)
  } finally {
    vi.unstubAllGlobals()
  }
})
