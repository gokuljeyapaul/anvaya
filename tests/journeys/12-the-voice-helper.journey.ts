import type { HelperReply, Output, RequestInput } from '@anvaya/shared'
import { expect } from 'vitest'
import { invites, records, sends, theRamans, writes } from './support/doings'
import { journey } from './support/journey'
import type { Journey } from './support/journey'
import type { Person } from './support/person'

type Turn = RequestInput<'tellHelper'>['turn']

/** Presses the button and talks, as the page does. What waits for a yes goes along with the next words. */
async function talks({ place }: Journey, person: Person) {
  const { conversationId, says }: Output<'startHelper'> = await person.does('startHelper')
  let waits: HelperReply['pending'] = null
  const tell = async (turn: Turn) => {
    const reply = await person.does('tellHelper', { conversationId, turn })
    waits = reply.pending
    return reply
  }
  return {
    conversationId,
    greeting: says,
    waits: () => waits?.id ?? '',
    tell,
    says: async () => tell({ kind: 'said', audioId: await records(place, person), pendingId: waits?.id ?? null }),
    records: async () => {
      const mediaId = await sends(place, person, 'voice')
      return { mediaId, reply: await tell({ kind: 'recording', audioId: mediaId }) }
    },
  }
}

journey(
  'Kamala, who finds screens hard, talks to the voice helper',
  { rules: ['18.1', '18.2', '18.3', '18.4', '18.6'], needs: ['planted'] },
  async (all) => {
    const { say, place, phone, onlyTheseSee } = all
    const family = await theRamans(all)
    const { arjun, ravi, nila, circle } = family
    const kamala = await all.joins('Kamala', await invites(arjun, circle, 'Kamala'))

    say('Without a yes to AI there is no helper. She says yes, and there is one.')
    expect(await kamala.does('seeHelper')).toEqual({ isThere: false })
    await kamala.does('setConsent', { kind: 'ai_processing', granted: true })
    expect(await kamala.does('seeHelper')).toEqual({ isThere: true })

    say('Arjun has written to her, and to Ravi. She asks for news, and hears only of hers.')
    const hers = await writes(arjun, circle, kamala, { text: 'The mangoes came' })
    await writes(arjun, circle, ravi, { text: 'Don’t tell her about the party' })
    await onlyTheseSee({ kind: 'letter', id: hers.id }, [arjun, kamala])
    const words = ['Any new messages?', 'Play the one from Arjun', 'Send a message to Arjun', 'Maybe', 'Yes']
    place.planted.hears(...words)
    const talk = await talks(all, kamala)
    expect(talk.greeting).toMatch(/computer/i)
    expect((await talk.says()).news).toMatchObject([{ id: hers.id, from: 'Arjun' }])
    expect((await talk.says()).open).toMatchObject({ kind: 'letter', id: hers.id })

    say('She records a message for Arjun. The helper says who it is for and waits. "Maybe" sends nothing.')
    await talk.says()
    const { mediaId, reply } = await talk.records()
    expect(reply).toMatchObject({ wants: 'yes', pending: { kind: 'letter', to: 'Arjun' } })
    const letters = async (person: Person) =>
      (await person.does('seeLetters')).items.filter(({ text }) => text === null)
    await talk.says()
    expect(await letters(arjun)).toEqual([])

    say('"Yes." It goes in her own voice, to Arjun and nobody else.')
    await talk.says()
    const [sent] = await place.eventually(async () => {
      const found = await letters(arjun)
      expect(found).toHaveLength(1)
      return found
    })
    expect(sent?.media.map(({ id }) => id)).toEqual([mediaId])
    await onlyTheseSee({ kind: 'letter', id: sent?.id ?? '' }, [arjun, kamala])
    await onlyTheseSee({ kind: 'file', id: mediaId }, [arjun, kamala])

    say('Nobody else can talk in her conversation, or end it. Not even she can, on another phone.')
    const { conversationId } = talk
    const turn = { kind: 'choice', personId: arjun.id } as const
    const tablet = phone('Kamala’s tablet')
    if (kamala.login) await tablet.does('signIn', kamala.login)
    for (const other of [arjun, nila, tablet]) {
      await other.cannot('tellHelper', { conversationId, turn })
      await other.tries('endHelper', { conversationId })
    }
    await phone().cannot('startHelper', {}, 'sign_in_required')

    say('She says goodbye, and the conversation is over.')
    await kamala.does('endHelper', { conversationId })
    await kamala.cannot('tellHelper', { conversationId, turn })
  },
)

journey(
  'The helper breaks down in the middle, and the buttons still work',
  { rules: ['18.2', '18.7'], needs: ['planted'] },
  async (all) => {
    const { say, place } = all
    const { arjun, meera, circle } = await theRamans(all)
    await meera.does('setConsent', { kind: 'ai_processing', granted: true })

    say('Meera has recorded a message for Arjun when the helper stops hearing. She taps "Yes" instead of saying it.')
    place.planted.hears('Send a message to Arjun')
    const talk = await talks(all, meera)
    await talk.says()
    await talk.records()
    place.planted.breaks('hear', 'understand', 'read_aloud')
    const said = { kind: 'said', audioId: await records(place, meera), pendingId: talk.waits() } as const
    const { conversationId } = talk
    await meera.cannot('tellHelper', { conversationId, turn: said }, 'helper_unavailable')
    await talk.tell({ kind: 'tap', pendingId: talk.waits(), yes: true })
    await place.eventually(async () => {
      expect((await arjun.does('seeLetters')).items).toHaveLength(1)
    })
    place.planted.mends()

    say('After ten minutes the conversation has ended by itself. She writes the next letter by hand.')
    await place.minutesPass(11)
    await meera.cannot('tellHelper', { conversationId, turn: { kind: 'choice', personId: arjun.id } })
    await writes(meera, circle, arjun, { text: 'This one I typed' })
  },
)
