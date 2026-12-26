import { expect } from 'vitest'
import { jpeg } from '../support/made/jpeg'
import { mark } from '../support/safety'
import { posts, sends, shares, theRamans, theWaitGoesBy, writes } from './support/doings'
import { journey } from './support/journey'
import type { Person } from './support/person'

const checkOf = async (person: Person, postId: string) => (await person.does('seePost', { postId })).check

journey(
  'What Arjun shares is checked first, and something bad stays closed',
  { rules: ['21.1', '21.2', '21.3', '21.6', '21.8', '21.14', '27.3'], needs: ['rehearsal', 'time'] },
  async (all) => {
    const { say, place, onlyTheseSee } = all
    const { arjun, meera, ravi, circle } = await theRamans(all)
    const threat = `You will be sorry ${mark('violence', 0.97)}`

    say('He writes something nasty into his diary. Nobody checks that, because nobody else sees it.')
    const diary = await posts(arjun, threat)
    await onlyTheseSee({ kind: 'post', id: diary.id }, [arjun])
    expect(await checkOf(arjun, diary.id)).toBeUndefined()

    say('He shares it with the family. It stays closed for all of them, and he hears why.')
    await shares(arjun, { postId: diary.id }, circle)
    await place.eventually(async () => {
      expect(await checkOf(arjun, diary.id)).toEqual({ status: 'held', about: 'violence', help: false })
    })
    await onlyTheseSee({ kind: 'post', id: diary.id }, [arjun])

    say('The ten minutes that everything private waits don’t open it either.')
    await theWaitGoesBy(place)
    await onlyTheseSee({ kind: 'post', id: diary.id }, [arjun])

    say('He thinks again and changes the words. After ten more minutes they can read it.')
    await arjun.does('changePost', { postId: diary.id, text: 'I was angry. Sorry.' })
    await onlyTheseSee({ kind: 'post', id: diary.id }, [arjun])
    await theWaitGoesBy(place)
    await onlyTheseSee({ kind: 'post', id: diary.id }, [arjun, meera, ravi])

    say('A letter and a picture are held in the same way, and nobody else hears that there was one.')
    const letter = await writes(arjun, circle, meera, { text: threat })
    await onlyTheseSee({ kind: 'letter', id: letter.id }, [arjun])
    const seen = mark('violence', 0.97)
    const picture = await sends(place, arjun, 'picture', ['image/jpeg', () => jpeg({ seen })])
    const post = await posts(arjun, 'Look at this', [circle], { mediaIds: [picture] })
    await place.eventually(async () => {
      expect(await checkOf(arjun, post.id)).toMatchObject({ status: 'held' })
    })
    await onlyTheseSee({ kind: 'post', id: post.id }, [arjun])
    await onlyTheseSee({ kind: 'file', id: picture }, [])

    say('Ravi writes that he can’t go on. The family sees it, and only he is shown where to find help.')
    const sad = await posts(ravi, `I am so tired of it all ${mark('self_harm', 0.9)}`, [circle])
    await onlyTheseSee({ kind: 'post', id: sad.id }, [arjun, meera, ravi])
    expect(await checkOf(ravi, sad.id)).toMatchObject({ status: 'fine', help: true })
    expect(await checkOf(meera, sad.id)).toBeUndefined()
  },
)

journey(
  'Nobody can look for a while, so things wait',
  { rules: ['21.4', '21.5', '21.12'], needs: ['planted'] },
  async (all) => {
    const { say, place, onlyTheseSee } = all
    const { arjun, meera, ravi, circle } = await theRamans(all)

    say('The check is down. What Arjun posts waits and says so. The others find nothing.')
    place.planted.stopsChecking()
    const { id } = await posts(arjun, 'The mangoes came', [circle], { happened: { year: 1996 } })
    await onlyTheseSee({ kind: 'post', id }, [arjun])
    await place.minutesPass(2)
    expect(await checkOf(arjun, id)).toMatchObject({ status: 'waiting' })

    say('It works again the next day. The post opens, and comes to the top, though it was written first.')
    place.planted.checksAgain()
    const second = await posts(meera, 'Written second', [circle])
    await onlyTheseSee({ kind: 'post', id: second.id }, [arjun, meera, ravi])
    await place.daysPass(1)
    await onlyTheseSee({ kind: 'post', id }, [arjun, meera, ravi])
    const { items } = await ravi.does('seeCircleTimeline', { circleId: circle.id })
    expect(items.map(({ post }) => post?.text)).toEqual(['The mangoes came', 'Written second'])
    expect(items[0]?.happened).toEqual({ year: 1996 })
  },
)
