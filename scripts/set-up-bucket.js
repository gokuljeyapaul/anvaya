import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import { ask, NAME, say, stop } from './cloudflare.js'

/** Makes sure that nobody can open the bucket without us, and lets the website put files in it. */
const BUCKET = `/r2/buckets/${NAME}`

const [managed, custom] = [await ask('GET', `${BUCKET}/domains/managed`), await ask('GET', `${BUCKET}/domains/custom`)]
if (!managed.ok || !custom.ok) {
  stop("Cloudflare didn't show the bucket called anvaya. Is it there? Is R2 Storage Edit in CLOUDFLARE_SETUP_TOKEN?")
}
const isClosed = managed.result?.enabled === false && isNoneOpen(custom.result?.domains)
say(`The bucket has no public address: ${isClosed ? 'yes' : 'no'}`)
if (!isClosed) stop('Everybody could read it. Take its public address away in its settings, and run this again.')

/** The file is written as the dashboard takes it, which is not how the API does. */
const file = join(import.meta.dirname, '../api/r2-cors.json')
const wanted = JSON.parse(readFileSync(file, 'utf8')).map((/** @type {any} */ rule) => ({
  allowed: { origins: rule.AllowedOrigins, methods: rule.AllowedMethods, headers: rule.AllowedHeaders },
  maxAgeSeconds: rule.MaxAgeSeconds,
}))
await ask('PUT', `${BUCKET}/cors`, { rules: wanted })
const { result } = await ask('GET', `${BUCKET}/cors`)
const isAllowed = isDeepStrictEqual(result?.rules?.map(plain), wanted.map(plain))
say(`The website may put files in the bucket: ${isAllowed ? 'yes' : 'no'}`)
if (!isAllowed) stop("Cloudflare didn't keep the rule for the website. Run this again.")

function isNoneOpen(/** @type {{ enabled?: boolean }[] | undefined} */ domains) {
  return Array.isArray(domains) && domains.every(({ enabled }) => enabled === false)
}

/** Only what we said, in one order. Cloudflare may add an id. */
function plain(/** @type {any} */ { allowed, maxAgeSeconds }) {
  const lists = [allowed?.origins, allowed?.methods, allowed?.headers].map((list = []) => list.toSorted())
  return [...lists, maxAgeSeconds]
}
