import { spawnSync } from 'node:child_process'
import { createHash, createHmac, pbkdf2Sync, randomBytes } from 'node:crypto'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import process from 'node:process'
import { say, stop } from './cloudflare.js'

/** The app's own login. What it may do is in db/migrations. */
export const APP_LOGIN = 'anvaya_app'
const PATIENCE_S = 30
/** What psql answers with when it could not get in at all. */
const NOT_IN = 2

/**
 * Gives the app's own login a new password, and makes the login where there is none yet. Nobody needs to know the
 * password: it goes to Cloudflare, and running this again makes another.
 *
 * @param {{ host: string, port: number, database: string, user: string, password: string }} owner
 * @param {string} certificate
 */
export function renewLogin({ host, port, database, user, password: ownersPassword }, certificate) {
  const password = randomBytes(32).toString('base64url')
  // psql only takes a file. A certificate is no secret, and the machine that runs this is thrown away.
  const authority = join(mkdtempSync(join(tmpdir(), 'anvaya-')), 'authority.pem')
  writeFileSync(authority, certificate)
  const { status } = spawnSync('psql', ['--no-psqlrc', '--quiet', '--set', 'ON_ERROR_STOP=1'], {
    input: sqlFor(password),
    // What it says could name the database.
    stdio: ['pipe', 'ignore', 'ignore'],
    env: {
      PATH: process.env.PATH ?? '',
      PGHOST: host,
      PGPORT: String(port),
      PGDATABASE: database,
      PGUSER: user,
      PGPASSWORD: ownersPassword,
      PGSSLMODE: 'verify-full',
      PGSSLROOTCERT: authority,
      PGCONNECT_TIMEOUT: String(PATIENCE_S),
    },
  })
  say(`The app has a login of its own: ${status === 0 ? 'yes' : 'no'}`)
  if (status === NOT_IN) stop('DATABASE_URL did not get into the database. Is its password right, and is it running?')
  if (status !== 0) stop('The database did not make the login.')
  return password
}

const sqlFor = (/** @type {string} */ password) => `
do $$ begin
  create role ${APP_LOGIN} login;
exception when duplicate_object or unique_violation then null;
end $$;
alter role ${APP_LOGIN} with login password '${verifierOf(password)}';
`

/** What Postgres keeps of a password. So the password itself is never in a log of what was asked. */
function verifierOf(/** @type {string} */ password) {
  const [salt, rounds] = [randomBytes(16), 4096]
  const salted = pbkdf2Sync(password, salt, rounds, 32, 'sha256')
  const keyOf = (/** @type {string} */ name) => createHmac('sha256', salted).update(name).digest()
  const stored = createHash('sha256').update(keyOf('Client Key')).digest('base64')
  return `SCRAM-SHA-256$${rounds}:${salt.toString('base64')}$${stored}:${keyOf('Server Key').toString('base64')}`
}
