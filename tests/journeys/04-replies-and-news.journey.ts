import { expect } from 'vitest'
import { appaTells, asks, invites, lastIn, records, theRamans } from './support/doings'
import { journey } from './support/journey'
import type { Person } from './support/person'

const newsOf = async (person: Person) =>
  (await person.does('seeNews')).items.map(({ kind, from }) => `${kind} from ${from.name ?? 'nobody'}`)

journey(
  'A question, a story and replies between people with accounts',
  { rules: ['5.1', '7.1', '8.3', '8.10', '10.2', '12.2'] },
  async (all) => {
    const { say, place, phone, onlyTheseSee } = all
    const { arjun, meera, ravi, nila, vikram, circle } = await theRamans(all)

    say('Arjun asks Meera, without a private link: she has an account. The question is between the two of them.')
    const { thread, expiresAt } = await asks(arjun, circle, meera.id, { text: 'Who taught you to swim?' })
    expect(expiresAt).toBeNull()
    await onlyTheseSee({ kind: 'thread', id: thread.id }, [arjun, meera])
    expect(await newsOf(meera)).toEqual(['question from Arjun'])
    expect(await newsOf(ravi)).toEqual([])

    say('Meera answers in her own voice. Only Arjun hears it until he says that it is her.')
    const said = { kind: 'audio', audioId: await records(place, meera) } as const
    await ravi.cannot('reply', { threadId: thread.id, said: { kind: 'text', text: 'It was me' } })
    const story = await meera.does('reply', { threadId: thread.id, said })
    await onlyTheseSee({ kind: 'turn', id: story.id }, [arjun, meera])
    await arjun.does('confirmSpeaker', { turnId: story.id })
    await onlyTheseSee({ kind: 'thread', id: thread.id }, [arjun, meera, ravi])
    const news = await newsOf(ravi)
    expect(news).toContain('story from Meera')

    say(
      'Meera adds a few words in writing. A reply stays between her and Arjun, so Ravi neither sees it nor can write one.',
    )
    const text = 'And you pushed me in!'
    const reply = await meera.does('reply', { threadId: thread.id, said: { kind: 'text', text } })
    await onlyTheseSee({ kind: 'turn', id: reply.id }, [arjun, meera])
    expect(JSON.stringify(await ravi.does('seeThread', { threadId: thread.id }))).not.toContain(text)
    await ravi.cannot('reply', { threadId: thread.id, said: { kind: 'text', text: 'Me too' } })

    say('Arjun has listened to the story only. The reply that came meanwhile is still new to him.')
    await arjun.does('markHeard', { threadId: thread.id, turnId: story.id })
    expect(await newsOf(arjun)).toEqual(['reply from Meera'])
    await arjun.does('markHeard', { threadId: thread.id, turnId: reply.id })
    expect(await newsOf(arjun)).toEqual([])

    say('Nila, who isn’t in the family, and Vikram, who no longer is, can’t hear, reply or even say that they heard.')
    for (const somebody of [nila, vikram]) {
      await somebody.cannot('seeThreads', { circleId: circle.id })
      await somebody.cannot('play', { turnId: story.id })
      await somebody.cannot('markHeard', { threadId: thread.id, turnId: story.id })
      await somebody.cannot('reply', { threadId: thread.id, said: { kind: 'text', text: 'Hello' } })
      expect(await newsOf(somebody)).toEqual([])
    }
    await phone().cannot('play', { turnId: story.id }, 'sign_in_required')

    say('Only Meera can delete her story. Then it is gone for all, and Arjun’s question is still there.')
    await arjun.cannot('deleteTurn', { turnId: story.id })
    await meera.does('deleteTurn', { turnId: story.id })
    await onlyTheseSee({ kind: 'turn', id: story.id }, [])
    expect((await arjun.does('seeThread', { threadId: thread.id })).turns.map(({ kind }) => kind)).toContain('question')
  },
)

journey(
  'Somebody who joins later hears what was told before, and Appa’s old link is of no use to anybody',
  { rules: ['3.2', '7.1', '8.2', '8.9'] },
  async (all) => {
    const { say, phone, onlyTheseSee } = all
    const family = await theRamans(all)
    const { arjun, meera, ravi, circle, appaId } = family

    say('Appa told a story. Arjun asks him again, and this time there is no link that opens without an account.')
    const { storyId, threadId } = await appaTells(all, family)
    const again = await asks(arjun, circle, appaId, { text: 'And what did Paati say?', withoutJoining: true })
    expect(again.expiresAt).toBeNull()
    await phone('Appa').cannot('seeThread', { threadId: again.thread.id }, 'sign_in_required')

    say('Kavya joins. She finds the story as the others do.')
    const kavya = await all.joins('Kavya', await invites(arjun, circle, 'Kavya'))
    await onlyTheseSee({ kind: 'turn', id: storyId }, [arjun, meera, ravi, kavya])
    expect((await lastIn(kavya, threadId)).hasAudio).toBe(true)
  },
)
