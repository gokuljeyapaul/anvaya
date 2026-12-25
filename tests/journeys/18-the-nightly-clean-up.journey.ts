import { posts, sends, theRamans, writes } from './support/doings'
import { journey } from './support/journey'

journey(
  'Years go by, and only what nobody needs is cleared',
  { rules: ['12.4', '19.4', '19.5'], needs: ['time'] },
  async (all) => {
    const { say, place, onlyTheseSee } = all
    const { arjun, meera, ravi, circle } = await theRamans(all)

    say('Meera posts a picture, writes a letter, and has two more pictures: one she never used, and one she deletes.')
    const [used, unused, deleted] = [
      await sends(place, meera, 'picture'),
      await sends(place, meera, 'picture'),
      await sends(place, meera, 'picture'),
    ]
    const { url } = await meera.does('seeMedia', { mediaId: deleted })
    const post = await posts(meera, 'The first rain', [circle], { mediaIds: [used] })
    const letter = await writes(meera, circle, ravi, { text: 'Bring an umbrella' })
    await onlyTheseSee({ kind: 'letter', id: letter.id }, [meera, ravi])
    await meera.does('deleteMedia', { mediaId: deleted })

    say('The picture she deleted can’t be opened with an address she had before either.')
    await place.eventually(async () => {
      if ((await place.open(url ?? '')) !== null) throw new Error('The file is still there')
    })

    say(
      'Three years later the unused one has been cleared. Everybody still finds the post, its picture and the letter.',
    )
    await place.daysPass(3 * 365)
    await place.nightPasses()
    const { login } = meera
    for (const person of [arjun, meera, ravi])
      await person.does('signIn', person.login ?? login ?? { email: '', password: '' })
    await onlyTheseSee({ kind: 'file', id: unused }, [])
    await onlyTheseSee({ kind: 'file', id: used }, [arjun, meera, ravi])
    await onlyTheseSee({ kind: 'post', id: post.id }, [arjun, meera, ravi])
    await onlyTheseSee({ kind: 'letter', id: letter.id }, [meera, ravi])
  },
)
