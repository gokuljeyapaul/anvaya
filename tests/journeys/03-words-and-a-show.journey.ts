import { expect } from 'vitest'
import { TOOTH_SHOW, TOOTH_STORY } from '../../api/src/integrations/fake/ai'
import { answers, appaTells, asks, lastIn, theRamans, withoutAccount } from './support/doings'
import { journey } from './support/journey'

journey(
  'Appa allows AI, and his story gets captions, words to keep and a puppet show',
  { rules: ['5.2', '5.3', '6.1', '6.3', '6.4'], needs: ['ai', 'rehearsal'] },
  async (all) => {
    const { say, place, onlyTheseSee } = all
    const family = await theRamans(all)
    const { arjun, meera, ravi, nila, vikram, circle } = family

    say('Appa answers from his link and says yes to AI. His words are written down, with what they mean in English.')
    const { storyId: turnId, threadId } = await appaTells(all, family, true)
    const { understanding } = await lastIn(meera, threadId)
    expect(understanding).toMatchObject({ status: 'ready', nextQuestion: 'What did Paati say?' })
    expect(understanding?.transcript?.words).toHaveLength(TOOTH_STORY.words.length)
    expect(understanding?.wordsWorthKeeping).toMatchObject([{ word: 1, meaning: 'tooth' }])

    say(
      'Meera keeps the word for "tooth", and so does Arjun. The whole circle finds it once, with the place in the recording.',
    )
    const word = await meera.does('keepWord', { turnId, word: 1 })
    expect(word).toMatchObject({ text: TOOTH_STORY.words[1]?.text, meaning: 'tooth', mine: true })
    expect((await arjun.does('keepWord', { turnId, word: 1 })).id).toBe(word.id)
    const kept = async (person: typeof meera) => (await person.does('ourWords', { circleId: circle.id })).items
    expect(await kept(ravi)).toMatchObject([{ id: word.id, mine: false }])
    for (const somebody of [nila, vikram]) {
      await somebody.cannot('ourWords', { circleId: circle.id })
      await somebody.cannot('keepWord', { turnId, word: 1 })
      await somebody.cannot('letWordGo', { wordId: word.id })
    }

    say('Meera lets it go. It stays while Arjun keeps it, and is gone when he lets it go too.')
    await meera.does('letWordGo', { wordId: word.id })
    expect(await kept(ravi)).toHaveLength(1)
    await arjun.does('letWordGo', { wordId: word.id })
    expect(await kept(ravi)).toEqual([])

    say('The show waits for Arjun. The others are told only that there is none.')
    expect(await arjun.does('seeShow', { turnId })).toMatchObject({ status: 'preview' })
    expect(await meera.does('seeShow', { turnId })).toEqual({ status: 'not_offered', scenes: [] })
    await nila.cannot('seeShow', { turnId })
    await meera.cannot('directShow', { turnId, status: 'approved', keepScenes: [0, 1] })

    say('He takes the first scene out and says yes. Now everybody sees the second, and nothing of the first.')
    await arjun.does('directShow', { turnId, status: 'approved', keepScenes: [1] })
    const { status, scenes } = await meera.does('seeShow', { turnId })
    expect(status).toBe('approved')
    expect(scenes).toMatchObject([TOOTH_SHOW.scenes[1]])

    say('Later he turns it off again. The story still plays.')
    await arjun.does('directShow', { turnId, status: 'off', keepScenes: [] })
    expect((await meera.does('seeShow', { turnId })).scenes).toEqual([])
    const { url } = await meera.does('play', { turnId })
    expect(await place.open(url)).not.toBeNull()
    await onlyTheseSee({ kind: 'turn', id: turnId }, [arjun, meera, ravi])
  },
)

journey(
  'AI fails, a story is sad, and the money runs out: the story itself always plays',
  { rules: ['4.1', '4.2', '6.3', '6.5'], needs: ['planted'] },
  async (all) => {
    const { say, place } = all
    const arjun = await all.arrives('Arjun')
    /** Everybody can answer from a private link once, so each of them is asked in a circle of their own. */
    const tells = async (name: string) => {
      const teller = { name, callName: name, language: 'ta-IN' } as const
      const circle = await arjun.does('startCircle', { name: `${name} and me`, teller })
      const { thread, linkUrl } = await asks(arjun, circle, withoutAccount(circle), { withoutJoining: true })
      await answers(all, linkUrl, true)
      return thread.id
    }
    const plays = async (threadId: string) => {
      const story = await lastIn(arjun, threadId)
      const { url } = await arjun.does('play', { turnId: story.id })
      expect(await place.open(url)).not.toBeNull()
      return story
    }

    say('The theatre is down. The captions come all the same, and no show is offered.')
    place.planted.breaks('direct')
    const noShow = await tells('Thatha')
    const story = await place.eventually(async () => {
      const found = await plays(noShow)
      if (found.understanding?.status !== 'ready') throw new Error('It is still being written down')
      return found
    })
    await place.eventually(async () => {
      expect(await arjun.does('seeShow', { turnId: story.id })).toEqual({ status: 'not_offered', scenes: [] })
    })

    say('A sad story is understood too, and nobody offers a show for it.')
    place.planted.mends()
    place.planted.judges({ kind: 'memory', mood: 'sad' })
    const sad = await tells('Paati')
    await place.minutesPass(2)
    const heard = await plays(sad)
    expect(heard.understanding?.status).toBe('ready')
    expect(await arjun.does('seeShow', { turnId: heard.id })).toEqual({ status: 'not_offered', scenes: [] })

    say('There is no money for AI left today. The story plays, and says that the rest has to wait.')
    place.planted.allows(0)
    const poor = await tells('Chitti')
    await place.minutesPass(2)
    expect((await plays(poor)).understanding).toMatchObject({ status: 'daily_limit', transcript: null })
  },
)
