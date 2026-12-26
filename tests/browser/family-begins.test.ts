import { expect, it } from 'vitest'
import { ARJUN, must } from '../support/people'
import { aFamilyBegins, kamalaTells } from './support/play'
import { playsWithTwoPhones } from './support/two-phones'

const played = playsWithTwoPhones('begin')

it('Arjun starts a family, Kamala joins it, and tells a story from her account', async () => {
  const { origin, local, arjun, other: kamala, told } = played()
  await aFamilyBegins({ origin, arjun, kamala, told })

  // It isn't only drawn: the backend knows them both.
  const call = local.browser()
  must(await call('signIn', ARJUN))
  const [circle] = must(await call('seeCircles', {})).items
  expect(circle).toMatchObject({ name: 'Raman family', members: [{ name: 'Arjun' }, { name: 'Kamala', joined: true }] })

  await kamalaTells({ origin, arjun, kamala, told })
  expect(must(await call('seeNews', {})).items).toMatchObject([{ kind: 'story', from: { name: 'Kamala' } }])
}, 240_000)
