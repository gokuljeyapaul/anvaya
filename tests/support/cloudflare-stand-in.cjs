// Loaded into a script before it starts. Stands in for Cloudflare's API, as its published description says it answers,
// and lets every wait end at once. What it knows is in the file beside it, so that it outlives one script.
/* global process, URL, Headers, Response */
const { X509Certificate } = require('node:crypto')
const { appendFileSync, existsSync, readFileSync, writeFileSync } = require('node:fs')
const { setsPassword } = require('./scram.cjs')

const { STAND_IN_STATE: file } = process.env
const know = () => JSON.parse(readFileSync(file, 'utf8'))
const note = (line) => appendFileSync(`${file}.asked`, `${JSON.stringify(line)}\n`)

globalThis.setTimeout = (
  (soon) =>
  (then, wait = 0, ...rest) => {
    note({ waited: wait })
    return soon(then, 0, ...rest)
  }
)(globalThis.setTimeout)

globalThis.fetch = async (input, { method = 'GET', headers, body } = {}) => {
  const { host, pathname, searchParams } = new URL(String(input))
  const [, account, path] = /^\/client\/v4\/accounts\/([^/]+)(\/.*)$/.exec(pathname) ?? []
  const sent = body === undefined ? undefined : JSON.parse(String(body))
  note({ method, host, path: path ?? pathname, sent, argv: process.argv })
  const state = know()
  if (host === 'madeupproject.supabase.co' && pathname === '/auth/v1/settings')
    return supabase(state, new Headers(headers))
  if (host === 'anvaya.dabll.ing' && state.health !== null) return Response.json(state.health)
  if (host === 'api.sarvam.ai' && state.sarvamSays !== 0) return Response.json({}, { status: state.sarvamSays })
  if (host !== 'api.cloudflare.com' || path === undefined) throw new Error(`Nobody lives at ${host}`)
  if (state.silent) throw new Error('No answer')
  const allowed = new Headers(headers).get('authorization') === `Bearer ${state.token}` && account === state.account
  const [status, result] = allowed ? answer(state, method, path, sent) : [403, 10000]
  writeFileSync(file, JSON.stringify(state))
  const isFine = status < 300
  const all = Array.isArray(result)
    ? { result_info: { total_count: result.length, page: searchParams.get('page') } }
    : {}
  return Response.json(
    {
      success: isFine,
      errors: isFine ? [] : [{ code: result, message: state.gossip }],
      messages: [],
      ...all,
      result: isFine ? result : null,
    },
    { status },
  )
}

/** What Supabase's sign-in service says of its own settings. The new kind of key is refused as a token. */
function supabase({ supabaseKey, supabaseSays: { status, body } }, headers) {
  if (status === 0) throw new Error('No answer')
  const isOurs = headers.get('apikey') === supabaseKey && !headers.get('authorization')?.includes('sb_')
  return isOurs ? Response.json(body, { status }) : Response.json({ message: 'Invalid API key' }, { status: 401 })
}

function answer(state, method, path, sent) {
  if (path === '/workers/domains' && method === 'GET') return [200, state.addresses]
  if (path === '/workers/scripts/anvaya/deployments') return deployments(state, method, sent)
  const [, service] = /^\/workers\/scripts\/([^/]+)\/domains\/records$/.exec(path) ?? []
  if (service !== undefined && method === 'PUT') return giveAddress(state, service, sent)
  const [, area, id, more] =
    /^\/(mtls_certificates|hyperdrive\/mtls\/bind|hyperdrive\/configs|r2\/buckets)\/?([^/]*)\/?(.*)$/.exec(path) ?? []
  if (area === 'mtls_certificates') return certificates(state, method, sent)
  if (area === 'hyperdrive/mtls/bind') return enable(state, sent)
  if (area === 'hyperdrive/configs') return hyperdrives(state, method, id, sent)
  if (area === 'r2/buckets') return bucket(state, `${method} ${more}`, id, sent)
  return [404, 7003]
}

function deployments(state, method, sent) {
  if (method === 'POST') {
    state.answering = sent.versions.map((one) => one.version_id)
    return [200, sent]
  }
  if (state.answering.length === 0) return [404, 10007]
  const [version_id] = state.answering
  if (state.answering.length > 1) state.answering.shift()
  return [200, { deployments: [{ versions: [{ version_id, percentage: 100 }] }] }]
}

