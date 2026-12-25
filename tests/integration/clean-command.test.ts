import { mkdir, readFile, rm, utimes, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { newPerson } from '../support/circles'
import { daysPassIn, expectNothingPrivate } from '../support/housekeeping'
import { appaSends, listen, madeUpRecording, put, startsLocally, watchTerminal } from '../support/local'
import { startMedia } from '../support/media'
import { ARJUN, arjunAsksAppa, must, storyIn } from '../support/people'
import type { Asked } from '../support/people'
import { openProviders } from '../support/providers'
import { copyRepository, runsScripts } from '../support/terminal'
import { temporaryFolders } from '../support/temporary'

const SLOW = 90_000
/** What an outside service may really put in an error. */
const TALKATIVE = 'postgres://anvaya:a-database-password@db.anvaya.example:5432 (email)=(appa@example.com) raman/tooth'
const start = startsLocally()
const open = openProviders()
const run = runsScripts()
const newFolder = temporaryFolders()

describe('npm run clean', () => {
  let house: string
  let settings: { DATABASE: string; FILES: string; DATA_FOLDER: string }
  let asked: Asked
  let mediaId: string
  const recording = madeUpRecording()

  beforeAll(async () => {
    house = await newFolder()
    await copyRepository(house, '')
  })

  /** A house with a story in it, and an upload from two days ago that was never used. */
  beforeEach(async () => {
    watchTerminal()
    settings = { DATABASE: 'folder', FILES: 'folder', DATA_FOLDER: await newFolder() }
    const local = await start(settings)
    asked = await arjunAsksAppa(local)
    await appaSends(local, asked.linkUrl, recording)
    const { call } = await newPerson(local, 'Meera')
    const started = must(await startMedia(call, { kind: 'voice', contentType: 'audio/webm', bytes: recording.length }))
    mediaId = started.mediaId
    expect((await put(started.uploadUrl, recording)).ok).toBe(true)
    await local.close()
    await inside(async ({ query }) => {
      const exec = async (sql: string) => {
        for (const one of sql.split('\n')) await query(one)
        return []
      }
      await daysPassIn({ query: async (sql: string) => ({ rows: await query(sql) }), exec } as never, 2)
    })
  }, SLOW)

  /** Looks into the folder while nobody else has it open. */
  async function inside(work: (db: { query: (sql: string) => Promise<unknown[]> }) => Promise<void>) {
    const { database, close } = await open(settings)
    await work({ query: (sql) => database.query(sql) })
    await close()
  }
  const uploadsLeft = async () => {
    let left = -1
    await inside(async ({ query }) => {
      left = (await query(`select 1 from media where id = '${mediaId}' and deleted_at is null`)).length
    })
    return left
  }
  async function clean(words: string[] = [], more: Record<string, string> = {}) {
    const command = run(house, 'clean', { ...settings, ...more }, words)
    const code = await command.ended
    // npm first repeats the command itself.
    const said = command
      .output()
      .split('\n')
      .filter((line) => !/^(?:>|npm )/.test(line))
      .join('\n')
    return { code, said }
  }
  async function storyPlays() {
    const local = await start(settings)
    const arjun = local.browser()
    must(await arjun('signIn', ARJUN))
    const { url } = must(await arjun('play', { turnId: (await storyIn({ ...asked, arjun })).id }))
    expect(Buffer.from((await listen(url)).bytes).equals(recording)).toBe(true)
    await local.close()
  }

  it(
    'shows what would go, and clears it once confirmed',
    async () => {
      const shown = await clean()
      expect(shown.code, shown.said).toBe(0)
      expect(shown.said).toMatch(/\b1\b/)
      expectNothingPrivate(shown.said, [settings.DATA_FOLDER, 'Raman', 'Arjun', 'Meera'])
      expect(await uploadsLeft()).toBe(1)

      expect((await clean(['--confirm'], { KEEP_UNUSED_UPLOADS: '3' })).code).toBe(0)
      expect(await uploadsLeft()).toBe(1)

      const cleared = await clean(['--confirm'])
      expect(cleared.code, cleared.said).toBe(0)
      expectNothingPrivate(cleared.said, [settings.DATA_FOLDER])
      expect(await uploadsLeft()).toBe(0)
      await storyPlays()
    },
    SLOW,
  )

  it(
    'keeps lost files when there are more than usual, says how many, and clears them once somebody is sure',
    async () => {
      const teeth = [1, 2, 3, 4].map((tooth) => join(settings.DATA_FOLDER, 'files', 'kept', 'raman', String(tooth)))
      const long = new Date('2020-01-01')
      for (const folder of teeth) {
        await mkdir(folder, { recursive: true })
        for (const [name, content] of [
          ['content', 'sound'],
          ['type', 'audio/webm'],
        ] as const) {
          await writeFile(join(folder, name), content)
          await utimes(join(folder, name), long, long)
        }
      }
      const there = async () => {
        const read = teeth.map((folder) => readFile(join(folder, 'content'), 'utf8').catch(() => ''))
        return (await Promise.all(read)).filter((content) => content !== '').length
      }
      const stopped = await clean(['--confirm'])
      expect(await there()).toBe(4)
      expect(stopped.code, stopped.said).toBe(1)
      expect(stopped.said).toContain('--lost 4')
      expectNothingPrivate(stopped.said, [settings.DATA_FOLDER])

      for (const words of [
        ['--lost', '4'],
        ['--confirm', '--lost', '1'],
        ['--confirm', '--lost', 'x'],
        ['--confirm', '--lost', '-1'],
      ]) {
        expect((await clean(words)).code, words.join(' ')).toBe(1)
        expect(await there()).toBe(4)
      }
      const sure = await clean(['--confirm', '--lost', '4'])
      expect(sure.code, sure.said).toBe(0)
      expect(await there()).toBe(0)
      await storyPlays()
    },
    SLOW,
  )

  it(
    'refuses while the server has the folder open, and says so without naming it',
    async () => {
      const local = await start(settings)
      for (const words of [[], ['--confirm'], ['--wipe', '--app-name', 'anvaya']]) {
        const { code, said } = await clean(words)
        expect(code, said).toBe(1)
        expect(said).toMatch(/server/i)
        expectNothingPrivate(said, [settings.DATA_FOLDER])
      }
      must(await local.browser()('signIn', ARJUN))
      await local.close()
      expect(await uploadsLeft()).toBe(1)
    },
    SLOW,
  )

  it(
    'wipes everything only when the name is typed in, and Anvaya still starts afterwards',
    async () => {
      for (const words of [
        ['--wipe'],
        ['--wipe', '--confirm'],
        ['--wipe', '--app-name', 'Anvaya'],
        ['--wipe', '--app-name'],
      ]) {
        const { code, said } = await clean(words)
        expect(code, words.join(' ')).toBe(1)
        expectNothingPrivate(said, [settings.DATA_FOLDER])
      }
      await storyPlays()

      const wiped = await clean(['--wipe', '--app-name', 'anvaya'])
      expect(wiped.code, wiped.said).toBe(0)
      const local = await start(settings)
      const { email, password } = ARJUN
      expect(await local.browser()('signIn', { email, password })).toEqual({ ok: false, error: 'wrong_credentials' })
      const again = must(await local.browser()('signUp', ARJUN))
      expect(again.name).toBe('Arjun')
      await local.close()
    },
    SLOW,
  )

  it.each([
    ['KEEP_RECORDS', '0'],
    ['DATABASE', 'supabase'],
    ['APP_ENV', 'live'],
  ])(
    'follows the same settings as the app, and refuses %s=%s by name',
    async (name, value) => {
      const { code, said } = await clean(['--confirm'], { [name]: value })
      expect(code).toBe(1)
      expect(said).toContain(name)
      expectNothingPrivate(said)
      expect(await uploadsLeft()).toBe(1)
    },
    SLOW,
  )

  it(
    'names nothing when the database refuses, and ends as failed',
    async () => {
      await inside(async ({ query }) => {
        await query(
          `create function no_change() returns trigger language plpgsql as $$ begin raise exception '${TALKATIVE}'; end $$`,
        )
        await query(
          'create trigger no_change before update or delete on media for each row execute function no_change()',
        )
      })
      const failed = await clean(['--confirm'])
      expect(failed.code, failed.said).toBe(1)
      expect(failed.said.trim()).not.toBe('')
      expectNothingPrivate(failed.said, ['a-database-password', 'anvaya.example', settings.DATA_FOLDER])
    },
    SLOW,
  )

  it(
    'names nothing when a file cannot be removed or the database cannot be opened, and ends as failed',
    async () => {
      // A folder where the file should be: it can be neither read nor removed as a file.
      const lost = join(settings.DATA_FOLDER, 'files', 'kept', 'raman', 'tooth', 'content')
      await mkdir(join(lost, 'inside'), { recursive: true })
      await writeFile(join(lost, '..', 'type'), 'audio/webm')
      const long = new Date('2020-01-01')
      for (const one of [join(lost, 'inside'), lost, join(lost, '..', 'type'), join(lost, '..')]) {
        await utimes(one, long, long)
      }
      const { said } = await clean(['--confirm'])
      expectNothingPrivate(said, ['raman', 'tooth', settings.DATA_FOLDER])
      expect(await uploadsLeft()).toBe(0)

      const changes = await newFolder()
      await writeFile(join(changes, '0001_no.sql'), `do $$ begin raise exception '${TALKATIVE}'; end $$`)
      const refused = await clean(['--confirm'], { MIGRATIONS_FOLDER: changes, DATA_FOLDER: await newFolder() })
      expect(refused.code, refused.said).toBe(1)
      expectNothingPrivate(refused.said, ['a-database-password', 'anvaya.example', changes])

      const version = join(settings.DATA_FOLDER, 'database', 'PG_VERSION')
      expect(await readFile(version, 'utf8')).not.toBe('')
      await rm(join(settings.DATA_FOLDER, 'database', 'global'), { recursive: true })
      const broken = await clean(['--confirm'])
      expect(broken.code, broken.said).toBe(1)
      expectNothingPrivate(broken.said, [settings.DATA_FOLDER])
    },
    SLOW,
  )
})
