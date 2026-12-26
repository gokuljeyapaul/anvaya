import { expect, it } from 'vitest'
import { arjunStartsACircle, PAATI, PAATI_LOGIN } from '../support/people'
import { fitsLargeLetters } from './support/family'
import { signsIn } from './support/play'
import type { Tab } from './support/chrome'
import { playsWithTwoPhones } from './support/two-phones'

const played = playsWithTwoPhones('who-am-i')

/** The first one whose words begin like this. */
async function chooses({ tab }: { tab: Tab }, step: string, words: string) {
  await expect.poll(() => tab.run(`document.querySelector('[data-step="${step}"]') !== null`)).toBe(true)
  await tab.run(`(() => {
    const field = document.querySelector('[data-step="${step}"]')
    field.value = [...field.options].find(({ text }) => text.startsWith('${words}')).value
    field.dispatchEvent(new Event('change', { bubbles: true }))
  })()`)
}

it('Arjun suggests who Kamala is, and only her yes says it to the circle', async () => {
  const { origin, local, arjun, other: kamala, told } = played()
  const { circle } = await arjunStartsACircle(local)
  await signsIn({ origin, arjun })
  const page = `${origin}/circles/${circle.id}`

  await arjun.open(`${page}/invite`)
  await arjun.types('invite.name', PAATI.name)
  await chooses(arjun, 'tag.what', 'Grandmother')
  await chooses(arjun, 'tag.whose', 'Arjun')
  await told('Arjun', 'says who Kamala is')
  await fitsLargeLetters(arjun)
  await arjun.taps('invite.go')
  const link = await arjun.reads('invite.link')

  await kamala.open(link)
  await kamala.types('join.email', PAATI_LOGIN.email)
  await kamala.types('join.password', PAATI_LOGIN.password)
  await kamala.taps('join.go')
  await kamala.sees('tag.agree')
  expect(await kamala.tab.run('document.body.innerText')).toContain('Grandmother of Arjun')
  await told('Kamala', 'is asked whether it is right')
  await arjun.open(page)
  await arjun.sees('circle.my-children')
  expect(await arjun.tab.run('document.body.innerText')).not.toContain('Grandmother')

  await kamala.taps('tag.agree')
  await kamala.sees('tag.saved')
  await kamala.taps('tag.go')
  await kamala.sees('tag.open')
  expect(await kamala.tab.run('document.body.innerText')).toContain('Grandmother of Arjun')
  await told('Kamala', 'finds it beside her name')

  await kamala.taps('tag.open')
  await chooses(kamala, 'tag.what', 'In my own words')
  await kamala.types('tag.words', 'The one with the filter coffee')
  await told('Kamala', 'says it in her own words')
  await fitsLargeLetters(kamala)
  await kamala.taps('tag.save')
  await kamala.sees('tag.saved')

  await arjun.open(page)
  await expect
    .poll(() => arjun.tab.run('document.body.innerText'), { timeout: 10_000 })
    .toContain('The one with the filter coffee')
  await told('Arjun', 'reads it')
  await arjun.taps('circle.person')
  await arjun.taps('report.tag')
  await arjun.sees('report.kind')
  expect(await arjun.tab.run('document.body.innerText')).toContain('What somebody is called in a circle')
}, 180_000)
