import { expect } from 'vitest'
import {
  appaTells,
  asks,
  lastIn,
  letterTo,
  linkIn,
  posts,
  QUESTION,
  records,
  theRamans,
  writes,
} from './support/doings'
import { journey } from './support/journey'
import { emailOf } from './support/person'

journey(
  'Arjun asks Appa by a private link, and Appa answers without an account',
  { rules: ['2.1', '3.1', '3.2', '3.3', '4.1', '5.1', '11.6'] },
  async (all) => {
    const { say, place, phone, onlyTheseSee } = all
    const { arjun, meera, ravi, nila, circle, appaId } = await theRamans(all)

    say('Meera doesn’t run the circle, so she can’t choose a link that needs no account. Arjun can.')
    const question = { circleId: circle.id, tellerId: appaId, question: { kind: 'text', text: QUESTION } } as const
    await nila.cannot('ask', { ...question, withoutJoining: false })
    expect((await meera.tries('ask', { ...question, withoutJoining: true })).ok).toBe(false)
    const { thread, linkUrl } = await arjun.does('ask', { ...question, withoutJoining: true })
    await onlyTheseSee({ kind: 'thread', id: thread.id }, [arjun])

    say('Appa opens the link. He sees the question and who asks, and nothing else of the family.')
    const appasPhone = phone('Appa', linkUrl)
    const asked = await appasPhone.does('seeQuestion')
    expect(asked).toMatchObject({ threadId: thread.id, askedBy: 'Arjun', tellerName: 'Appa' })
    await appasPhone.cannot('seeCircle', { circleId: circle.id }, 'sign_in_required')
    await appasPhone.cannot('seeThread', { threadId: thread.id }, 'sign_in_required')

    say('His phone asks how long he may talk. A story may take longer than an ordinary message.')
    const { messageSeconds, storySeconds } = await appasPhone.does('seeLimits')
    expect(storySeconds).toBeGreaterThanOrEqual(messageSeconds)

    say('He talks for a while and says no to AI. His phone loses the line and sends the same answer again.')
    const spare = await records(place, appasPhone, true)
    const audioId = await records(place, appasPhone, true)
    await appasPhone.does('answer', { audioId, aiAllowed: false })
    await appasPhone.does('answer', { audioId, aiAllowed: false })
    await appasPhone.cannot('seeQuestion', {}, 'link_unusable')
    await appasPhone.cannot('startAnswerUpload', { contentType: 'audio/wav', bytes: 100 }, 'link_unusable')
    await appasPhone.cannot('answer', { audioId: spare, aiAllowed: false }, 'link_unusable')

    say('Arjun can play it. Until he says that it is Appa, nobody else hears that there is a story.')
    const story = await place.eventually(() => lastIn(arjun, thread.id))
    expect(story).toMatchObject({ hasAudio: true, speakerConfirmed: false, understanding: null })
    const { url } = await arjun.does('play', { turnId: story.id })
    expect((await place.open(url))?.length).toBeGreaterThan(100)
    await onlyTheseSee({ kind: 'turn', id: story.id }, [arjun])
    await meera.cannot('play', { turnId: story.id })
    await meera.cannot('confirmSpeaker', { turnId: story.id })

    say('"That’s Appa," says Arjun. Now the whole circle hears it, and nobody outside.')
    await arjun.does('confirmSpeaker', { turnId: story.id })
    await onlyTheseSee({ kind: 'turn', id: story.id }, [arjun, meera, ravi])
    await meera.does('play', { turnId: story.id })
    const { items } = await meera.does('seeNews')
    expect(items.map(({ turnId }) => turnId)).toContain(story.id)
  },
)

journey(
  'A link that Arjun cancels, and one that Appa finds too late',
  { rules: ['2.2'], needs: ['time'] },
  async (all) => {
    const { say, place, phone } = all
    const { arjun, meera, circle, appaId } = await theRamans(all)
    const ask = () => asks(arjun, circle, appaId, { withoutJoining: true })

    say('Arjun sends a link and cancels it. Appa opens it and can do nothing with it.')
    const cancelled = await ask()
    await meera.cannot('cancelLink', { threadId: cancelled.thread.id })
    await arjun.does('cancelLink', { threadId: cancelled.thread.id })
    await phone('Appa', cancelled.linkUrl).cannot('seeQuestion', {}, 'link_unusable')

    say('Another waits in his pocket for more than a week, and doesn’t work any more either.')
    const late = await ask()
    await phone('Appa', late.linkUrl).does('seeQuestion')
    await place.daysPass(8)
    await phone('Appa', late.linkUrl).cannot(
      'startAnswerUpload',
      { contentType: 'audio/wav', bytes: 100 },
      'link_unusable',
    )

    say('Both questions still wait for a story, and only Arjun sees them.')
    const waiting = await arjun.does('seeThreads', { circleId: circle.id, waiting: true })
    expect(waiting.items.map(({ id }) => id).toSorted()).toEqual([cancelled.thread.id, late.thread.id].toSorted())
    expect((await meera.does('seeThreads', { circleId: circle.id, waiting: true })).items).toEqual([])
  },
)

