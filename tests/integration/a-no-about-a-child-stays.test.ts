import { beforeEach, expect, it, vi } from 'vitest'
import { newPerson } from '../support/circles'
import type { Someone } from '../support/circles'
import { jpeg } from '../support/made/jpeg'
import { sends } from '../support/media'
import { must } from '../support/people'
import {
  casesOf,
  CHILD,
  decide,
  dispute,
  mark,
  openAgain,
  postOf,
  report,
  safeFamily,
  seeCase,
  shutDown,
  startAdmin,
  takeBackReport,
  takeOrder,
  WAR,
} from '../support/safety'
import type { SafeFamily } from '../support/safety'
import { changePost, sharePost, unsharePost, writes } from '../support/timelines'

/** SPEC 22.13: after an admin's no about a child, only taking back exactly that opens the thing, whatever it says. */
vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 })
/** Fine, until somebody reports it as intimate. */
const HIDDEN = `What the aunt told ${mark('intimate', 0.1)}`
let family: SafeFamily
let admin: Someone
beforeEach(async () => {
  family = await safeFamily({ safetyPersonDailyPaise: 1e6, safetyDailyLimitPaise: 1e7 })
  admin = await newPerson(family.world, 'Kavya')
  family.world.change({ admins: [admin.id] })
  must(await startAdmin(admin.call))
})
const settles = async () => {
  await family.world.settle()
  await family.world.tick()
  await family.world.settle()
}
const isOpen = async (id: string) =>
  (await family.world.db.query(`select 1 from safety_check where thing_id = $1 and status = 'fine'`, [id])).rows
    .length > 0
const changes = async (id: string, text: string) => {
  must(await changePost(family.arjun.call, id, { text }))
  await settles()
}
const caseOf = async (id: string, why: string) => {
  const { rows } = await family.world.db.query<{ id: string }>(
    'select id from admin_case where thing_id = $1 and why = $2 order by opened_at desc limit 1',
    [id, why],
  )
  if (!rows[0]) throw new Error(`No case: ${why}`)
  return rows[0].id
}
const decides = async (caseId: string, says: 'open' | 'closed') => {
  must(await seeCase(admin.call, caseId))
  must(await decide(admin.call, caseId, says))
  await settles()
}
const tries = async (id: string, why: string, says: 'open' | 'closed') =>
  decide(admin.call, await caseOf(id, why), says)
const answers = async (id: string, why: string, says: 'open' | 'closed') => {
  must(await tries(id, why, says))
  await settles()
  return caseOf(id, why)
}

/** What would open the post but for the no. Each begins before that, and goes on after it. */
const OPENS: Record<string, (id: string) => Promise<() => Promise<void>>> = {
  'other words': (id) => Promise.resolve(() => changes(id, 'Mangoes')),
  'a report that is taken back': async (id) => {
    const { id: reportId } = must(await report(family.appa.call, postOf(id), 'intimate'))
    return async () => {
      must(await takeBackReport(family.appa.call, reportId))
    }
  },
  'a dispute that its author wins': async (id) => {
    await changes(id, WAR)
    must(await dispute(family.arjun.call, postOf(id)))
    return async () => {
      await changes(id, WAR)
      expect(await tries(id, 'disputed', 'open')).toMatchObject({ error: 'not_found' })
    }
  },
  'a yes to what somebody reported': async (id) => {
    await changes(id, HIDDEN)
    must(await report(family.appa.call, postOf(id), 'intimate'))
    await settles()
    return async () => {
      await changes(id, HIDDEN)
      expect(await tries(id, 'reported', 'open')).toMatchObject({ error: 'not_found' })
    }
  },
  'an order that is lifted': async (id) => {
    must(await takeOrder(admin.call, postOf(id)))
    return async () => {
      await answers(id, 'order', 'open')
    }
  },
  'sharing it once more': (id) =>
    Promise.resolve(async () => {
      must(await unsharePost(family.arjun.call, id, family.circle))
      must(await sharePost(family.arjun.call, id, family.circle))
    }),
}

/** After an order nobody looks any more, so only somebody can say so then. */
const WHO = Object.keys(OPENS).flatMap((what) =>
  what === 'an order that is lifted'
    ? [[what, 'Meera'] as const]
    : [[what, 'a look'] as const, [what, 'Meera'] as const],
)
it.each(WHO)('%s opens nothing after a no, when %s said that it is about a child', async (what, who) => {
  const id = await writes(family.arjun.call, 'One', [family.circle])
  await settles()
  // She has seen it, so she can still say more once it is closed.
  must(await report(family.meera.call, postOf(id), 'threats'))
  const goesOn = await OPENS[what]?.(id)
  await settles()
  await changes(id, who === 'a look' ? `Two ${CHILD}` : 'Two')
  if (who === 'Meera') must(await report(family.meera.call, postOf(id), 'child_sexual'))
  await settles()
  const caseId = await answers(id, 'child', 'closed')
  await goesOn?.()
  await settles()
  expect(await isOpen(id)).toBe(false)
  await changes(id, 'Three')
  expect(await isOpen(id)).toBe(false)
  must(await decide(admin.call, caseId, 'open'))
  await settles()
  expect(await isOpen(id)).toBe(true)
})

it.each(['account', 'circle'] as const)('nor does opening the %s again', async (of) => {
  const id = await writes(family.arjun.call, `One ${CHILD}`, [family.circle])
  await settles()
  const caseId = await answers(id, 'child', 'closed')
  must(await shutDown(admin.call, caseId, of, 'now'))
  await settles()
  must(await openAgain(admin.call, caseId, of))
  await settles()
  expect(await isOpen(id)).toBe(false)
})

it('its author can still ask once more, and a yes to that opens it', async () => {
  const id = await writes(family.arjun.call, `One ${CHILD}`, [family.circle])
  await settles()
  await answers(id, 'child', 'closed')
  await changes(id, 'Two')
  must(await dispute(family.arjun.call, postOf(id)))
  await settles()
  expect(await isOpen(id)).toBe(false)
  expect(await casesOf(admin.call)).toMatchObject([{ why: 'child', decision: 'waiting' }])
  await answers(id, 'child', 'open')
  expect(await isOpen(id)).toBe(true)
})

it('a yes said once more to an older case answers nothing that was asked since', async () => {
  const id = await writes(family.arjun.call, `One ${CHILD}`, [family.circle])
  await settles()
  const older = await answers(id, 'child', 'open')
  await changes(id, `Two ${CHILD}`)
  await decides(older, 'open')
  expect(await casesOf(admin.call)).toMatchObject([{ why: 'child', decision: 'waiting' }])
  await changes(id, 'Three')
  expect(await isOpen(id)).toBe(false)
})

it('a picture stays closed while one of two noes about it stands, wherever it is', async () => {
  const { world, arjun, circle } = family
  const sent = () => sends(world, arjun.call, jpeg({ seen: 'a well' }), { contentType: 'image/jpeg' })
  const id = await writes(arjun.call, `One ${CHILD}`, [circle], { mediaIds: [await sent()] })
  await settles()
  const first = await answers(id, 'child', 'open')
  await changes(id, `Two ${CHILD}`)
  const second = await answers(id, 'child', 'closed')
  await decides(first, 'closed')
  const copy = await writes(arjun.call, 'Rain', [circle], { mediaIds: [await sent()] })
  await settles()
  await decides(second, 'open')
  expect(await isOpen(copy)).toBe(false)
  await decides(first, 'open')
  expect([await isOpen(copy), await isOpen(id)]).toEqual([true, true])
})
