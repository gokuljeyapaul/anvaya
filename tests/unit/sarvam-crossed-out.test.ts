import { expect, it } from 'vitest'
import { atOnce, productIn } from '../support/products'
import { block, createStandInProducts, parsed } from '../support/sarvam-products'

/** Several blocks on a page, or several pages. */
async function read(...pages: string[][]) {
  const sarvam = createStandInProducts()
  const blocks = pages.map((page) => page.map((text, i) => block(text, 'paragraph', i + 1)))
  sarvam.answers.set('results', () => Response.json(parsed(blocks)))
  return atOnce(() => productIn(sarvam.ai, 'pages').fetchReading('pages-1'))
}
const done = (text: string, ...doubtful: string[]) => ({ value: { status: 'done', text, doubtful } })

// Document AI puts a crossed-out word in square brackets, and its docs don't say so. The app asks the writer.
it('takes a word in square brackets out of the text, and keeps it to ask about', async () => {
  const page = 'Dear Meera,\nThe mangoes came on [Tuesday]\nWednesday,\n14 May.'
  expect(await read([page])).toEqual(done('Dear Meera,\nThe mangoes came on\nWednesday,\n14 May.', 'Tuesday'))
})

it.each([
  ['in the middle of a line', 'They came on [Tuesday] Wednesday.', 'They came on Wednesday.'],
  ['at the start of a line', 'Dear Meera,\n[Tuesday] Eat well.', 'Dear Meera,\nEat well.'],
  ['alone on a line', 'Dear Meera,\n[Tuesday]\nEat well.', 'Dear Meera,\nEat well.'],
  ['alone between paragraphs', 'Dear Meera,\n\n[Tuesday]\n\nEat well.', 'Dear Meera,\n\nEat well.'],
  ['first of all', '[Tuesday]\nEat well.', 'Eat well.'],
  ['last of all', 'Eat well.\n[Tuesday]', 'Eat well.'],
])('leaves no gap where it stood: %s', async (_where, page, text) => {
  expect(await read([page])).toEqual(done(text, 'Tuesday'))
})

it('keeps the paragraphs the writer made', async () => {
  const page = 'Dear Meera,\n\nThe [red] mangoes came.\n\nEat well.'
  expect(await read([page])).toEqual(done('Dear Meera,\n\nThe mangoes came.\n\nEat well.', 'red'))
})

it('gives several back in the order they were written, over all pages, each time they stand there', async () => {
  const { value } = await read(['Came [on Tuesday] late.', 'I [sold] ate [two] some.'], ['Eat [two] well.'])
  expect(value).toMatchObject({ status: 'done', doubtful: ['on Tuesday', 'sold', 'two', 'two'] })
  expect(value?.status === 'done' && value.text.split(/\s+/u).join(' ')).toBe('Came late. I ate some. Eat well.')
})

it('works in every script', async () => {
  expect(await read(['ராமர் [நேற்று] இன்று வந்தார்.'])).toEqual(done('ராமர் இன்று வந்தார்.', 'நேற்று'))
})

it.each([
  ['round brackets', 'The mangoes (12) came.'],
  ['brackets that never close', 'The [mangoes came.'],
  ['brackets that never open', 'The mangoes] came.'],
  ['brackets inside brackets', 'The [red [ripe] ones] came.'],
])('leaves %s as they are', async (_what, page) => {
  expect(await read([page])).toEqual(done(page))
})

it('never joins a bracket on one page with one on the next', async () => {
  const { value } = await read(['Dear [Meera'], ['Eat] well.'])
  expect(value).toMatchObject({ status: 'done', doubtful: [] })
  expect(value?.status === 'done' && value.text.split(/\s+/u).join(' ')).toBe('Dear [Meera Eat] well.')
})

it('still gives back a page with nothing but doubtful words on it', async () => {
  expect(await read(['[Tuesday]\n[Wednesday]'])).toEqual(done('', 'Tuesday', 'Wednesday'))
})
