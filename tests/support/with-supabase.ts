import type { Call } from '../../web/src/api/client'
import { createTestDatabase } from './database'
import { must } from './people'
import { portOf, signsInOver } from './supabase'
import type { StandInSupabase } from './supabase'
import { createWorld } from './world'
import type { World, WorldOptions } from './world'

export const NEW_PASSWORD = 'jasmine-by-the-well'

export interface WithSupabase {
  world: World
  supabase: StandInSupabase
  /** Reads the last email with a link for a new password, and gives back what is in the link. */
  asksForReset: (call: Call, email: string) => Promise<string>
  /** All of choosing a new password by email. */
  resets: (call: Call, email: string, password?: string) => Promise<void>
}

/** Anvaya as it is live: Supabase checks passwords, and the rest is ours. */
export async function withSupabase(options: WorldOptions = {}): Promise<WithSupabase> {
  const db = await createTestDatabase()
  const { signIn, resets: sent, supabase } = await signsInOver(portOf(db))
  const world = await createWorld({ ...options, db, signIn })
  const asksForReset = async (call: Call, email: string) => {
    must(await call('requestPasswordReset', { email }))
    await world.settle()
    return new URL(sent.at(-1)?.linkUrl ?? '').hash.slice(1)
  }
  return {
    world,
    supabase,
    asksForReset,
    async resets(call, email, password = NEW_PASSWORD) {
      must(await call('finishPasswordReset', { token: await asksForReset(call, email), password }))
    },
  }
}
