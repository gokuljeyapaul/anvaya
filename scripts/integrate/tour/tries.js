import { ARJUN, ON_TOUR } from '../made-up.js'
/** @import { Asked } from '../gaps.js' */
/** @import { Guide } from './guide.js' */

const ROUNDS_MAX = 9
const ONWARD = [
  '^(?:continue|next|done|go|go on|ok|okay|got it|skip|not now|later)$',
  'written it down',
  '^i ?(?:ha)?ve ',
]
const WITH_PASSWORD = 'password instead|with (?:an? |your )?(?:e-?mail|password)|e-?mail and password'

/** @param {string} method @param {RegExp} path @returns {(asked: Asked) => boolean} */
const worked = (method, path) => (asked) =>
  asked.method === method && path.test(asked.path) && asked.status >= 200 && asked.status < 300

/** @param {{ name: string, email: string, password: string }} who */
const isMe = ({ name, email, password }) => [
  { of: 'password', words: password },
  { of: 'e-?mail', words: email },
  { of: 'name|called', words: name },
]

/**
 * What everybody does at first, found by what is written on it and not by step names. The first name counts most.
 *
 * @typedef {{ says: string, names: string[], known: { of: string, words: string }[], isDone: (asked: Asked) => boolean }} Try
 * @type {Record<'signUp' | 'signIn' | 'start' | 'invite' | 'join', Try>}
 */
export const TRIES = {
  signUp: {
    says: 'Meena would like an account',
    names: [
      ...['sign up(?!.*passkey)', 'create (?:an? |your |my )?account', 'new here|get started|join anvaya'],
      ...[WITH_PASSWORD, '^(?:begin|start)$', ...ONWARD],
    ],
    known: isMe(ON_TOUR.MEENA),
    isDone: worked('POST', /^\/v1\/accounts$/),
  },
  start: {
    says: 'She starts a circle for her family',
    names: [
      '(?:start|create|begin|name) (?:an? |your |my |the )?(?:new )?(?:circle|family)',
      '^(?:start|create|begin)',
      ...ONWARD,
    ],
    known: [{ of: 'circle|family|name|call', words: 'Iyer family' }],
    isDone: worked('POST', /^\/v1\/circles$/),
  },
  invite: {
    says: 'And would like to invite her brother Ravi',
    names: [
      ...['some(?:one|body) new|new person', 'invit', '^\\+? ?add (?:some|an?|family|people|person|member)'],
      ...['famil|circle|people|members', ...ONWARD],
    ],
    known: [{ of: 'name|call|who', words: ON_TOUR.RAVI.name }],
    isDone: worked('POST', /^\/v1\/circles\/[^/]+\/invitations$/),
  },
  join: {
    says: 'Ravi would like to join',
    names: [WITH_PASSWORD, 'accept|join(?!.*(?:passkey|existing|already))', '^yes', ...ONWARD],
    known: isMe(ON_TOUR.RAVI),
    isDone: worked('POST', /^\/v1\/invitation\/accounts$/),
  },
  signIn: {
    says: 'Arjun would like to sign in',
    names: ['^(?:sign|log) ?in(?!.*passkey)', WITH_PASSWORD, 'sign in(?!.*passkey)', ...ONWARD],
    known: isMe(ARJUN),
    isDone: worked('POST', /^\/v1\/sessions$/),
  },
}

/**
 * Goes on until the backend has done it, and says where it can't. Gives back whether it worked.
 *
 * @param {Guide} guide
 * @param {Try} what
 */
export async function tries(
  { take, step, taps, fills, arrives, shows, requests, here },
  { says, names, known, isDone },
) {
  await step('try', says)
  const from = requests.length
  let tried = /** @type {string[]} */ ([])
  let was = (await arrives())?.text
  for (let round = 0; round < ROUNDS_MAX; round += 1) {
    if ((await fills(known)) > 0) tried = []
    const before = here()
    const tapped = await taps(names, tried)
    if (tapped === null) break
    const seen = await arrives()
    if (requests.slice(from).some(isDone)) {
      await shows(before)
      return true
    }
    tried = seen?.text === was ? [...tried, tapped] : [tapped]
    was = seen?.text
  }
  const isStuck = take.steps.at(-1)?.name !== 'tap'
  await step('stuck', `“${says}” ends here`, isStuck ? 'stuck' : 'same')
  return false
}
