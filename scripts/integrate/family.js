import { AMMA, APPA, HER_STORY, KUTTIMA, WHERE_THEY_MET } from './made-up.js'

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
 * @param {{ arjun: Visitor, circle: any, appaId: string, visitor: (link?: string) => Visitor }} home
 */
export function familyOf({ arjun, circle, appaId, visitor }) {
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
    child: () => arjun.call('createChild', { circleId: circle.id, ...KUTTIMA }),
  }
  return {
    /** @param {string} story */
    comesFirst: async (story) => void (await before[story]?.()),
    /** The cookies of somebody who has come in, so that a phone of theirs can be signed in. @param {string} name */
    sessionOf: async (name) => (name === 'Arjun' ? arjun : ((await joined.get(name)) ?? arjun)).session(),
  }
}
