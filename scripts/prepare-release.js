import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import ts from 'typescript'
import { ourHyperdrives, stop } from './cloudflare.js'

/**
 * Writes what a release needs and the repository doesn't hold: the settings with the real Hyperdrive in them, and every
 * secret, exactly as it was saved. Prints nothing but what is wrong.
 *
 *   node scripts/prepare-release.js <settings file, beside api/wrangler.jsonc> <secrets file>
 */
const [settingsFile = '', secretsFile = ''] = process.argv.slice(2)
const FOR_EMAIL = ['RESEND_API_KEY', 'EMAIL_FROM']

const file = join(import.meta.dirname, '../api/wrangler.jsonc')
const { config } = ts.parseConfigFileTextToJson(file, readFileSync(file, 'utf8'))
const EMAIL = process.env.EMAIL || config.vars.EMAIL
// Their ids are known only once they have opened their accounts, so the first release goes without.
const ADMINS = process.env.ADMINS ? ['ADMINS'] : []
const names = [...config.secrets.required, ...(EMAIL === 'resend' ? FOR_EMAIL : []), ...ADMINS]
const missing = names.filter((name) => !process.env[name])

const NOTHING_SHARED = '. Without SARVAM_API_KEY nothing could be shared, because nobody could look at it first.'
if (missing.length > 0)
  stop(`Not saved: ${missing.join(', ')}${missing.includes('SARVAM_API_KEY') ? NOTHING_SHARED : ''}`)
if (!['off', 'resend'].includes(EMAIL)) stop('EMAIL must be off or resend.')
const [hyperdrive, ...others] = (await ourHyperdrives()) ?? []
if (hyperdrive === undefined || others.length > 0)
  stop('There must be one Hyperdrive called anvaya. Run "Set up" first.')

writeFileSync(
  settingsFile,
  JSON.stringify({
    ...config,
    hyperdrive: [{ binding: 'HYPERDRIVE', id: hyperdrive.id }],
    secrets: { required: names },
    vars: { ...config.vars, EMAIL },
  }),
)
const secrets = Object.fromEntries(names.map((name) => [name, process.env[name]]))
writeFileSync(secretsFile, JSON.stringify(secrets), { mode: 0o600 })
