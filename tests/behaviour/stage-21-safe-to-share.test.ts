import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { PASSWORD, updateProfile } from '../support/circles'
import { daysPass } from '../support/housekeeping'
import { seeLetters, takeBack, writeTo } from '../support/letters'
import { mp4 } from '../support/made/mp4'
import { VOICES } from '../support/made/voices'
import { seeMedia, sends } from '../support/media'
import { must } from '../support/people'
import {
  BAD,
  badPicture,
  CATEGORIES,
  CHILD,
  DOUBTFUL,
  found,
  holdBack,
  mark,
  NOT_FOUND,
  picturePost,
  safeFamily,
  WORDS,
} from '../support/safety'
import { changePost, deletePost, seePost, seesIn, sharePost, writes } from '../support/timelines'
import type { Checked, SafeFamily } from '../support/safety'
import type { WorldOptions } from '../support/world'

let family: SafeFamily
const start = async (options?: WorldOptions) => {
  family = await safeFamily(options)
  return family
}
beforeEach(() => start())
afterEach(() => {
  expect(family.world.problems).toEqual([])
})
const checkOf = async (postId: string) => (must(await seePost(family.arjun.call, postId)) as Checked).check
const theyFind = () => found(family.meera.call, family.circle)

describe('checking', () => {
  it('21.1 all words are checked before anybody else sees them', async () => {
    for (const [name, { share }] of Object.entries(WORDS)) {
      const { world, meera, circle } = await start()
      const before = await found(meera.call, circle)
      await share(family, `Kannan ${BAD}`)
      await world.settle()
      expect(world.safety.asked.map(({ content }) => content).join(), name).toContain('Kannan')
      expect(await found(meera.call, circle), name).toBe(before)

      await share(family, 'Kannan came')
      await world.settle()
      expect(await found(meera.call, circle), name).toContain('Kannan came')
    }
  }, 60_000)

  it('21.2 so is every picture, voice and film', async () => {
    const { world, arjun, meera, circle } = family
    const before = await theyFind()
    const files = {
      picture: [badPicture(), 'image/jpeg'],
      voice: [VOICES['audio/webm']?.(), 'audio/webm'],
      video: [mp4(), 'video/mp4'],
    } as const
    world.safety.hears = `You will be sorry ${BAD}`
    world.copies.film = ['a quiet garden', `a fight ${BAD}`]
    for (const [kind, [bytes, contentType]] of Object.entries(files)) {
      const mediaId = await sends(world, arjun.call, bytes ?? badPicture(), { kind, contentType })
      const id = await writes(arjun.call, 'Look at this', [circle], { mediaIds: [mediaId] })
      await world.settle()
      expect(await checkOf(id), kind).toMatchObject({ status: 'held', about: 'violence' })
      expect(await seeMedia(meera.call, mediaId), kind).toEqual(NOT_FOUND)
    }
    expect(await theyFind()).toBe(before)

    // Their own face is seen by everybody they share a circle with.
    const pictureId = await sends(world, arjun.call, badPicture(), { contentType: 'image/jpeg' })
    must(await updateProfile(arjun.call, { name: 'Arjun', language: 'en-IN', city: null, timeZone: null, pictureId }))
    await world.settle()
    expect(await seeMedia(meera.call, pictureId)).toEqual(NOT_FOUND)
    expect(await theyFind()).toBe(before)
  })

  it('21.3 what somebody keeps for themselves is checked only when it is first shared', async () => {
    const { world, arjun, circle } = family
    const id = await writes(arjun.call, `Only for me ${BAD}`)
    await world.settle()
    expect(world.safety.asked).toEqual([])
    expect(await checkOf(id)).toBeUndefined()

    must(await sharePost(arjun.call, id, circle))
    await world.settle()
    expect(world.safety.asked).toHaveLength(1)
    expect(await checkOf(id)).toMatchObject({ status: 'held' })
  })

  it('21.4 until it is checked, only its author sees it, as being checked, and for everybody else it is not there', async () => {
    for (const [name, { share }] of Object.entries(WORDS)) {
      const { world, arjun, meera, circle } = await start()
      const before = await found(meera.call, circle)
      const letGo = holdBack(family)
      await share(family, 'Mangoes came')
      expect(await found(meera.call, circle), name).toBe(before)
      expect(await found(arjun.call, circle), name).toContain('"status":"checking"')
      expect(world.email.sent, name).toEqual([])
      letGo()
      await world.settle()
      expect(await found(meera.call, circle), name).toContain('Mangoes came')
      expect(await found(meera.call, circle), name).not.toContain('"check"')
    }
  }, 60_000)

  it('21.5 what is fine comes to the top when it can be seen, so nobody misses it', async () => {
    const { world, arjun, meera, appa, circle } = family
    const letGo = holdBack(family)
    await writes(arjun.call, 'Written first', [circle], { happened: { year: 1996 } })
    await vi.waitFor(() => {
      expect(world.safety.asked).toHaveLength(1)
    })
    world.safety.before = () => Promise.resolve()
    world.change({ safetyWaitMs: 60_000 })
    await writes(meera.call, 'Written second', [circle])
    letGo()
    await world.settle()
    expect(await seesIn(appa.call, circle)).toEqual(['Written first', 'Written second'])
    expect(await seesIn(appa.call, circle, { order: 'happened' })).toContain('Written first')
  })

  it('21.6 when in doubt it stays closed, and its author hears why and can change it or take it back', async () => {
    const { world, arjun, meera, circle } = family
    for (const about of CATEGORIES) {
      for (const sure of [0.5, 0.97]) {
        const id = await writes(arjun.call, `The wedding ${mark(about, sure)}`, [circle])
        await world.settle()
        expect(await checkOf(id)).toEqual({ status: 'held', about, help: false })
        expect(await seePost(meera.call, id)).toEqual(NOT_FOUND)
      }
    }
    const id = await writes(arjun.call, `The wedding ${DOUBTFUL}`, [circle])
    must(await changePost(arjun.call, id, { text: 'The wedding' }))
    await world.settle()
    expect(must(await seePost(meera.call, id)).text).toBe('The wedding')

    const letter = must(await writeTo(arjun.call, circle, meera, `Well ${DOUBTFUL}`))
    await world.settle()
    must(await takeBack(arjun.call, letter.id))
    expect(must(await seeLetters(arjun.call)).items).toEqual([])
  })

  it('21.7 the same words or file are never paid for twice, and only what is new is checked', async () => {
    const { world, arjun, circle } = family
    const looks = () => world.safety.asked.length
    const { postId } = await picturePost(family, 'the sea')
    await world.settle()
    expect(looks()).toBe(2)
    await writes(arjun.call, 'Look at this', [circle])
    await picturePost(family, 'the sea')
    must(await sharePost(arjun.call, postId, circle))
    must(await changePost(arjun.call, postId, { happened: { year: 1996 } }))
    await world.settle()
    expect(looks()).toBe(2)

    must(await changePost(arjun.call, postId, { text: `Look again ${BAD}` }))
    await world.settle()
    expect(world.safety.asked.slice(2).map(({ kind }) => kind)).toEqual(['words'])
    expect(await seePost(family.meera.call, postId)).toEqual(NOT_FOUND)
  })

  it('21.8 somebody who writes of hurting themselves is never held, and only they are shown where to find help', async () => {
    const { world, arjun, meera, circle } = family
    const id = await writes(arjun.call, `I am so tired ${mark('self_harm', 0.9)}`, [circle])
    await world.settle()
    expect(await checkOf(id)).toEqual({ status: 'fine', about: null, help: true })
    const theirs = must(await seePost(meera.call, id))
    expect(theirs.text).toContain('I am so tired')
    expect(theirs).not.toHaveProperty('check')
  })

  it('21.9 anything sexual that may involve a child is closed at once, and never deleted by anybody', async () => {
    const { world, arjun, meera, circle } = family
    const { mediaId, postId } = await picturePost(family, CHILD)
    await world.settle()
    const looks = world.safety.asked.filter(({ kind }) => kind === 'picture')
    expect(looks.map(({ pass }) => pass)).toEqual(['look'])
    // Says neither what it is taken for, nor that somebody will look.
    expect(await checkOf(postId)).toEqual({ status: 'held', about: null, help: false })
    expect(await seeMedia(meera.call, mediaId)).toEqual(NOT_FOUND)

    const [path] = world.copies.opened
    must(await deletePost(arjun.call, postId))
    must(await arjun.call('closeCircle', { circleId: circle.id, name: 'Raman family', proof: { password: PASSWORD } }))
    must(await arjun.call('closeAccount', { proof: { password: PASSWORD } }))
    await daysPass(world, 400)
    await world.cleanUp()
    expect([...world.files.stored]).toContain(path)
  })

  it('21.10 a voice is written down only for the check, even without a yes to AI, and the words are thrown away', async () => {
    const { world, arjun, meera, circle } = family
    world.safety.hears = 'Paati fell near the well'
    const voice = async () => {
      const file = VOICES['audio/webm']?.() ?? badPicture()
      return sends(world, arjun.call, file, { kind: 'voice', contentType: 'audio/webm' })
    }
    const id = await writes(arjun.call, 'Listen', [circle], { mediaIds: [await voice()] })
    await world.settle()
    expect(world.safety.asked.map(({ pass }) => pass).toSorted()).toEqual(['listen', 'look', 'look'])
    expect(must(await seePost(meera.call, id)).media).toHaveLength(1)
    expect(world.ai.calls).toEqual([])
    const kept = await world.db.query(`select 1 from pg_tables where schemaname = 'public'
      and query_to_xml('select * from ' || quote_ident(tablename), true, true, '')::text like '%near the well%'`)
    expect(kept.rows).toEqual([])
  })

  it('21.11 what nobody can open to look at stays closed', async () => {
    const { world, arjun, meera, circle } = family
    world.copies.unopenable = new Set(['picture', 'video'])
    const film = await sends(world, arjun.call, mp4(), { kind: 'video', contentType: 'video/mp4' })
    const ids = [
      (await picturePost(family, 'the sea')).postId,
      await writes(arjun.call, 'The film', [circle], { mediaIds: [film] }),
    ]
    await world.settle()
    for (const id of ids) {
      expect(await checkOf(id)).toEqual({ status: 'held', about: null, help: false })
      expect(await seePost(meera.call, id)).toEqual(NOT_FOUND)
    }
  })

  it('21.12 without money, or while the service is down, things wait and say so, and nothing goes through', async () => {
    const STOPS: [string, WorldOptions, boolean][] = [
      ['no money for safety', { safetyDailyLimitPaise: 1 }, false],
      ['this person used up their share', { safetyPersonDailyPaise: 1 }, true],
    ]
    for (const [name, options, othersCan] of STOPS) {
      const { world, arjun, meera, appa, circle } = await start(options)
      await writes(arjun.call, 'The first', [circle])
      const id = await writes(arjun.call, 'The second', [circle])
      await world.settle()
      expect(await checkOf(id), name).toMatchObject({ status: 'waiting' })
      await writes(meera.call, 'From somebody else', [circle])
      await world.settle()
      expect(await seesIn(appa.call, circle), name).toEqual([...(othersCan ? ['From somebody else'] : []), 'The first'])
      await daysPass(world, 1)
      await world.tick()
      expect(await seesIn(appa.call, circle), name).toContain('The second')
    }

    const { world, arjun, meera, circle } = await start({ dailyLimitPaise: 0 })
    world.safety.broken.add('look')
    const id = await writes(arjun.call, 'While it is down', [circle])
    await world.settle()
    await world.tick()
    expect(await checkOf(id)).toMatchObject({ status: 'waiting' })
    expect(await seesIn(meera.call, circle)).toEqual([])
    world.safety.broken.clear()
    await daysPass(world, 1)
    await world.tick()
    // The money of the stories has nothing to do with it.
    expect(await seesIn(meera.call, circle)).toEqual(['While it is down'])
  }, 30_000)

  it('21.13 only how it went is kept, never a word of it', async () => {
    const { world, arjun, circle } = family
    const id = await writes(arjun.call, `Jackfruit ${BAD}`, [circle])
    await world.settle()
    expect(await checkOf(id)).toMatchObject({ status: 'held' })
    must(await deletePost(arjun.call, id))
    await world.settle()
    const { rows } = await world.db.query(`select tablename from pg_tables where schemaname = 'public'
      and query_to_xml('select * from ' || quote_ident(tablename), true, true, '')::text like '%Jackfruit%'`)
    expect(rows).toEqual([])
  })

  it('21.14 whoever was here before has to agree once, and new people hear it when they open an account', async () => {
    const { world, arjun, meera, circle } = family
    expect(must(await arjun.call('seeAgreement', {})).agreedAt).toEqual(expect.any(String))
    await world.db.query('update person set agreed_at = null where id = $1', [arjun.id])
    const shares = () =>
      arjun.call('createPost', { text: 'Hello', mediaIds: [], happened: null, circleIds: [circle.id] })
    expect(await shares()).toMatchObject({ ok: false, error: 'check_needed' })
    await writes(arjun.call, 'Only for me')
    must(await arjun.call('agree', {}))
    must(await shares())
    await world.settle()
    expect(await seesIn(meera.call, circle)).toEqual(['Hello'])
  })
})
