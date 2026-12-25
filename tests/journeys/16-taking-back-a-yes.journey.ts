import { expect } from 'vitest'
import { lastIn, records, theRamans, writes, asks } from './support/doings'
import { journey } from './support/journey'

journey(
  'Meera says yes to AI, and then takes it back',
  { rules: ['4.1', '11.11', '14.8'], needs: ['ai', 'rehearsal'] },
  async (all) => {
    const { say, place, phone, onlyTheseSee } = all
    const { arjun, meera, ravi, circle } = await theRamans(all)
    const inTamil = (letterId: string) => ({ letterId, language: 'ta-IN' }) as const

    say('She was never asked, so there is nothing to see. She says yes, and sees when she did.')
    expect((await meera.does('seeConsents')).items).toEqual([])
    await phone().cannot('setConsent', { kind: 'ai_processing', granted: true }, 'sign_in_required')
    await meera.does('setConsent', { kind: 'ai_processing', granted: true })
    expect((await meera.does('seeConsents')).items).toMatchObject([{ kind: 'ai_processing', granted: true }])

    say('She tells Arjun a story and writes him a letter. AI writes the one down and puts the other into Tamil.')
    const { thread } = await asks(arjun, circle, meera.id)
    const said = { kind: 'audio', audioId: await records(place, meera) } as const
    const { id: turnId } = await meera.does('reply', { threadId: thread.id, said })
    await onlyTheseSee({ kind: 'turn', id: turnId }, [arjun, meera])
    await arjun.does('confirmSpeaker', { turnId })
    const letter = await writes(meera, circle, arjun, { text: 'The mangoes came' })
    await onlyTheseSee({ kind: 'letter', id: letter.id }, [arjun, meera])
    await arjun.does('readLetterIn', inTamil(letter.id))
    await place.eventually(async () => {
      expect((await lastIn(ravi, thread.id)).understanding?.status).toBe('ready')
      expect((await arjun.does('seeLetterIn', inTamil(letter.id))).status).toBe('ready')
    })

    say('She takes her yes back. All that AI made is gone for everybody. Her voice and her words are as they were.')
    await meera.does('setConsent', { kind: 'ai_processing', granted: false })
    await place.eventually(async () => {
      for (const person of [arjun, ravi, meera]) {
        expect((await lastIn(person, thread.id)).understanding, `what AI made, for ${person.of}`).toBeNull()
      }
    })
    await arjun.cannot('seeLetterIn', inTamil(letter.id))
    await arjun.cannot('readLetterIn', inTamil(letter.id), 'ai_not_allowed')
    await onlyTheseSee({ kind: 'turn', id: turnId }, [arjun, meera, ravi])
    expect(await place.open((await ravi.does('play', { turnId })).url)).not.toBeNull()
    expect((await arjun.does('seeLetter', { letterId: letter.id })).text).toBe('The mangoes came')
    expect((await meera.does('seeConsents')).items).toMatchObject([{ kind: 'ai_processing', granted: false }])
  },
)
