import { expect, it } from 'vitest'
import { livesIn } from '../support/letters'
import { arjunStartsACircle, must } from '../support/people'
import { signsIn, talks } from './support/play'
import { playsWithTwoPhones } from './support/two-phones'

const played = playsWithTwoPhones('sharing')

/** A real picture, made by the browser itself, and chosen as from the phone. */
const CHOOSES_A_PICTURE = `(async () => {
  const canvas = Object.assign(document.createElement('canvas'), { width: 400, height: 300 })
  const paint = canvas.getContext('2d')
  paint.fillStyle = '#999'
  paint.fillRect(0, 0, 400, 300)
  const picture = await new Promise((done) => canvas.toBlob(done, 'image/jpeg'))
  const chosen = new DataTransfer()
  chosen.items.add(new File([picture], 'mango.jpg', { type: 'image/jpeg' }))
  const field = document.querySelector('[data-step="post.choose-picture"]')
  field.files = chosen.files
  field.dispatchEvent(new Event('change', { bubbles: true }))
})()`

it('Arjun shares his voice, a picture and words, changes them, and takes back what is on its way', async () => {
  const { origin, local, arjun, told } = played()
  const { arjun: call, circle } = await arjunStartsACircle(local)
  must(await call('startCircle', { name: 'Cousins' }))
  await signsIn({ origin, arjun })
  const width = () => arjun.tab.run('document.documentElement.scrollWidth')

  await arjun.holds(360, 640)
  await arjun.open(`${origin}/circles/${circle.id}`)
  await arjun.taps('post.open')
  await arjun.taps('post.record')
  await arjun.sees('post.stop')
  await talks()
  await arjun.taps('post.stop')
  await arjun.sees('post.play-back')
  await told('Arjun', 'has said it')
  await arjun.taps('post.way-picture')
  await arjun.tab.run(CHOOSES_A_PICTURE)
  await arjun.sees('post.file')
  await arjun.types('post.words', 'The first mango')
  await told('Arjun', 'adds a picture and words')
  await arjun.needsLetters(24)
  expect(await width()).toBe(360)
  await told('Arjun', 'needs large letters')
  await arjun.needsLetters(16)
  await arjun.taps('post.send')
  if (await arjun.isThere('post.agree')) await arjun.taps('post.agree')
  await arjun.sees('post.done')
  await told('Arjun', 'has shared it')
  await arjun.taps('post.done')

  await arjun.sees('thing.play')
  await arjun.sees('thing.file')
  expect(await arjun.says('thing.words')).toBe('The first mango')
  await told('Arjun', 'opens it')
  await arjun.taps('thing.change')
  await arjun.types('thing.new-words', ' of the year')
  await told('Arjun', 'changes it')
  await arjun.taps('thing.save')
  await expect.poll(() => arjun.says('thing.words')).toContain('of the year')
  await arjun.taps('thing.take-away')
  await arjun.taps('thing.yes-take-away')
  await arjun.sees('thing.gone')
  await told('Arjun', 'has deleted it')

  await arjun.open(`${origin}/post?circle=${circle.id}`)
  await arjun.taps('post.way-write')
  await arjun.types('post.words', 'Come home for Pongal')
  await arjun.taps('post.when-slow')
  await arjun.taps('post.send')
  await expect.poll(() => arjun.tab.run('document.body.innerText')).toContain('For slow post we need to know')
  await told('Arjun', 'is told whose city is missing')
  await livesIn(call, 'Arjun', ['Berlin', 'DE', 'Europe/Berlin'])
  await arjun.taps('post.when-day')
  const inThreeDays = new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10)
  await arjun.tab.run(`(() => {
    const field = document.querySelector('[data-step="post.day"]')
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(field, '${inThreeDays}')
    field.dispatchEvent(new Event('input', { bubbles: true }))
  })()`)
  await arjun.taps('post.send')
  await arjun.sees('post.done')
  await told('Arjun', 'has sent it for a day')
  await arjun.taps('post.done')
  await arjun.sees('thing.delivery')
  await told('Arjun', 'sees when it comes')
  await arjun.taps('thing.take-away')
  await arjun.taps('thing.yes-take-away')
  await arjun.sees('thing.gone')
}, 180_000)
