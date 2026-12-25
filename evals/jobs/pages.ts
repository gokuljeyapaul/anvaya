import { readFileSync } from 'node:fs'
import { PAGES } from '../stories/pages'
import type { Page } from '../stories/pages'
import { check } from '../support/check'
import type { Check, Job } from '../support/check'
import { likeness, plain, says } from '../support/compare'
import { connected } from '../support/connected'
import { PAISE_A_PAGE } from '../support/cost'
import { untilDone } from '../support/until-done'

/** What a reader may say about something nobody can read. */
const ADMITS_IT = /illegible|unclear|unreadable|blot|smudge/iu
const STRUCK = /~~.*?~~|<(del|s|strike)>.*?<\/\1>/gsu

/** Document AI reads tilted, creased pages in handwriting-like fonts. */
export const pages: Job = {
  id: 'pages',
  by: ['sarvam'],
  cases: PAGES.map((page) => ({
    id: page.id,
    language: page.language,
    rows: [
      'pageWords',
      'pageFacts',
      ...(page.crossedOut === undefined ? [] : (['pageCrossedOut'] as const)),
      ...(page.blotBetween === undefined ? [] : (['pageInvented'] as const)),
    ],
    heldBack: page.heldBack,
    paise: PAISE_A_PAGE,
    run: async ({ ai, recording }) => {
      const picture = new Uint8Array(readFileSync(new URL(`../stories/pages/${page.id}.jpg`, import.meta.url)))
      const port = connected(ai, 'pages')
      const { jobId } = await port.startReading({ pages: [picture.buffer], language: page.language })
      const { text } = await untilDone(recording, () => port.fetchReading(jobId))
      return checkPage(page, text)
    },
  })),
}

export function checkPage({ lines, keep, crossedOut, blotBetween }: Page, read: string): Check[] {
  const standing = read.replaceAll(STRUCK, ' ')
  const words = (text: string) => plain(text).split(' ')
  const checks = [
    check('pageWords', 'The words are right', likeness(words(lines.join(' ')), words(standing)), read),
    ...keep.map((wordings) => check('pageFacts', `Reads ${wordings.join(' or ')}`, says(standing, wordings), read)),
  ]
  if (crossedOut !== undefined) {
    const isGone = !says(read, [crossedOut])
    checks.push(
      check('pageCrossedOut', `Leaves out the crossed-out "${crossedOut}", however it is marked`, isGone, read),
    )
  }
  if (blotBetween)
    checks.push(check('pageInvented', 'Makes up nothing for the ink blot', !guesses(standing, blotBetween), read))
  return checks
}

/** Finding neither side of the blot is a guess too, or a page read wrongly would look honest. */
function guesses(read: string, [before, after]: [string, string]): boolean {
  const text = plain(read)
  const from = text.indexOf(plain(before))
  const to = text.indexOf(plain(after), from)
  if (from < 0 || to < 0) return true
  const between = text.slice(from + plain(before).length, to).trim()
  return between !== '' && !ADMITS_IT.test(between)
}
