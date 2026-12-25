import { contract } from '@anvaya/shared'
import { beforeEach, describe, expect, it } from 'vitest'
import { startAlone } from '../support/circles'
import { aFamily } from '../support/family'
import { clearsAll, daysPass, everything, tablesInUse } from '../support/housekeeping'
import { ARJUN, must } from '../support/people'
import { sees, writes } from '../support/timelines'
import { createWorld } from '../support/world'
import type { World } from '../support/world'

const RIGHT = { appName: 'anvaya' }

describe('wiping everything', () => {
  let world: World

  beforeEach(async () => {
    world = await createWorld()
    await aFamily(world)
    await world.files.lose('nobody/knows')
    await daysPass(world, 2)
    await clearsAll(world)
    await world.files.lose('nobody/knows')
  })

  it('leaves no row, no file and no way to sign in, and Anvaya can begin again', async () => {
    await world.wipe(RIGHT)
    expect(await tablesInUse(world)).toEqual([])
    expect(world.files.stored.size).toBe(0)
    const { email, password } = ARJUN
    const arjun = world.browser()
    expect(await arjun('signIn', { email, password })).toEqual({ ok: false, error: 'wrong_credentials' })

    must(await arjun('signUp', ARJUN))
    const circle = must(await startAlone(arjun, 'A new start'))
    await writes(arjun, 'Hello again', [circle])
    expect(await sees(arjun)).toEqual(['Hello again'])
    expect(world.problems).toEqual([])
  })

  it.each(['', 'Anvaya', 'ANVAYA', ' anvaya', 'anvaya ', 'anvaya-dev', 'yes', undefined])(
    'does nothing unless the name is exactly right: %j',
    async (appName) => {
      const before = await everything(world)
      await expect(world.wipe({ appName } as { appName: string })).rejects.toThrow()
      expect(await everything(world)).toEqual(before)
    },
  )

  it('can be run again when storage was busy', async () => {
    const [stuck = ''] = world.files.stored
    world.files.stuckOn.add(stuck)
    await world.wipe(RIGHT).catch(() => null)
    world.files.stuckOn.clear()
    await world.wipe(RIGHT)
    expect(world.files.stored.size).toBe(0)
    expect(await tablesInUse(world)).toEqual([])
  })

  it('is not something the website or a schedule can ask for', async () => {
    const offered = Object.entries(contract).map(([name, { path }]) => `${name} ${path}`)
    expect(offered.filter((one) => /wipe|clean|housekeep/i.test(one))).toEqual([])
    await daysPass(world, 4000)
    const before = await everything(world)
    await world.tick()
    const after = await everything(world)
    for (const table of ['person', 'circle', 'turn', 'post', 'files']) expect(after[table]).toEqual(before[table])
  })
})
