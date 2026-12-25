import { existsSync } from 'node:fs'
import { afterAll, expect } from 'vitest'
import type { Ports } from '../../api/src/anvaya'

export type Settings = Record<string, string | undefined>
export type Providers = Ports & { close: () => Promise<void> }

/** A function from a file in api/src. A missing one fails the test that needs it, not every test beside it. */
export async function built(file: string, name: string): Promise<unknown> {
  const url = new URL(`../../api/src/${file}`, import.meta.url)
  const module = existsSync(url) ? ((await import(url.href)) as Record<string, unknown>) : {}
  expect(module[name], `${name} in api/src/${file}`).toBeTypeOf('function')
  return module[name]
}

/** Opens providers, and closes any left open when this file's tests are done. */
export function openProviders(): (settings: Settings) => Promise<Providers> {
  const open = new Set<Providers>()
  afterAll(() => Promise.all([...open].map((providers) => providers.close())))
  return async (settings) => {
    const choose = (await built('choose-providers.ts', 'chooseProviders')) as (settings: Settings) => Promise<Providers>
    const providers = await choose(settings)
    open.add(providers)
    const close = async () => {
      if (open.delete(providers)) await providers.close()
    }
    return { ...providers, close }
  }
}

/** Why these settings were refused. */
export async function refusalOf(open: (settings: Settings) => Promise<unknown>, settings: Settings): Promise<string> {
  const outcome = await open(settings).then(
    () => 'nothing was refused',
    (error: unknown) => error,
  )
  return outcome instanceof Error ? outcome.message : String(outcome)
}
