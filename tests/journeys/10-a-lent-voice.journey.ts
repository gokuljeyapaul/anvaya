import type { RequestInput } from '@anvaya/shared'
import { VOICE_PROMISES } from '@anvaya/shared'
import { expect } from 'vitest'
import { SAMPLE } from '../support/readings'
import { sends, theRamans } from './support/doings'
import { journey } from './support/journey'
import type { Person } from './support/person'

journey(
  'Meera lends her voice for a bedtime tale, and takes it back',
  { rules: ['16.1', '16.2', '16.3', '16.4', '16.5'], needs: ['ai'] },
  async (all) => {
    const { say, place, onlyTheseSee } = all
    const { arjun, meera, ravi, nila, vikram, circle } = await theRamans(all)
    const cousins = await meera.does('startCircle', { name: 'Cousins' })
    const [tale] = (await arjun.does('seeTales')).items
    const language = tale?.languages[0]?.language ?? 'en-IN'
    const what = { kind: 'tale', taleId: tale?.id ?? '' } as const
    const asksFor = async (person: Person, more: Partial<RequestInput<'askForReading'>> = {}) => {
      const wanted = { circleId: circle.id, what, language, voiceOf: meera.id, ...more }
      const { id: readingId } = await person.does('askForReading', wanted)
      return place.eventually(async () => {
        const reading = await person.does('seeReading', { readingId })
        if (reading.status !== 'ready') throw new Error('It is still being read')
        return reading
      })
    }

    say('Arjun would like a tale in Meera’s voice. She never lent it, so a standard voice reads.')
    expect((await meera.does('seeVoice')).voice).toBeNull()
    const standard = await asksFor(arjun)
    expect(standard).toMatchObject({ madeByAi: true, voice: { kind: 'standard' } })
    expect(await place.open(standard.url ?? '')).not.toBeNull()

    say('She records something for a post. That can never be used as a sample, however often she says yes.')
    const [understood, circleIds] = [[...VOICE_PROMISES], [circle.id]]
    const recording = await sends(place, meera, 'voice', ['audio/wav', () => SAMPLE])
    expect((await meera.tries('lendVoice', { mediaId: recording, circleIds, understood })).ok).toBe(false)

    say('She records a sample for just this, hears every promise, and lends her voice to the family only.')
    const sample = await sends(place, meera, 'voice_sample', ['audio/wav', () => SAMPLE])
    expect((await meera.tries('lendVoice', { mediaId: sample, circleIds, understood: understood.slice(1) })).ok).toBe(
      false,
    )
    expect((await arjun.tries('lendVoice', { mediaId: sample, circleIds, understood })).ok).toBe(false)
    await meera.does('lendVoice', { mediaId: sample, circleIds, understood })
    const lent = async (id: string) => (await meera.does('seeVoices', { circleId: id })).items.map(({ name }) => name)
    expect([await lent(circle.id), await lent(cousins.id)]).toEqual([['Meera'], []])
    await onlyTheseSee({ kind: 'file', id: sample }, [meera])

    say('Now the tale comes in her voice. It says that AI made it, and whose voice it is.')
    const hers = await asksFor(arjun)
    const label = { madeByAi: true, voice: { kind: 'copied', person: { personId: meera.id, name: 'Meera' } } }
    expect(await ravi.does('seeReading', { readingId: hers.id })).toMatchObject(label)
    await onlyTheseSee({ kind: 'reading', id: hers.id }, [arjun, meera, ravi])
    for (const somebody of [nila, vikram]) {
      await somebody.cannot('seeVoices', { circleId: circle.id })
      await somebody.cannot('seeReadings', { circleId: circle.id })
      await somebody.cannot('askForReading', { circleId: circle.id, what, language, voiceOf: meera.id })
    }

    say('Ravi can’t delete it, because he neither asked for it nor lent his voice. Arjun deletes the standard one.')
    await ravi.cannot('deleteReading', { readingId: hers.id })
    await arjun.does('deleteReading', { readingId: standard.id })
    await onlyTheseSee({ kind: 'reading', id: standard.id }, [])

    say('Meera takes her voice back. The sample and the tale in her voice are gone for everybody.')
    await meera.does('takeVoiceBack')
    await onlyTheseSee({ kind: 'reading', id: hers.id }, [])
    await onlyTheseSee({ kind: 'file', id: sample }, [])
    expect(await lent(circle.id)).toEqual([])
    expect((await meera.does('seeConsents')).items).toMatchObject([{ kind: 'voice_cloning', granted: false }])
  },
)
