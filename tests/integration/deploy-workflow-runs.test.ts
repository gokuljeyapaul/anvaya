import { describe, expect, it } from 'vitest'
import type { Known } from '../support/cloudflare-api'
import { CONNECTED, deploysHere, FOR_EMAIL, HEALTH, SAVED, SLOW, TO_THE_WORKER } from '../support/deploying'

describe('releasing', () => {
  const release = deploysHere()
  const MIGRATE = 'npm run migrate'
  const BUILD = 'npm run build:online'
  const DEPLOY = 'wrangler deploy'
  const MARK = 'npm run place -- live mark'
  const TAG = 'git ls-remote'
  const FAMILY = 'npm run try-live'

  it(
    'builds what goes online, looks at the tag, changes the tables, looks at Hyperdrive, deploys, and then tries the live address, in that order',
    async () => {
      const { code, output, looked, at, one } = await release()
      expect(code, output).toBe(0)
      expect(looked).toBeGreaterThan(0)
      // The release was tested when it was made.
      expect(at('npm run verify')).toBe(-1)
      const order = [BUILD, TAG, MARK, MIGRATE, DEPLOY, HEALTH, FAMILY].map(at)
      expect(Math.min(...order), order.join()).toBeGreaterThanOrEqual(0)
      expect(order).toEqual(order.toSorted((a, b) => a - b))
      // An answer that says something went wrong must count as wrong.
      expect(one(HEALTH)?.what).toMatch(/ (?:--fail|-\w*f)/)
    },
    SLOW,
  )

  it(
    'gives each step only what it needs, and the Worker every one of its secrets exactly as it was saved',
    async () => {
      const { ran, one } = await release()
      const has = (part: string) => Object.keys(SAVED).filter((name) => (one(part)?.env[name] ?? '') !== '')
      expect(has(TAG)).toEqual([])
      expect(has(FAMILY)).toEqual([])
      expect(has(BUILD)).toEqual([])
      expect(has(MIGRATE).toSorted()).toEqual(['DATABASE_CA', 'DATABASE_URL'])
      expect(has(MARK).toSorted()).toEqual(['DATABASE_CA', 'DATABASE_URL'])
      expect(has(HEALTH)).toEqual([])
      expect(has(DEPLOY)).toEqual(expect.arrayContaining(['CLOUDFLARE_ACCOUNT_ID', 'CLOUDFLARE_API_TOKEN']))

      const handedOver = ran.filter(({ what }) => what.includes('wrangler')).flatMap(({ given }) => given)
      const bundles = handedOver.flatMap((text) => {
        try {
          const read = JSON.parse(text) as Record<string, string>
          return 'LINK_SECRET' in read ? [read] : []
        } catch {
          return []
        }
      })
      // The way to the database is Hyperdrive's alone.
      expect(bundles[0]).toEqual({ ...TO_THE_WORKER, ADMINS: 'none' })
      expect(handedOver.join('\n') + (one(DEPLOY)?.what ?? '')).toContain(CONNECTED.id)
    },
    SLOW,
  )

  it(
    'refuses when something was not saved, says only what, and touches nothing',
    async () => {
      for (const missing of Object.keys(SAVED)) {
        const { code, output, looked, at } = await release({ saved: { ...SAVED, [missing]: '' } })
        expect(code, missing).not.toBe(0)
        expect(output).toContain(missing)
        for (const other of Object.keys(SAVED)) {
          if (!missing.includes(other)) expect(output, `without ${missing}`).not.toContain(other)
        }
        expect([at(MIGRATE), at('wrangler'), looked], missing).toEqual([-1, -1, 0])
      }
    },
    SLOW,
  )

  it.each([
    // The chosen design isn't there or isn't complete.
    [BUILD, [TAG, MARK, MIGRATE, DEPLOY, HEALTH]],
    [TAG, [MARK, MIGRATE, DEPLOY, HEALTH]],
    // The database for testing was saved here by mistake.
    [MARK, [MIGRATE, DEPLOY, HEALTH]],
    [MIGRATE, [DEPLOY, HEALTH]],
    [DEPLOY, [HEALTH]],
    [HEALTH, [FAMILY]],
    [FAMILY, []],
  ])(
    'stops, and says so, when this fails: %s',
    async (fails, never) => {
      const { code, at } = await release({ fails })
      expect(code).not.toBe(0)
      expect(at(fails)).toBeGreaterThanOrEqual(0)
      for (const later of never) expect(at(later), later).toBe(-1)
    },
    SLOW,
  )

  it.each([
    ['Cloudflare will not show', { silent: true }],
    ['is not there', { hyperdrives: [] }],
    ['remembers answers', { hyperdrives: [{ ...CONNECTED, ...{ caching: { disabled: false } } }] }],
    ['was left as it comes', { hyperdrives: [{ ...CONNECTED, ...{ caching: {} } }] }],
    ['does not check whom it talks to', { hyperdrives: [{ ...CONNECTED, ...{ mtls: { sslmode: 'require' } } }] }],
    [
      "has the owner's login",
      { hyperdrives: [{ ...CONNECTED, origin: { ...CONNECTED.origin, user: 'postgres.madeup' } }] },
    ],
    ['was never told', { hyperdrives: [{ ...CONNECTED, ...{ mtls: undefined } }] }],
  ] satisfies [string, Partial<Known>][])(
    'never goes live on a Hyperdrive that %s',
    async (_what, known) => {
      const { code, output, at } = await release({ known })
      expect(code).not.toBe(0)
      // When Cloudflare says nothing at all, it stops before it comes to Hyperdrive.
      expect(output).toMatch(/Hyperdrive|Cloudflare didn’t say what is live/)
      expect(at(DEPLOY)).toBe(-1)
    },
    SLOW,
  )

  it(
    'sends email only when that was chosen, and only then needs the keys for it',
    async () => {
      const EMAIL = { EMAIL: 'resend' }
      for (const missing of Object.keys(FOR_EMAIL)) {
        const refused = await release({ saved: { ...SAVED, ...FOR_EMAIL, [missing]: '' }, variables: EMAIL })
        expect(refused.code).not.toBe(0)
        expect(refused.output).toContain(missing)
        expect(refused.at(MIGRATE)).toBe(-1)
      }
      const { code, output, one } = await release({ saved: { ...SAVED, ...FOR_EMAIL }, variables: EMAIL })
      expect(code, output).toBe(0)
      const deploy = one(DEPLOY)
      const told = [deploy?.what, ...(deploy?.given ?? [])].join('\n')
      expect(told).toMatch(/EMAIL\W{1,5}resend/)
      expect(told).toContain('hello@anvaya.test')
      expect(told).toContain(FOR_EMAIL.RESEND_API_KEY)
    },
    SLOW,
  )

  describe('what was live before', () => {
    const known = { answering: ['made-up-old', 'made-up-new'] }

    it.each([
      ['the new one never answers', { fails: HEALTH }],
      ['something else answers', { health: { ok: true, version: 'v0.1.0' } }],
      ['it is not well', { health: { ok: false, version: 'v0.2.0' } }],
      // The same release with a new key: only its deployment tells the new one from the old one.
      ['the same release from before answers', { health: { ok: true, version: 'v0.2.0', deployment: '99-1' } }],
      ['a family could not use it', { fails: FAMILY, code: 1 }],
    ])(
      'is put back when %s',
      async (_what, plan) => {
        const { code, output, answering } = await release({ ...plan, known })
        expect(code).not.toBe(0)
        expect(answering).toEqual(['made-up-old'])
        expect(output).toContain('What was live before is back.')
      },
      SLOW,
    )

    it(
      'is left alone when all is well, or when the family was held up by something else, which is told',
      async () => {
        expect((await release({ known })).answering).toEqual(['made-up-new'])
        expect((await release({ known })).outputs.tried).toBe('yes')
        for (const [held, tried, said] of [
          [2, 'limit', 'a daily limit is reached'],
          [3, 'nobody looked', 'Sarvam didn’t answer in time'],
        ] as const) {
          const { code, summary, answering, ran, outputs } = await release({ fails: FAMILY, code: held, known })
          expect([code, answering, outputs.tried]).toEqual([0, ['made-up-new'], tried])
          expect(summary).toContain(said)
          expect(ran.filter(({ what }) => what.includes(FAMILY))).toHaveLength(1)
        }
      },
      SLOW,
    )

    it(
      'was never touched when it stops early, and that is known afterwards',
      async () => {
        const moved = await release({ tagAt: 'd'.repeat(40), known: { answering: ['made-up-old'] } })
        expect(moved.code).not.toBe(0)
        expect([moved.at(MARK), moved.at(MIGRATE), moved.at(DEPLOY)]).toEqual([-1, -1, -1])
        expect(moved.outputs.begun).toBe('no')
        expect(moved.output).toContain('What was live before still is.')
        expect((await release({ fails: MIGRATE })).outputs.begun).toBe('yes')
      },
      SLOW,
    )

    it(
      'may be nothing at all, which is said',
      async () => {
        const { code, output } = await release({ fails: HEALTH })
        expect(code).not.toBe(0)
        expect(output).toContain('Nothing is live yet')
        expect(output).toContain('nothing is put back')
      },
      SLOW,
    )
  })

  it(
    'leaves the database as it is when it goes back to an older release',
    async () => {
      const { code, output, at } = await release({ chosen: { back: 'v0.3.0' } })
      expect(code, output).toBe(0)
      expect(at(MIGRATE)).toBe(-1)
      expect(at(DEPLOY)).toBeGreaterThan(0)
    },
    SLOW,
  )

  it(
    'tells the Worker which release it is, and which deployment',
    async () => {
      const given = (await release()).one(DEPLOY)?.given.join('\n')
      expect(given).toContain('"VERSION":"v0.2.0"')
      expect(given).toContain('"DEPLOYMENT":"123-1"')
    },
    SLOW,
  )

  it.each<[string, NonNullable<Parameters<typeof release>[0]>, string]>([
    ['only the failed part is run again, days later', { chosen: { attempt: '2' } }, 'Run all jobs again'],
    [
      'something else went live since',
      { chosen: { before: 'v0.1.0' }, known: { health: { ok: true, version: 'v0.1.5' } } },
      'v0.1.5',
    ],
    ['Sarvam refuses the key', { known: { sarvamSays: 403 } }, 'Sarvam refused the key'],
  ])(
    'touches nothing when %s',
    async (_what, plan, said) => {
      const { code, summary, output, at, outputs } = await release(plan)
      expect(code).not.toBe(0)
      expect([at(MARK), at(MIGRATE), at(DEPLOY), outputs.begun]).toEqual([-1, -1, -1, 'no'])
      expect(summary + output).toContain(said)
    },
    SLOW,
  )

  it.each([0, 429, 500])(
    'does not take it for a wrong key when Sarvam answers %s',
    async (sarvamSays) => {
      expect((await release({ known: { sarvamSays } })).code).toBe(0)
    },
    SLOW,
  )
})
