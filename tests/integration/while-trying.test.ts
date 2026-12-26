import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'
import { expect, it, vi } from 'vitest'
import { arjunAsksAppa, must } from '../support/people'
import { appaAnswersFromAfar, deploysWorkers } from '../support/worker'

vi.setConfig({ testTimeout: 30_000 })
const deploy = deploysWorkers()

const file = fileURLToPath(new URL('../../api/wrangler.jsonc', import.meta.url))
const { vars } = ts.parseConfigFileTextToJson(file, readFileSync(file, 'utf8')).config as {
  vars: Record<string, string>
}
const LIMITS = Object.fromEntries(Object.entries(vars).filter(([name]) => /_INR$|^NEW_ACCOUNTS_/.test(name)))

it('what may be spent in a day is enough for questions with answers, at the prices of Sarvam', async () => {
  expect(Object.keys(LIMITS)).toHaveLength(6)
  const live = await deploy(LIMITS)
  const { arjun, circle, linkUrl, thread } = await arjunAsksAppa(live)
  await appaAnswersFromAfar(live, linkUrl)
  await live.settle()
  await live.tick()
  const callback = live.sarvam.nextCallback()
  await live.visit(callback?.url ?? '', {
    method: 'POST',
    headers: callback?.headers ?? {},
    body: (await callback?.text()) ?? '',
  })
  await live.settle()

  const { turns } = must(await arjun('seeThread', { threadId: thread.id }))
  expect(turns.at(-1)).toMatchObject({ kind: 'story', understanding: { status: 'ready' } })
  must(await arjun('seeCircleTimeline', { circleId: circle.id, order: 'arrived', limit: 20 }))
  expect(live.log()).toBe('')
  const rows = async (sql: string) =>
    (await live.pooler.db.query<{ paise: number }>(sql)).rows.map(({ paise }) => paise)
  const [story = 0] = await rows('select paise from spending')
  const looks = await rows('select paise from safety_spending')
  // Two like this for one person, and three for everybody.
  expect(story).toBeLessThanOrEqual((Number(LIMITS.DAILY_SHARE_INR) * 100) / 2)
  expect(story).toBeLessThanOrEqual((Number(LIMITS.DAILY_LIMIT_INR) * 100) / 3)
  expect(Math.max(...looks)).toBeLessThanOrEqual((Number(LIMITS.SAFETY_PERSON_DAILY_INR) * 100) / 2)
})
