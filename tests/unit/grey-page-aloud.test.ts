import { expect, it } from 'vitest'
import { PAGE_WORDS } from '../../web/src/flows/page-aloud'
import { wordsFrom } from '../../web/src/flows/words'
import { en } from '../../web-grey/src/copy/en'

it('shows on the page behind a private link just what the page says aloud', () => {
  const { openHint, seeHint, checkFirst, idle, ai, aiNote, chooseFirst, thanks } = wordsFrom(en.answer, null).words
  const [aloud, bySomebody] = [PAGE_WORDS['en-IN']?.parts, 'your family']
  expect(aloud).toEqual({
    open: [openHint, checkFirst],
    see: [seeHint, checkFirst],
    talk: [`${idle}.`],
    ask_ai: [ai, aiNote, chooseFirst],
    thanks: [`${thanks.title}.`, thanks.text({ name: bySomebody })],
  })
})
