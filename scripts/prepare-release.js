import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import ts from 'typescript'
import { ourHyperdrives, stop } from './cloudflare.js'
import { chosenDesign } from './release/design.js'

/**
 * Writes what a release needs and the repository doesn't hold: the settings with the real Hyperdrive in them, and every
 * secret, exactly as it was saved. The teaser goes beside the website, which is built before this. Prints nothing but
 * what is wrong.
 *
 *   node scripts/prepare-release.js <settings file, beside api/wrangler.jsonc> <secrets file>
 */
const [settingsFile = '', secretsFile = ''] = process.argv.slice(2)
const FOR_EMAIL = ['RESEND_API_KEY', 'EMAIL_FROM']

const file = join(import.meta.dirname, '../api/wrangler.jsonc')
const { config } = ts.parseConfigFileTextToJson(file, readFileSync(file, 'utf8'))
const website = join(import.meta.dirname, '../api', config.assets.directory)
const EMAIL = process.env.EMAIL || config.vars.EMAIL
const { VERSION, GITHUB_RUN_ID: run, GITHUB_RUN_ATTEMPT: attempt } = process.env
const names = [...config.secrets.required, ...(EMAIL === 'resend' ? FOR_EMAIL : [])]
const missing = names.filter((name) => !process.env[name])

const NOTHING_SHARED = '. Without SARVAM_API_KEY nothing could be shared, because nobody could look at it first.'
if (missing.length > 0)
  stop(`Not saved: ${missing.join(', ')}${missing.includes('SARVAM_API_KEY') ? NOTHING_SHARED : ''}`)
if (!['off', 'resend'].includes(EMAIL)) stop('EMAIL must be off or resend.')
const { isInFront } = chosen()
const [hyperdrive, ...others] = (await ourHyperdrives()) ?? []
if (hyperdrive === undefined || others.length > 0)
  stop('There must be one Hyperdrive called anvaya. Run "Set up" first.')

/** What online.json says. */
function chosen() {
  try {
    return chosenDesign()
  } catch (error) {
    return stop(error.message)
  }
}

/**
 * Always there, because a secret that is left out stays at Cloudflare as it was. `none` is nobody. The app reads it in the
 * same way, in api/src/admins.ts.
 */
function admins() {
  const saved = (process.env.ADMINS ?? '').trim()
  if (saved === '' || saved === 'none') return 'none'
  const ids = saved.split(',').map((id) => id.trim().toLowerCase())
  const isId = (id) => /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id)
  if (ids.every(isId) && ids.length <= 2 && new Set(ids).size === ids.length) return ids.join(',')
  process.stderr.write('ADMINS is badly written, so nobody is an admin. It has to be the ids of one or two accounts.\n')
  return 'none'
}

putTheTeaserBeside()
if (isInFront) keepTheAddressesOfFilms()
writeFileSync(
  settingsFile,
  JSON.stringify({
    ...config,
    hyperdrive: [{ binding: 'HYPERDRIVE', id: hyperdrive.id }],
    secrets: { required: [...names, 'ADMINS'] },
    // Which release and which deployment this is, for /api/health. Anybody may know it: both are public.
    vars: {
      ...{ ...config.vars, FRONT_PAGE: isInFront ? 'app' : 'teaser', EMAIL, ...(VERSION && { VERSION }) },
      ...(run && attempt && { DEPLOYMENT: `${run}-${attempt}` }),
    },
  }),
)
const secrets = {
  ...Object.fromEntries(names.map((name) => [name, process.env[name]])),
  ADMINS: admins(),
}
writeFileSync(secretsFile, JSON.stringify(secrets), { mode: 0o600 })

/** From its one place, with the rules for the browser that it has there. They are for that page only. */
function putTheTeaserBeside() {
  const teaser = join(import.meta.dirname, '../teaser')
  const [everywhere, rules] = [/^\/\*$/m, readFileSync(join(teaser, '_headers'), 'utf8')]
  if (!everywhere.test(rules)) stop('teaser/_headers has no rules for the page.')
  mkdirSync(website, { recursive: true })
  copyFileSync(join(teaser, 'index.html'), join(website, 'teaser.html'))
  writeFileSync(join(website, '_headers'), rules.replace(everywhere, '/teaser'))
}

/**
 * Addresses like /#demo-day-1 were given to others when the teaser was in front, so they still lead to its films. What
 * comes after # is never sent to a server, so only the page can do it, before anything of the design begins.
 */
function keepTheAddressesOfFilms() {
  const page = join(website, 'index.html')
  const [head, html] = [/<head>|(?=<title>)/, readFileSync(page, 'utf8')]
  if (!head.test(html)) stop('The design has no place for the addresses of our films.')
  writeFileSync(
    page,
    html.replace(head, (found) => `${found}<script src="/films.js"></script>`),
  )
  writeFileSync(
    join(website, 'films.js'),
    `const toTheFilm = () => {
  if (location.pathname === '/' && /^#demo-day-\\d+$/.test(location.hash)) location.replace('/teaser' + location.hash)
}
toTheFilm()
addEventListener('hashchange', toTheFilm)
`,
  )
}
