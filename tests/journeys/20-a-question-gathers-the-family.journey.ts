import { expect } from 'vitest'
import { appaTells, asks, invites, lastIn, theRamans } from './support/doings'
import { journey } from './support/journey'
import type { Person } from './support/person'

const inWriting = (text: string) => ({ kind: 'text', text }) as const

journey(
  'Meera and Ravi add to Appa’s story, and Ravi’s car drives off with a story of its own',
  { rules: ['26.1', '26.2', '26.6', '26.7', '26.8', '26.11'] },
  async (all) => {
    const { say, onlyTheseSee } = all
    const family = await theRamans(all)
    const { arjun, meera, ravi, nila, vikram, circle } = family
    const { threadId, storyId } = await appaTells(all, family)
    const inIt = async (person: Person, id = threadId) => {
      const { threads } = await person.does('seeGathering', { threadId: id })
      return threads.flatMap(({ turns }) => turns.map(({ text }) => text))
    }

    say('Appa has told his story. Meera remembers it differently, and the whole circle hears her side.')
    const meeras = await meera.does('addSide', { threadId, said: inWriting('It was my tooth.') })
    await onlyTheseSee({ kind: 'turn', id: meeras.id }, [arjun, meera, ravi])
    for (const somebody of [nila, vikram]) {
      await somebody.cannot('addSide', { threadId, said: inWriting('Me too') })
      await somebody.cannot('seeGathering', { threadId })
    }

    say('Arjun thanks Meera for it. That stays between the two.')
    const thanks = await arjun.does('reply', { threadId: meeras.threadId, said: inWriting('I never knew') })
    await onlyTheseSee({ kind: 'turn', id: thanks.id }, [arjun, meera])

    say('Ravi writes about his car. He said no to AI, so nobody tells him that it sounds like something else.')
    const car = 'My new car is a red one, by the way.'
    await nila.cannot('seeSideHint', { threadId, text: car })
    expect(await ravi.does('seeSideHint', { threadId, text: car })).toEqual({ soundsLikeItsOwn: false })
    const ravis = await ravi.does('addSide', { threadId, said: inWriting(car) })
    expect(await inIt(meera)).toContain(car)

    say('On the timeline it is all one, and Ravi’s car brought it there.')
    const { items } = await meera.does('seeCircleTimeline', { circleId: circle.id })
    expect(items).toMatchObject([{ kind: 'question', gathering: { sides: 2, latest: { turnId: ravis.id } } }])

    say('Meera can’t send the car away. Arjun, who asked, can, and nobody hears more or less of it than before.')
    await meera.cannot('leaveGathering', { threadId: ravis.threadId })
    await arjun.does('leaveGathering', { threadId: ravis.threadId })
    expect(await inIt(meera)).not.toContain(car)
    expect(await inIt(meera, ravis.threadId)).toEqual([car])
    await onlyTheseSee({ kind: 'turn', id: ravis.id }, [arjun, meera, ravi])
    const { ledTo } = await meera.does('seeGathering', { threadId })
    expect(ledTo.map(({ id }) => id)).toEqual([ravis.threadId])

    say('Ravi hides Appa’s story from himself. From his own he isn’t told any more that it came from somewhere.')
    await ravi.does('report', { what: { kind: 'turn', id: storyId }, category: 'other' })
    await ravi.does('report', { what: { kind: 'turn', id: meeras.id }, category: 'other' })
    const question = await lastIn(arjun, threadId, 'question')
    await ravi.does('report', { what: { kind: 'turn', id: question.id }, category: 'other' })
    expect(await ravi.does('seeGathering', { threadId: ravis.threadId })).toMatchObject({
      startedFrom: null,
      ledTo: [],
    })
    await ravi.cannot('seeGathering', { threadId })
  },
)

journey(
  'Appa can’t remember, so Arjun asks Kamala instead',
  { rules: ['26.3', '26.4', '26.5', '26.10'] },
  async (all) => {
    const { say, onlyTheseSee } = all
    const { arjun, meera, ravi, nila, circle, appaId } = await theRamans(all)
    const kamala = await all.joins('Kamala', await invites(arjun, circle, 'Kamala'))
    const waitsFor = async (threadId: string) => {
      const { waitingFor } = await arjun.does('seeGathering', { threadId })
      return waitingFor.map(({ teller }) => teller.personId)
    }

    say('Appa doesn’t answer. Only Arjun can put his question to somebody else.')
    const first = (await asks(arjun, circle, appaId)).thread.id
    for (const somebody of [meera, nila]) {
      await somebody.cannot('handOver', { threadId: first, tellerId: kamala.id, withoutJoining: false })
    }
    const { thread } = await arjun.does('handOver', { threadId: first, tellerId: kamala.id, withoutJoining: false })
    await onlyTheseSee({ kind: 'thread', id: thread.id }, [arjun, kamala])
    await onlyTheseSee({ kind: 'thread', id: first }, [arjun])
    expect(await waitsFor(first)).toEqual([kamala.id])

    say('Kamala tells it. The circle hears her, and finds no trace of Appa having been asked.')
    const story = await kamala.does('reply', { threadId: thread.id, said: inWriting('You hid all the spoons.') })
    await arjun.does('confirmSpeaker', { turnId: story.id })
    await onlyTheseSee({ kind: 'turn', id: story.id }, [arjun, meera, ravi, kamala])
    const seen = await meera.does('seeGathering', { threadId: thread.id })
    expect(seen.threads.map(({ id }) => id)).toEqual([thread.id])
    expect(seen.waitingFor).toEqual([])

    say('Arjun asks Meera further about it. Ravi’s side doesn’t answer for her.')
    const question = { circleId: circle.id, tellerId: meera.id, question: inWriting('And where were you?') } as const
    const { thread: further } = await arjun.does('ask', { ...question, withoutJoining: false, gatheringId: seen.id })
    const side = await ravi.does('addSide', { threadId: thread.id, said: inWriting('I found one in 1999.') })
    expect(await waitsFor(thread.id)).toEqual([meera.id])
    await onlyTheseSee({ kind: 'thread', id: further.id }, [arjun, meera])

    say('Kamala takes her story back. Only that is gone. The question and Ravi’s side stay.')
    await kamala.does('deleteTurn', { turnId: story.id })
    await onlyTheseSee({ kind: 'turn', id: story.id }, [])
    await onlyTheseSee({ kind: 'turn', id: side.id }, [arjun, meera, ravi, kamala])
    await onlyTheseSee({ kind: 'thread', id: thread.id }, [arjun, meera, ravi, kamala])
  },
)
