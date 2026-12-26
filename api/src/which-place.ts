import { needed } from './choices'
import type { Settings } from './choices'
import { PlainError } from './core/plain-error'
import { wrongIn } from './what-to-change'

/** What the one for testing is called at Cloudflare, letter for letter. */
const TEST_BUCKET = 'anvaya-staging'
/** And the one where families are. */
const LIVE_BUCKET = 'anvaya'
const REAL = { DATABASE: 'supabase', FILES: 'r2', SIGN_IN: 'supabase' }

/**
 * Looks at the settings alone, before anybody is asked anything. Secrets are easily saved in the wrong environment, and
 * half of one place with half of another is worst: that would empty the one and sign everybody out of the other.
 */
export function refuseWrongPlace(settings: Settings, wanted: 'testing' | 'production'): void {
  if (settings.PLACE !== wanted) {
    throw new PlainError(`PLACE must be ${wanted} here. Nothing was touched.`)
  }
  for (const [name, real] of Object.entries(REAL)) {
    if (settings[name] !== real) throw new PlainError(`${name} must be ${real} here. Nothing was touched.`)
  }
  refuseWrongBucket(needed(settings, 'R2_BUCKET'), wanted)
  const databaseUrl = needed(settings, 'DATABASE_URL')
  const site = /^https:\/\/([a-z\d]+)\.supabase\.co\/?$/.exec(needed(settings, 'SUPABASE_URL').trim())?.[1]
  const projects = projectsIn(databaseUrl)
  const wrong = wrongIn(databaseUrl)
  if (wrong !== null) throw new PlainError(`${wrong} Nothing was touched.`)
  if (site === undefined || projects.length !== 1 || projects[0] !== site) {
    const look =
      site === undefined ? 'SUPABASE_URL must be https, then yourproject.supabase.co, and nothing after it. ' : ''
    throw new PlainError(`${look}DATABASE_URL and SUPABASE_URL must be of the same project. Nothing was touched.`)
  }
}

function refuseWrongBucket(bucket: string, wanted: 'testing' | 'production'): void {
  if (wanted === 'testing' && bucket !== TEST_BUCKET) {
    throw new PlainError(`R2_BUCKET must be exactly ${TEST_BUCKET} here. Nothing was touched.`)
  }
  if (wanted === 'testing') return
  for (const end of ['-test', '-staging']) {
    if (bucket.endsWith(end)) {
      throw new PlainError(`The name in R2_BUCKET must not end in ${end} here. Nothing was touched.`)
    }
  }
  if (bucket !== LIVE_BUCKET)
    throw new PlainError(`R2_BUCKET must be exactly ${LIVE_BUCKET} here. Nothing was touched.`)
}

/** Supabase names it in the user of its pooler, or in the direct address. */
function projectsIn(databaseUrl: string): string[] {
  if (!URL.canParse(databaseUrl)) return []
  const { username, hostname } = new URL(databaseUrl)
  const named = [/^\w+\.([a-z\d]+)$/.exec(username)?.[1], /^db\.([a-z\d]+)\.supabase\.co$/.exec(hostname)?.[1]]
  return [...new Set(named.filter((one) => one !== undefined))]
}
