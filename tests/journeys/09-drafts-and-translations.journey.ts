import type { RequestInput } from '@anvaya/shared'
import { expect } from 'vitest'
import { sends, theRamans } from './support/doings'
import { journey } from './support/journey'
import type { Person } from './support/person'

journey(
  'Arjun speaks a letter and photographs a recipe, and Meera reads the letter in Tamil',
  { rules: ['13.9', '14.6', '14.7', '14.8'], needs: ['ai', 'rehearsal'] },
  async (all) => {
    const { say, place, phone, onlyTheseSee } = all
    const { arjun, meera, ravi, nila, circle } = await theRamans(all)
    const draftOf = async (person: Person, mediaId: string) => {
      const { id: draftId } = await person.does('startLetterDraft', { mediaIds: [mediaId] })
      for (const somebody of [meera, nila]) await somebody.cannot('seeLetterDraft', { draftId })
      return place.eventually(async () => {
        const draft = await person.does('seeLetterDraft', { draftId })
        if (draft.status === 'waiting') throw new Error('It is still being written')
        return draft
      })
    }
    const to = { personId: meera.id }
    const letter = { circleId: circle.id, to, sendAs: 'now' } as const

    say('Arjun hasn’t allowed AI, so his recording isn’t written down.')
    const spoken = await sends(place, arjun, 'voice')
    await arjun.cannot('startLetterDraft', { mediaIds: [spoken] }, 'ai_not_allowed')
    await phone().cannot('startLetterDraft', { mediaIds: [spoken] }, 'sign_in_required')
    const notHers = await meera.tries('startLetterDraft', { mediaIds: [spoken] })
    expect(notHers.ok).toBe(false)
    const neverThere = [crypto.randomUUID()] as RequestInput<'startLetterDraft'>['mediaIds']
    expect(notHers, 'his file, as if it weren’t there').toEqual(
      await meera.tries('startLetterDraft', { mediaIds: neverThere }),
    )

    say('He allows it. The letter is written neatly, and nobody sees it before he sends it.')
    await arjun.does('setConsent', { kind: 'ai_processing', granted: true })
    const draft = await draftOf(arjun, spoken)
    expect(draft).toMatchObject({ status: 'ready', media: [{ id: spoken }] })
    expect(draft.text).toContain('the mangoes came')
    await onlyTheseSee({ kind: 'file', id: spoken }, [arjun])

    say('He sends it with his recording. Meera sees that a computer wrote it down.')
    const sent = await arjun.does('sendLetter', { ...letter, text: draft.text, mediaIds: [spoken], draftId: draft.id })
    await onlyTheseSee({ kind: 'letter', id: sent.id }, [arjun, meera])
    await onlyTheseSee({ kind: 'file', id: spoken }, [arjun, meera])
    expect(await meera.does('seeLetter', { letterId: sent.id })).toMatchObject({ text: draft.text, textFrom: 'speech' })
    await arjun.cannot('seeLetterDraft', { draftId: draft.id })

    say('A handwritten recipe is typed out for the whole circle. The picture of it goes along, though he left it out.')
    const page = await sends(place, arjun, 'page')
    const typed = await draftOf(arjun, page)
    const recipe = { text: typed.text, mediaIds: [], happened: null, circleIds: [circle.id], draftId: typed.id }
    const post = await arjun.does('createPost', recipe)
    await onlyTheseSee({ kind: 'post', id: post.id }, [arjun, meera, ravi])
    await onlyTheseSee({ kind: 'file', id: page }, [arjun, meera, ravi])
    expect(await ravi.does('seePost', { postId: post.id })).toMatchObject({ textFrom: 'pages', media: [{ id: page }] })

    say(
      'Meera asks for his letter in Tamil. She gets it beside his own words. Ravi, who can’t read the letter, can’t have it in Tamil.',
    )
    const inTamil = { letterId: sent.id, language: 'ta-IN' } as const
    await meera.does('readLetterIn', inTamil)
    const read = await place.eventually(async () => {
      const translation = await meera.does('seeLetterIn', inTamil)
      if (translation.status !== 'ready') throw new Error('It is still being translated')
      return translation
    })
    expect(read.text).toBe(`[ta-IN] ${draft.text ?? ''}`)
    expect((await meera.does('seeLetter', { letterId: sent.id })).text).toBe(draft.text)
    for (const somebody of [ravi, nila]) {
      await somebody.cannot('readLetterIn', inTamil)
      await somebody.cannot('seeLetterIn', inTamil)
    }

    say('Meera hasn’t allowed AI, so nobody has her answer translated.')
    const answer = await meera.does('sendLetter', {
      ...letter,
      to: { personId: arjun.id },
      text: 'Send more',
      mediaIds: [],
    })
    await onlyTheseSee({ kind: 'letter', id: answer.id }, [arjun, meera])
    await arjun.cannot('readLetterIn', { letterId: answer.id, language: 'ta-IN' }, 'ai_not_allowed')
  },
)
