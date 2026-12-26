import { spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { chosenDesign } from '../../scripts/release/design.js'
import { copyRepository } from '../support/terminal'
import { temporaryFolders } from '../support/temporary'
import { STEPS, writeDesign } from '../support/website'

const SLOW = 60_000
const ROOT = fileURLToPath(new URL('../..', import.meta.url))
const newFolder = temporaryFolders()

describe('what online.json says goes online', () => {
  let house = ''
  beforeAll(async () => {
    house = await newFolder()
    await copyRepository(house, '')
  }, SLOW)
  beforeEach(async () => {
    for (const folder of ['web', 'web-lamp', 'web-grey', 'dist'])
      await rm(join(house, folder), { recursive: true, force: true })
  })

  const chooses = (text: string) => writeFile(join(house, 'online.json'), text)
  const builds = () => {
    const { PATH = '', HOME = '' } = process.env
    const { status, stdout, stderr } = spawnSync('npm', ['run', '--silent', 'build:online'], {
      ...{ cwd: house, encoding: 'utf8', env: { PATH, HOME } },
    })
    return { code: status, output: stdout + stderr, isBuilt: existsSync(join(house, 'dist/website/index.html')) }
  }

  it.each([
    ['app', 'web'],
    ['lamp', 'web-lamp'],
  ])(
    'builds the design called %s, and no other',
    async (design, folder) => {
      await chooses(JSON.stringify({ design, front: 'design' }))
      await writeDesign(join(house, 'web'), { steps: [], icon: false })
      await writeDesign(join(house, folder))
      const { code, output } = builds()
      expect(code, output).toBe(0)
      expect(await readFile(join(house, 'dist/website/index.html'), 'utf8')).toContain('<title>Anvaya</title>')
      expect(existsSync(join(house, 'dist/website/icon.svg'))).toBe(true)
    },
    SLOW,
  )

  it.each([
    ['another design', '{ "design": "grey", "front": "design" }', /“grey”.*app or lamp/],
    ['no design', '{ "front": "design" }', /app or lamp/],
    ['nothing in front', '{ "design": "app" }', /teaser or design/],
    ['nothing that can be read', '{ "design"', /online\.json can’t be read/],
  ])(
    'refuses in a plain sentence when it says %s',
    async (_what, text, why) => {
      await chooses(text)
      await writeDesign(join(house, 'web'))
      await writeDesign(join(house, 'web-grey'))
      const { code, output, isBuilt } = builds()
      expect([code, isBuilt]).toEqual([1, false])
      expect(output).toMatch(why)
      expect(output).not.toMatch(/ at .*\.js/)
    },
    SLOW,
  )

  it(
    'refuses a design that isn’t there, or can’t be built',
    async () => {
      await chooses('{ "design": "lamp", "front": "teaser" }')
      await writeDesign(join(house, 'web'))
      const missing = builds()
      expect([missing.code, missing.isBuilt]).toEqual([1, false])
      expect(missing.output).toMatch(/lamp.*no folder web-lamp/i)
      await writeDesign(join(house, 'web-lamp'))
      await writeFile(join(house, 'web-lamp/main.js'), 'import "./nowhere.js"')
      const broken = builds()
      expect(broken.code).toBe(1)
      expect(broken.output).toMatch(/lamp design can’t be built/i)
    },
    SLOW,
  )

  const LEFT_OUT = STEPS.filter((name) => name !== 'answer.record' && name !== 'check.help')
  it.each<[string, Parameters<typeof writeDesign>[1], RegExp]>([
    ['steps', { steps: LEFT_OUT }, /answer\.record.*check\.help|check\.help.*answer\.record/],
    ['a title', { head: '<link rel="icon" href="/icon.svg" />' }, /title/],
    ['a link to its icon', { head: '<title>Anvaya</title>' }, /icon/],
    ['the icon itself', { icon: false }, /icon/],
  ])(
    'never puts a design in front that lacks %s, and names it. Behind the teaser it may be there',
    async (_what, less, named) => {
      await writeDesign(join(house, 'web-lamp'), less)
      await chooses('{ "design": "lamp", "front": "design" }')
      const refused = builds()
      expect(refused.code).toBe(1)
      expect(refused.output).toMatch(/lamp design isn’t complete/i)
      expect(refused.output).toMatch(named)
      await chooses('{ "design": "lamp", "front": "teaser" }')
      const behind = builds()
      expect(behind.code, behind.output).toBe(0)
      expect(behind.output).toMatch(named)
    },
    SLOW,
  )
})

/** So a pull request that chooses another one is red until that one is there and complete. */
it(
  'what is chosen in this repository can go online',
  async () => {
    const { design } = chosenDesign()
    const to = await newFolder()
    const { PATH = '', HOME = '' } = process.env
    const { status, stdout, stderr } = spawnSync(process.execPath, ['scripts/build-online.js', to], {
      ...{ cwd: ROOT, encoding: 'utf8', env: { PATH, HOME } },
    })
    expect(status, stdout + stderr).toBe(0)
    expect(stdout).toContain(design.name)
    expect(await readFile(join(to, 'index.html'), 'utf8')).toContain('<title>Anvaya</title>')
  },
  SLOW,
)
