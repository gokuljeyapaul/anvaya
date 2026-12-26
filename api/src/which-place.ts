import { needed } from './choices'
import type { Settings } from './choices'
import { PlainError } from './core/plain-error'

const REAL = { DATABASE: 'supabase', FILES: 'r2', SIGN_IN: 'supabase' }

/**
 * Looks at the settings alone, before anybody is asked anything. Secrets are easily saved in the wrong environment, and
 * half of one place with half of another is worst: that would empty the one and sign everybody out of the other.
 */
export function refuseWrongPlace(settings: Settings, wanted: 'testing' | 'production'): void {
  if (settings.PLACE !== wanted) {
    throw new PlainError(`This isn't the environment called ${wanted}: PLACE doesn't say so. Nothing was touched.`)
  }
  for (const [name, real] of Object.entries(REAL)) {
    if (settings[name] !== real) throw new PlainError(`${name} must be ${real} here. Nothing was touched.`)
  }
  const isForTests = needed(settings, 'R2_BUCKET').endsWith('-test')
  if (isForTests !== (wanted === 'testing')) {
    const how = wanted === 'testing' ? 'must' : 'must not'
    throw new PlainError(`The name in R2_BUCKET ${how} end in -test here. Nothing was touched.`)
  }
  const site = /^https:\/\/([a-z\d]+)\.supabase\.co\/?$/.exec(needed(settings, 'SUPABASE_URL').trim())?.[1]
  const projects = projectsIn(needed(settings, 'DATABASE_URL'))
  if (site === undefined || projects.length !== 1 || projects[0] !== site) {
    throw new PlainError('DATABASE_URL and SUPABASE_URL must be of the same project. Nothing was touched.')
  }
}

/** Supabase names it in the user of its pooler, or in the direct address. */
function projectsIn(databaseUrl: string): string[] {
  if (!URL.canParse(databaseUrl)) return []
  const { username, hostname } = new URL(databaseUrl)
  const named = [/^[^.]+\.([a-z\d]+)$/.exec(username)?.[1], /^db\.([a-z\d]+)\.supabase\.co$/.exec(hostname)?.[1]]
  return [...new Set(named.filter((one) => one !== undefined))]
}
