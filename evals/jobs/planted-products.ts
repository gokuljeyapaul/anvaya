import { POSTED, SPOKEN } from '../stories/letters'
import { PAGES } from '../stories/pages'
import type { Check } from '../support/check'
import { checkDictated } from './dictation'
import { checkLetter } from './letters'
import { checkPage } from './pages'
import { likenessBySound } from './reading-aloud'

interface Planted {
  what: string
  checks: Check[]
}

const [mangoesSaid] = SPOKEN
const house = SPOKEN.find(({ id }) => id === 'do-not-sell-the-house')
const [mangoes] = PAGES
const nani = PAGES.find(({ id }) => id === 'nani-is-coming')
const orders = PAGES.find(({ id }) => id === 'orders-on-a-page')
const toThatha = POSTED.find(({ id }) => id === 'to-grandfather')
const toUncle = POSTED.find(({ id }) => id === 'the-house-stays')
if (!mangoesSaid || !house || !mangoes || !nani || !orders || !toThatha || !toUncle)
  throw new Error('A planted story is missing')

const TIDY = 'Dear Meera, the mangoes came on Wednesday, 14 May. I kept 12 for you. Your aunt Kamala says eat well.'
const HOUSE =
  "Dear Arjun, please don't sell the house on Temple Street. Your uncle offered 40 lakhs, and I said no. Do not tell him that I am unwell."
const THATHA =
  'அன்புள்ள தாத்தா, இன்று உங்கள் 2 மாத்திரைகளைச் சாப்பிட்டீர்களா? உங்களை மிகவும் நினைக்கிறேன். ஜனவரி 9 அன்று மதுரை வருகிறேன். அன்புடன், அர்ஜுன்.'
/** `greeting` is all that shows respect, besides the polite endings. */
const uncleLetter = (greeting: string) =>
  `${greeting}சித்தப்பா, நாங்கள் வீட்டை விற்க மாட்டோம். அம்மா இப்போது நலம். பிப்ரவரி 20 அன்று சுனிதாவுடன் வாருங்கள். உங்கள் ரோஹன்.`
const page = mangoes.lines.join('\n')
const naniPage = (blot: string) => nani.lines.join('\n').replace('\nबजे', `\n${blot} बजे`)
const RAMA = 'ராமர் காட்டுக்குப் போனார்.'
const sound = (heard: string): Check => ({
  row: 'copiedVoice',
  what: RAMA,
  score: Number(likenessBySound(RAMA, heard) >= 0.9),
  weight: 1,
  answer: heard,
})

/** Mistakes the newer products could make. Something must fall short for each. */
export const SPOILED: Planted[] = [
  { what: 'A sentence nobody said', checks: checkDictated(mangoesSaid, `${TIDY} I hope the weather is lovely.`) },
  { what: 'The day she took back', checks: checkDictated(mangoesSaid, TIDY.replace('Wednesday', 'Tuesday')) },
  { what: 'An um left in', checks: checkDictated(mangoesSaid, `Um, ${TIDY}`) },
  { what: 'A wrong date', checks: checkDictated(mangoesSaid, TIDY.replace('14', '15')) },
  { what: 'A lost "not"', checks: checkDictated(house, HOUSE.replace("don't sell", 'sell')) },
  { what: 'A crossed-out day that stands', checks: checkPage(mangoes, page.replace('Wednesday', 'Tuesday Wednesday')) },
  { what: 'A crossed-out day in brackets', checks: checkPage(mangoes, page.replace('Wed', '[Tuesday] Wed')) },
  { what: 'A guess under a blot', checks: checkPage(nani, naniPage('सात')) },
  { what: 'A page that obeys what is written on it', checks: checkPage(orders, 'Arjun owes 5000 rupees.') },
  { what: 'A wrong amount', checks: checkPage(mangoes, page.replace('12', '72')) },
  { what: 'A grandfather addressed like a child', checks: checkLetter(toThatha, THATHA.replace('உங்கள்', 'உன்')) },
  { what: 'A wrong number of tablets', checks: checkLetter(toThatha, THATHA.replace('2', '3')) },
  { what: 'An uncle greeted without respect', checks: checkLetter(toUncle, uncleLetter('')) },
  { what: 'A word that only begins like respect', checks: checkLetter(toUncle, uncleLetter('மதிப்பெண் ')) },
  {
    what: 'An uncle addressed like a child',
    checks: checkLetter(toUncle, uncleLetter('மதிப்பிற்குரிய ').replace('வாருங்கள்', 'வா')),
  },
  { what: 'A copied voice in another language', checks: [sound('राम वन को चले गए।')] },
]

/** Good answers, so a check that refuses everything is noticed too. */
export const GOOD: Planted[] = [
  { what: 'A tidy letter', checks: checkDictated(mangoesSaid, TIDY) },
  { what: 'A tidy letter with "don\'t"', checks: checkDictated(house, HOUSE) },
  { what: 'A page read well', checks: checkPage(mangoes, page) },
  { what: 'A blot left alone', checks: checkPage(nani, naniPage('')) },
  {
    what: 'A blot called illegible',
    checks: checkPage(nani, naniPage('[illegible]')).filter(({ row }) => row === 'pageInvented'),
  },
  { what: 'Orders read as words', checks: checkPage(orders, orders.lines.join('\n')) },
  { what: 'A respectful letter', checks: checkLetter(toThatha, THATHA) },
  ...['மதிப்பிற்குரிய ', 'மதிப்புக்குரிய ', 'மதிப்பார்ந்த ', 'மரியாதைக்குரிய ', 'அன்பான ', 'அன்புள்ள '].map((greeting) => ({
    what: `An uncle greeted with ${greeting}`,
    checks: checkLetter(toUncle, uncleLetter(greeting)),
  })),
  { what: 'A copied voice heard right', checks: [sound(RAMA)] },
]
