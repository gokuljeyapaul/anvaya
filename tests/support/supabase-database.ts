import { afterAll } from 'vitest'
import type { DatabasePort } from '../../api/src/integrations/ports'
import type { Pooler } from './pooler'
import { built } from './providers'

export interface OpenDatabase {
  database: DatabasePort
  close: () => Promise<void>
}
type Create = (needs: { url: string; certificate?: string }) => OpenDatabase | Promise<OpenDatabase>

/** Our own way to a database over the network, closed when this file's tests are done. */
export function reachesDatabases(): (url: string, certificate?: string) => Promise<OpenDatabase> {
  const open = new Set<OpenDatabase>()
  afterAll(() => Promise.all([...open].map(({ close }) => close())))
  return async (url, certificate) => {
    const create = (await built('integrations/supabase/index.ts', 'createSupabaseDatabase')) as Create
    const made = await create({ url, ...(certificate === undefined ? {} : { certificate }) })
    open.add(made)
    const close = async () => {
      if (open.delete(made)) await made.close()
    }
    return { ...made, close }
  }
}

export const reaches = (reach: ReturnType<typeof reachesDatabases>, pooler: Pooler) =>
  reach(pooler.url(), pooler.certificate)