/** As wrangler asks for it. It takes an address from another Worker, or from a DNS record, only when told to. */
function giveAddress(state, service, { origins, override_existing_origin, override_existing_dns_record }) {
  for (const { hostname } of origins) {
    if (state.takenMeanwhile) state.addresses.push({ hostname, service: state.takenMeanwhile })
    const isTaken = state.addresses.some((one) => one.hostname === hostname && one.service !== service)
    if (isTaken && !override_existing_origin) return [409, 100116]
    if (state.dnsRecords.includes(hostname) && !override_existing_dns_record) return [409, 100117]
    state.addresses = [...state.addresses.filter((one) => one.hostname !== hostname), { hostname, service }]
  }
  return [200, state.addresses]
}

function certificates(state, method, sent) {
  if (method === 'GET') return [200, state.certificates]
  if (state.certificates.some(({ name }) => name === sent.name)) return [400, 1400]
  // It hands them back written anew, not as they were sent.
  const { ca, raw } = new X509Certificate(sent.certificates)
  if (!sent.ca || !ca) return [400, 1401]
  const id = `made-up-certificate-${state.certificates.length + 1}`
  const lines = raw
    .toString('base64')
    .match(/.{1,64}/g)
    .join('\n')
  const certificate = {
    id,
    name: sent.name,
    ca,
    certificates: `-----BEGIN CERTIFICATE-----\n${lines}\n-----END CERTIFICATE-----\n`,
  }
  state.certificates.push(certificate)
  return [200, certificate]
}

function enable(state, { mtls_certificate_id: id, enabled }) {
  if (!enabled || !state.certificates.some((one) => one.id === id)) return [400, 2020]
  state.asks[id] = (state.asks[id] ?? 0) + 1
  const binding_status = state.asks[id] > state.pendingFor ? 'active' : 'pending_deployment'
  if (binding_status === 'active') state.enabled.push(id)
  return [200, { id, mtls_certificate_id: id, binding_status }]
}

function hyperdrives(state, method, id, sent) {
  if (method === 'GET') return [200, id === '' ? state.hyperdrives : state.hyperdrives.find((one) => one.id === id)]
  if (!state.enabled.includes(sent.mtls?.ca_certificate_id)) return [400, 2021]
  // It tries the way in before it saves anything.
  const refused = state.refuses[`${sent.origin.host}:${sent.origin.port}`]
  if (refused !== undefined) return [400, refused]
  const { password, ...origin } = sent.origin
  if (!opens(state, origin.user, password)) return [400, 2013]
  if (method === 'POST' && state.hyperdrives.some(({ name }) => name === sent.name)) return [409, 2017]
  const saved = { ...sent, origin, id: id || 'made-up-hyperdrive-new', ...state.savesInstead }
  state.hyperdrives = [...state.hyperdrives.filter((one) => one.id !== id), saved]
  return [200, saved]
}

/** The app's own login has whatever password Set up gave it last. Any other is the owner's. */
function opens(state, user, password) {
  if (!/^anvaya_app(\.|$)/.test(user)) return password === state.password
  if (!existsSync(`${file}.psql`)) return false
  const given = readFileSync(`${file}.psql`, 'utf8')
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line).sql)
  return setsPassword(given.at(-1), password)
}

function bucket(state, asked, name, sent) {
  if (!state.buckets.includes(name)) return [404, 10006]
  if (asked === 'GET domains/managed')
    return [200, { bucketId: 'made-up-bucket', domain: 'pub-made-up.r2.dev', enabled: state.isPublic }]
  if (asked === 'GET domains/custom') return [200, { domains: state.domains }]
  if (asked === 'PUT cors') {
    if (!sent.rules?.every(({ allowed }) => Array.isArray(allowed?.origins) && Array.isArray(allowed.methods)))
      return [400, 10040]
    state.cors = state.keepsOldRules ? state.cors : sent.rules
    return [200, {}]
  }
  if (asked === 'GET cors') return state.cors ? [200, { rules: state.cors }] : [404, 10059]
  return [404, 7003]
}
