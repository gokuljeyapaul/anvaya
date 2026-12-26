// Loaded into a script before it starts. Stands in for GitHub's API and for the address of the live app, and lets every
// wait end at once. What it knows is in a file, so that it outlives one script.
/* global process, URL, Headers, Response */
const { readFileSync, writeFileSync } = require('node:fs')
const { syncBuiltinESMExports } = require('node:module')
const timers = require('node:timers/promises')

const { GITHUB_STATE: file } = process.env
const REPOSITORY = '/repos/nishthara/anvaya'
const BOT = { login: 'github-actions[bot]' }
timers.setTimeout = () => Promise.resolve()
syncBuiltinESMExports()

globalThis.fetch = (
  (others) =>
  async (input, init = {}) => {
    const { host, pathname, searchParams } = new URL(String(input))
    if (!['api.github.com', 'uploads.github.com', 'anvaya.dabll.ing'].includes(host)) return others(input, init)
    const state = JSON.parse(readFileSync(file, 'utf8'))
    if (host === 'anvaya.dabll.ing') {
      // One answer for all, or a list of them, whose last one stays.
      const answers = [state.health].flat()
      if (answers.length > 1) writeFileSync(file, JSON.stringify({ ...state, health: answers.slice(1) }))
      if (answers[0] === null) throw new Error('No answer')
      return Response.json(answers[0])
    }
    const { method = 'GET', headers, body } = init
    if (new Headers(headers).get('authorization') !== 'Bearer made-up-github-token')
      return Response.json({}, { status: 401 })
    const sent = body === undefined ? undefined : typeof body === 'string' ? JSON.parse(body) : { bytes: body.length }
    const path = pathname.replace(REPOSITORY, '')
    if (method !== 'GET') state.changes.push({ method, path, sent })
    if (state.refusesFilms && path.endsWith('/assets') && sent.bytes) return Response.json({}, { status: 500 })
    if (state.refusesFiles && path.endsWith('/assets')) {
      writeFileSync(file, JSON.stringify(state))
      return Response.json({}, { status: 500 })
    }
    const [status, answer] = answerTo(state, `${method} ${path}`, sent, searchParams)
    writeFileSync(file, JSON.stringify(state))
    return Response.json(answer, { status })
  }
)(globalThis.fetch)

function answerTo(state, asked, sent, search) {
  const [, id = '-'] = /\/(\d+|v[\d.]+|[0-9a-f]{40}\.\.\.main)(?:\/\w+)?$/.exec(asked) ?? []
  const answer = ANSWERS[asked.replace(id, '*')]
  return answer ? answer(state, id, sent, search) : [404, {}]
}

const ANSWERS = {
  'GET /releases': ({ releases }, _id, _sent, search) => [200, search.get('page') === '1' ? releases : []],
  'GET /issues': ({ issues }, _id, _sent, search) => [200, search.get('page') === '1' ? issues : []],
  'GET /pulls/*': ({ pulls }, id) => (pulls[id] ? [200, pulls[id]] : [404, {}]),
  'GET /git/ref/tags/*': ({ tags }, id) =>
    tags[id] ? [200, { object: { type: 'commit', sha: tags[id] } }] : [404, {}],
  'GET /actions/runs/*': ({ releases, runs }, id) => {
    if (runs[id]) return [200, runs[id]]
    const records = releases.flatMap(({ assets }) => assets.map(({ content }) => content))
    const record = records.find((one) => String(one?.run) === id)
    if (!record) return [404, {}]
    const how = { event: 'workflow_dispatch', head_branch: 'main', head_sha: record.commit }
    return [200, { ...how, path: '.github/workflows/release.yml' }]
  },
  'GET /actions/runs/*/jobs': ({ runs }, id) => {
    const went = (name) => ({ name, conclusion: 'success' })
    return [200, { jobs: runs[id]?.jobs ?? [went('put together'), went('release')] }]
  },
  'GET /compare/*': ({ compared }) => [200, { status: compared }],
  'GET /releases/assets/*': ({ releases }, id) => {
    const assets = releases.flatMap((release) => release.assets)
    return [200, assets.find((one) => String(one.id) === id).content]
  },
  'PATCH /releases/*': ({ releases }, id, sent) => [
    200,
    Object.assign(
      releases.find((one) => String(one.id) === id),
      sent,
    ),
  ],
  'POST /git/refs': ({ tags }, _id, { ref, sha }) => {
    const tag = ref.replace('refs/tags/', '')
    if (tags[tag]) return [422, {}]
    tags[tag] = sha
    return [201, {}]
  },
  'POST /releases': ({ releases }, _id, sent) => {
    const made = { ...sent, id: 900, author: BOT, assets: [], html_url: 'https://github.com/made-up-release' }
    made.upload_url = `https://uploads.github.com${REPOSITORY}/releases/900/assets{?name,label}`
    releases.push(made)
    return [201, made]
  },
  'POST /releases/*/assets': ({ releases }, id, sent, search) => {
    const number = 9000 + releases.flatMap(({ assets }) => assets).length
    const url = `https://api.github.com${REPOSITORY}/releases/assets/${number}`
    const asset = {
      id: number,
      name: search.get('name'),
      uploader: BOT,
      content: sent,
      url,
      created_at: new Date().toISOString(),
    }
    releases.find((one) => String(one.id) === id).assets.push(asset)
    return [201, asset]
  },
  'POST /issues': ({ issues }, _id, sent) => {
    issues.push({ ...sent, number: 77, user: BOT, html_url: 'https://github.com/made-up-issue' })
    return [201, issues.at(-1)]
  },
  'POST /issues/*/comments': () => [201, {}],
}
