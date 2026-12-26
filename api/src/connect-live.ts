import { needed, neededAddress, settingOr } from './choices'
import type { Settings } from './choices'
import type { DatabasePort, EmailPort, FilesPort, LivePort, SignInPort } from './integrations/ports'
import { createCloudflareCopies, createCloudflareLive } from './integrations/cloudflare'
import type { Bindings, Objects } from './integrations/cloudflare'
import type { CopiesPort } from './integrations/copies-port'
import { createR2Files } from './integrations/r2'
import { createResendEmail } from './integrations/resend'
import {
  createHyperdriveDatabase,
  createSupabaseDatabase,
  createSupabaseLogins,
  createSupabaseSignIn,
} from './integrations/supabase'
import type { OpenDatabase } from './integrations/supabase'

/** The real services. Every setting is checked here, before anything is asked of anybody. */

/** Changes no tables. Only `npm run migrate` does that. */
export function connectDatabase(settings: Settings): OpenDatabase {
  return createSupabaseDatabase({
    url: neededAddress(settings, 'DATABASE_URL', 'postgresql'),
    certificate: settingOr(settings, 'DATABASE_CA', ''),
  })
}

/** From a Worker, whose binding holds the address. There is never another way in. */
export function connectHyperdrive(binding: unknown): OpenDatabase {
  const { connectionString } = (binding ?? {}) as { connectionString?: unknown }
  const HYPERDRIVE = typeof connectionString === 'string' ? connectionString : ''
  return createHyperdriveDatabase(neededAddress({ HYPERDRIVE }, 'HYPERDRIVE', 'postgresql'))
}

export function connectFiles(settings: Settings, send: typeof fetch): FilesPort {
  return createR2Files({
    endpoint: neededAddress(settings, 'R2_ENDPOINT', 'https'),
    accessKeyId: needed(settings, 'R2_ACCESS_KEY_ID'),
    secretAccessKey: needed(settings, 'R2_SECRET_ACCESS_KEY'),
    bucket: needed(settings, 'R2_BUCKET'),
    send,
  })
}

/** Only a Worker has these two. Without them, small pictures are looked at as they are, and no film can be shared. */
export const connectCopies = (files: Pick<FilesPort, 'read' | 'size'>, bindings: Bindings = {}): CopiesPort =>
  createCloudflareCopies(files, bindings)

/** Only a Worker has it. Without it, screens ask every few seconds. */
export const connectLive = (objects: unknown): LivePort | null =>
  objects ? createCloudflareLive(objects as Objects) : null

export function connectEmail(settings: Settings, send: typeof fetch): EmailPort {
  return createResendEmail({
    apiKey: needed(settings, 'RESEND_API_KEY'),
    from: needed(settings, 'EMAIL_FROM'),
    send,
  })
}

interface SignInNeeds {
  db: DatabasePort
  webOrigin: string
  sendReset: (email: string, linkUrl: string) => Promise<void>
}

export function connectSignIn(settings: Settings, send: typeof fetch, needs: SignInNeeds): SignInPort {
  return createSupabaseSignIn({
    url: neededAddress(settings, 'SUPABASE_URL', 'https'),
    secretKey: needed(settings, 'SUPABASE_SECRET_KEY'),
    send,
    ...needs,
  })
}

/** Only for counting and emptying. The app itself never needs all of them. */
export const connectLogins = (settings: Settings, send: typeof fetch) =>
  createSupabaseLogins({
    url: neededAddress(settings, 'SUPABASE_URL', 'https'),
    secretKey: needed(settings, 'SUPABASE_SECRET_KEY'),
    send,
  })
