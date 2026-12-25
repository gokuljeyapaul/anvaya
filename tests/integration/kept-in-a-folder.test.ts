import { mkdir, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { openProviders, refusalOf } from '../support/providers'
import { temporaryFolders } from '../support/temporary'

/** Starting a database from nothing can take a busy machine more than the usual 5 seconds. */
const SLOW = 30_000
const IN_A_FOLDER = { DATABASE: 'folder', FILES: 'folder' }
const newFolder = temporaryFolders()
const open = openProviders()

async function filesUnder(folder: string): Promise<string[]> {
  const names = await readdir(folder, { recursive: true })
  const paths = names.map((name) => join(folder, name))
  const files = await Promise.all(paths.map(async (path) => (await stat(path)).isFile()))
  return paths.filter((_path, i) => files[i])
}

describe('a database in memory', () => {
  it(
    'has every table, starts empty each time and leaves nothing behind',
    async () => {
      const folder = await newFolder()
      const settings = { DATABASE: '', DATA_FOLDER: join(folder, 'data') }
      const [one, other] = await Promise.all([open(settings), open(settings)])
      await one.database.query(`insert into person (name, language) values ($1, 'ta-IN')`, ['Raman'])

      expect(await one.database.query('select name from person')).toEqual([{ name: 'Raman' }])
      expect(await other.database.query('select name from person')).toEqual([])
      expect(await other.database.query('select 1 from show_choice')).toEqual([])
      await Promise.all([one.close(), other.close()])
      expect(await readdir(folder)).toEqual([])
    },
    SLOW,
  )
})

describe('a database in a folder', () => {
  /** A folder with its own small migrations, so each test chooses what has changed. */
  async function house() {
    const folder = await newFolder()
    const migrations = join(folder, 'migrations')
    await mkdir(migrations)
    const settings = { ...IN_A_FOLDER, DATA_FOLDER: join(folder, 'data'), MIGRATIONS_FOLDER: migrations }
    const write = (name: string, sql: string) => writeFile(join(migrations, name), sql)
    await write('0001_people.sql', `create table people (name text); insert into people values ('Raman');`)
    return { settings, write, reopen: () => open(settings) }
  }
  const PEOPLE = 'select name from people order by name'

  it(
    'remembers, and runs only what is new',
    async () => {
      const { write, reopen } = await house()
      const first = await reopen()
      await first.database.query('insert into people values ($1)', ['Kamala'])
      await first.close()

      await write('0002_more.sql', `insert into people values ('Meera');`)
      for (let times = 0; times < 2; times += 1) {
        const again = await reopen()
        expect(await again.database.query(PEOPLE)).toEqual([{ name: 'Kamala' }, { name: 'Meera' }, { name: 'Raman' }])
        await again.close()
      }
    },
    SLOW,
  )

  it(
    'runs each change completely or not at all',
    async () => {
      const { settings, write, reopen } = await house()
      await write('0002_more.sql', `insert into people values ('Meera'); insert into nowhere values (1);`)
      expect(await refusalOf(open, settings)).toContain('0002_more.sql')

      // It never ran, so it may still be corrected.
      await write('0002_more.sql', `insert into people values ('Meera');`)
      const mended = await reopen()
      expect(await mended.database.query(PEOPLE)).toEqual([{ name: 'Meera' }, { name: 'Raman' }])
      await mended.close()
    },
    SLOW,
  )

  it(
    'refuses a change that was edited after it ran, and loses nothing',
    async () => {
      const { settings, write, reopen } = await house()
      const original = await readFile(join(settings.MIGRATIONS_FOLDER, '0001_people.sql'), 'utf8')
      await (await reopen()).close()

      await write('0001_people.sql', original.replace('name text', 'name text not null'))
      expect(await refusalOf(open, settings)).toContain('0001_people.sql')

      await write('0001_people.sql', original)
      const again = await reopen()
      expect(await again.database.query(PEOPLE)).toEqual([{ name: 'Raman' }])
      await again.close()
    },
    SLOW,
  )

  it.each([
    ['two changes with one number', '0001_zz.sql', '0001_zz.sql'],
    ['a change with no number', 'more.sql', 'more.sql'],
    ['a change with a short number', '2_more.sql', '2_more.sql'],
  ])(
    'refuses %s',
    async (_what, name, named) => {
      const { settings, write } = await house()
      await write(name, `insert into people values ('Meera');`)
      expect(await refusalOf(open, settings)).toContain(named)
    },
    SLOW,
  )

  it(
    'refuses to go on when a change it ran has gone missing',
    async () => {
      const { settings, write, reopen } = await house()
      await write('0002_more.sql', `insert into people values ('Meera');`)
      await (await reopen()).close()
      await rm(join(settings.MIGRATIONS_FOLDER, '0002_more.sql'))
      expect(await refusalOf(open, settings)).toContain('0002_more.sql')
    },
    SLOW,
  )

  it(
    'keeps everything in a transaction, or nothing',
    async () => {
      const { reopen } = await house()
      const { database, close } = await reopen()
      const work = database.transaction(async (tx) => {
        await tx.query('insert into people values ($1)', ['Meera'])
        throw new Error('changed my mind')
      })
      await expect(work).rejects.toThrow('changed my mind')
      expect(await database.query(PEOPLE)).toEqual([{ name: 'Raman' }])
      await close()
    },
    SLOW,
  )
})

describe('people who signed up', () => {
  it(
    'can still sign in after a restart, and their passwords are nowhere to be read',
    async () => {
      const settings = { ...IN_A_FOLDER, SIGN_IN: 'rehearsal', DATA_FOLDER: await newFolder() }
      const raman = { email: 'raman@example.com', password: 'murukku-in-a-tin-1961' }
      const before = await open(settings)
      const phone = await before.signIn.signUp(raman)
      const laptop = await before.signIn.signIn(raman)
      if (!phone || !laptop) throw new Error('Expected two sessions')
      await before.signIn.endSession(laptop.sessionToken)
      await before.close()

      const files = await filesUnder(settings.DATA_FOLDER)
      const contents = await Promise.all(files.map((file) => readFile(file)))
      expect(files.length).toBeGreaterThan(0)
      expect(files.filter((_file, i) => contents[i]?.includes(raman.password))).toEqual([])

      const { signIn, close } = await open(settings)
      expect(await signIn.loginFor(phone.sessionToken)).toEqual({ loginId: phone.loginId })
      expect(await signIn.loginFor(laptop.sessionToken)).toBeNull()
      expect(await signIn.signIn(raman)).toMatchObject({ loginId: phone.loginId })
      expect(await signIn.signIn({ ...raman, password: 'a-guess' })).toBeNull()
      expect(await signIn.signUp(raman)).toBeNull()
      expect(await signIn.emailOf(phone.loginId)).toBe(raman.email)
      await close()
    },
    SLOW,
  )
})

describe('files in a folder', () => {
  const RECORDING = new Uint8Array([0, 1, 2, 250, 251, 252]).buffer
  const read = async (stream: ReadableStream) => new Response(stream).arrayBuffer()

  it(
    'are the same bytes after a restart, until they are removed',
    async () => {
      const settings = { ...IN_A_FOLDER, DATA_FOLDER: await newFolder(), MIGRATIONS_FOLDER: await newFolder() }
      const before = await open(settings)
      await before.files.write({ path: 'raman/one', content: RECORDING, contentType: 'audio/webm' })
      await before.files.write({ path: 'raman/two', content: RECORDING, contentType: 'audio/webm' })
      await before.close()

      const { files, close } = await open(settings)
      expect(await read(await files.read('raman/one'))).toEqual(RECORDING)
      await files.remove(['raman/one', 'raman/never-was'])
      expect(await files.exists('raman/one')).toBe(false)
      expect(await files.exists('raman/two')).toBe(true)
      await close()
    },
    SLOW,
  )

  it(
    'never reach outside the folder',
    async () => {
      const root = await newFolder()
      const { files, close } = await open({
        ...IN_A_FOLDER,
        DATA_FOLDER: join(root, 'data'),
        MIGRATIONS_FOLDER: await newFolder(),
      })
      const secret = join(root, 'secret.txt')
      await writeFile(secret, 'private')
      const outside = ['../secret.txt', '../../secret.txt', 'raman/../../../secret.txt', secret, '..', '']
      const encoded = ['%2e%2e/secret.txt', '..%2fsecret.txt', '..\\..\\secret.txt', 'raman/\0/../../../secret.txt']

      for (const path of outside) {
        const content = { path, content: RECORDING, contentType: 'audio/webm' }
        await expect(files.write(content), `write ${path}`).rejects.toThrow()
        await expect(files.read(path), `read ${path}`).rejects.toThrow()
      }
      for (const path of [...outside, ...encoded]) {
        await files.write({ path, content: RECORDING, contentType: 'audio/webm' }).catch(() => null)
        await files.remove([path]).catch(() => null)
        const found = await files.read(path).then(read, () => new ArrayBuffer())
        expect(new TextDecoder().decode(found), path).not.toBe('private')
      }
      expect(await readFile(secret, 'utf8')).toBe('private')
      expect((await readdir(root)).toSorted()).toEqual(['data', 'secret.txt'])
      expect(await readdir(dirname(root))).not.toContain('secret.txt')
      await rm(secret)
      await close()
    },
    SLOW,
  )
})
