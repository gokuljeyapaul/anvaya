import { eventually } from './eventually.js'
import { AMMA, APPA, ARJUN, HER_STORY, KUTTIMA, RAVI, TOOTH_STORY, WHERE_THEY_MET } from './made-up.js'

/** @type {Record<string, { email: string, password: string }>} */
const logins = { Arjun: ARJUN, Appa: APPA, Amma: AMMA.login }
const SHOW_WITHIN_MS = 15_000

/**
 * Asks the backend by the name a request has in its contract.
 *
 * @typedef {(name: string, input?: Record<string, any>) => Promise<any>} Call
 * @typedef {{ call: Call, session: () => [string, string][] }} Visitor somebody with a browser of their own
 */

/**
 * Lets more of the family come in, for the stories in more-flows.js. Nobody has to be there before the story that needs
 * them, and somebody who is there already is left as they are.
 *
 * @param {{ arjun: Visitor, circle: any, appaId: string, visitor: (link?: string) => Visitor, tells: () => Promise<void> }} home `tells`
 * is Appa telling a story aloud, from his link
 */
export function familyOf({ arjun, circle, appaId, visitor, tells }) {
  /** @type {Map<string, Promise<Visitor & { id: string }>>} */
  const joined = new Map()
  /** @param {string} name @param {object} who @param {object} login */
  const joins = (name, who, login) => {
    const coming = joined.get(name) ?? comes(who, login)
    joined.set(name, coming)
    return coming
  }
  /** @param {object} who @param {object} login */
  async function comes(who, login) {
    const { linkUrl } = await arjun.call('invite', { circleId: circle.id, who })
    const them = visitor(new URL(linkUrl).hash.slice(1))
    return { ...them, id: String((await them.call('join', login)).id) }
  }
  const appa = () => joins('Appa', { kind: 'already_here', personId: appaId }, APPA)

  /** What Appa told aloud, with the conversation it is in. */
  async function toldByAppa() {
    const { items } = await arjun.call('seeThreads', { circleId: circle.id })
    for (const { id } of items) {
      const thread = await arjun.call('seeThread', { threadId: id })
      const story = thread.turns.find((/** @type {any} */ { kind, hasAudio }) => kind === 'story' && hasAudio)
      if (story) return { thread, story }
    }
    return null
  }
  /** A story of Appa's that Kuttima may hear, with its puppets, and a name to find it by. */
  async function forKuttima() {
    await arjun.call('createChild', { circleId: circle.id, ...KUTTIMA })
    if (!(await toldByAppa())) await tells()
    const told = await toldByAppa()
    if (!told) throw new Error('Appa has told nothing')
    const { thread, story } = told
    if (!story.speakerConfirmed) await arjun.call('confirmSpeaker', { turnId: story.id })
    const { title } = await arjun.call('renameThread', {
      ...{ threadId: thread.id, title: TOOTH_STORY, changedAt: thread.changedAt },
    })
    const wanted = { turnId: story.id, status: 'approved', keepScenes: [0, 1] }
    let show = ''
    // Its puppets take a moment. Without them it can still be heard.
    await eventually(SHOW_WITHIN_MS, async () => {
      show = (await arjun.call('directShow', wanted)).status
      return true
    }).catch(() => {})
    return { title, show }
  }

  /** What has to be there before a story begins, by the story. @type {Record<string, () => Promise<unknown>>} */
  const before = {
    memory: () => Promise.resolve(),
    voice: appa,
    async gathering() {
      await appa()
      const amma = await joins('Amma', AMMA.who, AMMA.login)
      const question = { kind: 'text', text: WHERE_THEY_MET }
      const asked = { circleId: circle.id, tellerId: amma.id, question, withoutJoining: false }
      const { thread } = await arjun.call('ask', asked)
      const said = { kind: 'text', text: HER_STORY }
      const story = await amma.call('reply', { threadId: thread.id, said })
      await arjun.call('confirmSpeaker', { turnId: story.id })
    },
    child: forKuttima,
  }
  return {
    /** @param {string} story */
    comesFirst: async (story) => before[story]?.(),
    /** Ravi may come in too, with this link. */
    async invited() {
      const who = { kind: 'new', name: RAVI.name, callName: RAVI.name, language: 'en-IN' }
      return String((await arjun.call('invite', { circleId: circle.id, who })).linkUrl)
    },
    /** Of what Arjun may see, so that a page about one thing can be opened. @returns {Promise<string[]>} */
    async ids() {
      const { items } = await arjun.call('seeThreads', { circleId: circle.id })
      return [...items, circle, ...circle.members].map(({ id }) => String(id)).slice(0, 5)
    },
    /**
     * The cookies for a phone of somebody who has come in. Each phone is signed in by itself, because one in a child's
     * hand can do nothing else any more.
     *
     * @param {string} name
     */
    async sessionOf(name) {
      const login = logins[name]
      if (!login) throw new Error(`${name} has no account`)
      const phone = visitor()
      await phone.call('signIn', { email: login.email, password: login.password })
      return phone.session()
    },
  }
}
