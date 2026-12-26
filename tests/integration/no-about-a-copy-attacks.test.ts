import { expect, it, vi } from 'vitest'
import { newPerson } from '../support/circles'
import { sends } from '../support/media'
import { must } from '../support/people'
import { badPicture, CHILD, decide, safeFamily, seeCase, startAdmin } from '../support/safety'
import { strangersTo } from '../support/strangers'
import { changePost, writes } from '../support/timelines'

/** SPEC 22.13: a yes to a case that was asked about before a no ends nothing of it, also not for a copy of the picture. */
vi.setConfig({ testTimeout: 90_000, hookTimeout: 60_000 })

it.each(['the same upload', 'another upload of it'] as const)(
  'a picture stays closed elsewhere when an older yes is said once more: %s',
  async (which) => {
    const { world, arjun, circle } = await safeFamily({
      safetyPersonDailyPaise: 1e6,
      safetyDailyLimitPaise: 1e7,
    })
    const admin = await newPerson(world, 'Kavya')
    world.change({ admins: [admin.id] })
    must(await startAdmin(admin.call))
    const settles = async () => {
      for (let once = 0; once < 3; once += 1) {
        await world.settle()
        await world.tick()
      }
      await world.settle()
    }
    const picture = () => sends(world, arjun.call, badPicture('flowers'), { contentType: 'image/jpeg' })
    const isOpen = async (id: string) =>
      (await world.db.query(`select 1 from safety_check where thing_id = $1 and status = 'fine'`, [id])).rows.length > 0
    const lastCase = async (id: string) => {
      const { rows } = await world.db.query<{ id: string }>(
        'select id from admin_case where thing_id = $1 order by opened_at desc limit 1',
        [id],
      )
      return rows[0]?.id ?? ''
    }
    const answers = async (caseId: string, says: 'open' | 'closed') => {
      must(await seeCase(admin.call, caseId))
      must(await decide(admin.call, caseId, says))
      await settles()
    }
    const first = await picture()
    const second = which === 'the same upload' ? first : await picture()
    const copy = await (await strangersTo({ world })).share('flowers')
    const id = await writes(arjun.call, `One ${CHILD}`, [circle], { mediaIds: [first] })
    await settles()
    const one = await lastCase(id)
    await answers(one, 'open')
    must(await changePost(arjun.call, id, { text: `Two ${CHILD}`, mediaIds: [second] }))
    await settles()
    const two = await lastCase(id)
    expect(two).not.toBe(one)
    await answers(two, 'open')
    expect(await isOpen(copy)).toBe(true)
    await answers(one, 'closed')
    expect([await isOpen(id), await isOpen(copy)]).toEqual([false, false])
    await answers(two, 'open')
    expect([await isOpen(id), await isOpen(copy)]).toEqual([false, false])
    await answers(one, 'open')
    expect([await isOpen(id), await isOpen(copy)]).toEqual([true, true])
  },
)