journey(
  'Appa joins later, and Meera says "Yes, that’s them"',
  { rules: ['7.2', '9.5', '9.6', '9.7', '9.8'], needs: ['emails'] },
  async (all) => {
    const { say, place, onlyTheseSee } = all
    const family = await theRamans(all)
    const { arjun, meera, ravi, circle, appaId } = family

    say('Appa has told a story from his link. Then Meera writes him a letter that is only for him.')
    const { storyId } = await appaTells(all, family)
    const shared = await posts(meera, 'The jasmine is in flower', [circle])
    const secret = await writes(meera, circle, { id: appaId }, { text: 'Arjun must not know that I was ill' })
    await onlyTheseSee({ kind: 'letter', id: secret.id }, [meera])

    say('Arjun invites Appa by email, and Appa joins with a password.')
    const who = { kind: 'already_here', personId: appaId } as const
    await arjun.does('invite', { circleId: circle.id, email: emailOf(all, 'Raman'), who })
    const appa = await all.joins('Raman', linkIn(await place.emailsTo(emailOf(all, 'Raman')), 'join'), true)

    say('His story is still his. He sees what the circle shares, and isn’t told that anything waits for him.')
    expect((await appa.does('seeCircle', { circleId: circle.id })).members).toHaveLength(4)
    await onlyTheseSee({ kind: 'turn', id: storyId }, [arjun, meera, ravi, appa])
    await onlyTheseSee({ kind: 'post', id: shared.id }, [arjun, meera, ravi, appa])
    await onlyTheseSee({ kind: 'letter', id: secret.id }, [meera])
    expect((await appa.does('seeEnvelopes')).items).toEqual([])
    const him = { circleId: circle.id, personId: appa.id }
    expect(await meera.does('seeMember', him)).toMatchObject({ confirmed: 'waiting', invitedBy: { name: 'Arjun' } })
    const waits = await meera.does('seeLetter', { letterId: secret.id })
    expect(waits.deliveries?.map(({ status }) => status)).toEqual(['waits_for_you'])

    say(
      '"Not them," says Meera first, and can’t write to him at all. Ravi saying yes for himself opens nothing of hers.',
    )
    await meera.does('changeRelationship', { ...him, isThem: false })
    const again = letterTo(circle, appa, { text: 'Hello?' })
    await meera.cannot('sendLetter', again, 'said_not_them')
    await ravi.does('changeRelationship', { ...him, isThem: true })
    await onlyTheseSee({ kind: 'letter', id: secret.id }, [meera])

    say('Then she calls him, and it is him. "Yes, that’s them." Now he finds her letter.')
    expect(await meera.does('changeRelationship', { ...him, isThem: true })).toMatchObject({ confirmed: 'yes' })
    await onlyTheseSee({ kind: 'letter', id: secret.id }, [meera, appa])
    await meera.does('sendLetter', again)
  },
)

journey(
  'Arjun asks Meera in English, and she hears it in Hindi',
  { rules: ['2.3'], needs: ['ai', 'rehearsal'] },
  async (all) => {
    const { say, place, onlyTheseSee } = all
    const { arjun, meera, circle } = await theRamans(all)
    say('Meera reads Hindi. Arjun, who allows AI, asks her something in English.')
    const { name } = meera
    const profile = { name, city: null, timeZone: null, pictureId: null }
    await meera.does('updateProfile', { ...profile, language: 'hi-IN' })
    await arjun.does('setConsent', { kind: 'ai_processing', granted: true })
    const { thread } = await asks(arjun, circle, meera.id)

    say('She sees his words, and the same in Hindi with a voice. Arjun isn’t told that she got them so.')
    const hers = await place.eventually(async () => {
      const question = await lastIn(meera, thread.id, 'question')
      if (!question.readAloud) throw new Error('It is still being put into Hindi')
      return question
    })
    expect(hers).toMatchObject({ text: QUESTION, readAloud: { text: `[hi-IN] ${QUESTION}` } })
    expect(await place.open(hers.readAloud?.url ?? '')).not.toBeNull()
    expect((await lastIn(arjun, thread.id, 'question')).readAloud).toBeNull()
    await onlyTheseSee({ kind: 'thread', id: thread.id }, [arjun, meera])
  },
)
