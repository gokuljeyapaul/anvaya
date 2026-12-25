import { readdir, readFile } from 'node:fs/promises'
import { expect, it } from 'vitest'

/** Security audit. These pass while the hole is open: they describe what happens today. */
const all = async (folder: string) =>
  Promise.all(
    (await readdir(folder)).map(async (name) => ({ name, text: await readFile(`${folder}/${name}`, 'utf8') })),
  )

it('TODAY: the live app signs in to the database as its owner, and nothing limits that login', async () => {
  const setUp = await readFile('scripts/set-up-hyperdrive.js', 'utf8')
  expect(setUp).toMatch(/postgres/)
  const migrations = (await all('db/migrations')).map(({ text }) => text).join('\n')
  expect(migrations).toMatch(/enable row level security/i)
  expect(migrations).not.toMatch(/^\s*(create role|grant|revoke|create policy)\b/im)
  expect(migrations).not.toMatch(/force row level security/i)
})

it('TODAY: workflows that hold live secrets run actions by a name that can be moved', async () => {
  const live = (await all('.github/workflows')).filter(({ text }) => /environment:\s*production/.test(text))
  expect(live.map(({ name }) => name)).toEqual(expect.arrayContaining(['deploy.yml']))
  for (const { name, text } of live) {
    const used = [...text.matchAll(/uses:\s*(\S+)/g)].map(([, action]) => action ?? '')
    expect(
      used.some((action) => !/@[0-9a-f]{40}$/.test(action)),
      name,
    ).toBe(true)
  }
})
