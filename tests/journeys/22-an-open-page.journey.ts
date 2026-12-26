import { LIVE } from '@anvaya/shared'
import { expect } from 'vitest'
import { posts, theRamans } from './support/doings'
import { journey } from './support/journey'

journey(
  'Meera leaves the page open, and what Arjun takes back goes from it by itself',
  { rules: ['28.1', '28.2', '28.3', '28.4'] },
  async (all) => {
    const { say, place, home, phone } = all
    const { arjun, meera, nila, circle } = await theRamans(all)

    say('Arjun posts something. Meera opens the page, which keeps a line to Anvaya. So does Nila, next door.')
    const { id } = await posts(arjun, 'Mangoes are here', [circle])
    await place.eventually(() => meera.does('seePost', { postId: id }))
    const { next: since } = await meera.does('seeChanges')
    const [hers, nilas] = [await place.line(meera.cookies(), home), await place.line(nila.cookies(), home)]
    expect([hers.refused, nilas.refused]).toEqual([null, null])

    say('Nobody signed out gets such a line, and no other website gets one with Meera’s cookies.')
    expect((await place.line(phone().cookies(), home)).refused).not.toBeNull()
    expect((await place.line(meera.cookies(), home, 'https://example.com')).refused).not.toBeNull()

    say('Arjun takes it back. Meera’s page is told to ask, and hears what to take away. Nila’s hears nothing.')
    const before = hers.heard().length
    await arjun.does('deletePost', { postId: id })
    await place.eventually(() => {
      expect(hers.heard().length).toBeGreaterThan(before)
      return Promise.resolve()
    })
    expect(new Set(hers.heard()), 'the line never says what it is about').toEqual(new Set([LIVE.ring]))
    expect(nilas.heard()).toEqual([])
    expect((await meera.does('seeChanges', { since })).gone).toContainEqual({ kind: 'post', id })

    say('She signs out, and the line ends with it.')
    await meera.does('signOut')
    await place.eventually(() => {
      expect(hers.isOpen()).toBe(false)
      return Promise.resolve()
    })
  },
)
