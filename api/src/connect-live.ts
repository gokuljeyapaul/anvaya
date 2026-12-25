import { needed, neededAddress, settingOr } from './choices'
import type { Settings } from './choices'
import type { DatabasePort, FilesPort, SignInPort } from './integrations/ports'
import { createR2Files } from './integrations/r2'
import { createSupabaseDatabase, createSupabaseSignIn } from './integrations/supabase'
import type { OpenDatabase } from './integrations/supabase'

/** The real services. Every setting is checked here, before anything is asked of anybody. */

/** Changes no tables. Only `npm run migrate` does that. */
export function connectDatabase(settings: Settings): OpenDatabase {
  return createSupabaseDatabase({
    url: neededAddress(settings, 'DATABASE_URL', 'postgresql'),
    certificate: settingOr(settings, 'DATABASE_CA', ''),
  })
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
