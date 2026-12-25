import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import ts from 'typescript'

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
const names = [...config.secrets.required, ...(EMAIL === 'resend' ? FOR_EMAIL : [])]
const missing = [...names, 'HYPERDRIVE_ID'].filter((name) => !process.env[name])

if (missing.length > 0) stop(`Not saved: ${missing.join(', ')}`)
if (!['off', 'resend'].includes(EMAIL)) stop('EMAIL must be off or resend.')

writeFileSync(
  settingsFile,
  JSON.stringify({
    ...config,
    hyperdrive: [{ binding: 'HYPERDRIVE', id: process.env.HYPERDRIVE_ID }],
    secrets: { required: names },
    vars: { ...config.vars, EMAIL },
  }),
)
const secrets = Object.fromEntries(names.map((name) => [name, process.env[name]]))
writeFileSync(secretsFile, JSON.stringify(secrets), { mode: 0o600 })

/** @param {string} why */
function stop(why) {
  process.stdout.write(`${why}\n`)
  process.exit(1)
}
