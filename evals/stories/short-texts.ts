import type { Language } from '@anvaya/shared'
import { TOOTH } from './gentle'
import { at } from './types'
import type { Fact } from './types'

interface Translated {
  id: string
  from: Language
  to: Language
  lines: string[]
  english: string[]
  facts: Fact[]
  avoid: string[]
}

const RIVER = 'Appa, what games did you play by the river when you were small?'

/** A question on its way to the teller. */
export const RIVER_QUESTION: Translated = {
  id: 'question-about-the-river',
  from: 'en-IN',
  to: 'ta-IN',
  lines: [RIVER],
  english: [RIVER],
  facts: [at(0, 'அப்பா'), at(0, 'ஆத்த', 'ஆத்து', 'ஆற்ற', 'நதி'), at(0, 'விளையா'), at(0, 'சின்ன', 'சிறு', 'குழந்தை')],
  avoid: ['வங்கி'],
}

/** A Tamil story for a cousin who reads Hindi. */
export const TOOTH_IN_HINDI: Translated = {
  id: 'swallowed-tooth-in-hindi',
  from: 'ta-IN',
  to: 'hi-IN',
  lines: TOOTH.lines,
  english: TOOTH.english,
  facts: [
    at(0, 'छह', 'छः', 'छे', '6', '६'),
    at(1, 'मुरु', 'मुर', 'चकली'),
    at(1, 'दाँत', 'दांत'),
    at(2, 'निगल'),
    at(3, 'पेड़'),
    at(3, 'रो'),
    at(4, 'गोद'),
    at(4, 'हँस', 'हंस', 'मुस्कु'),
  ],
  avoid: ['मोमो', 'चटनी', 'मूंगफली', 'टूथपिक', 'स्तन', 'छाती'],
}

/** What Bulbul is asked to say: questions for a teller, and one line for a listener. */
export const READ_ALOUD: { id: string; language: Language; text: string }[] = [
  { id: 'river-tamil', language: 'ta-IN', text: 'அப்பா, நீங்க சின்ன வயசுல ஆத்துல என்ன விளையாட்டு விளையாடுவீங்க?' },
  { id: 'murukku-tamil', language: 'ta-IN', text: 'பாட்டி செஞ்ச முறுக்கு உங்களுக்கு ஞாபகம் இருக்கா?' },
  { id: 'diwali-hindi', language: 'hi-IN', text: 'पापा, बचपन में आप दिवाली कैसे मनाते थे?' },
  { id: 'pickle-telugu', language: 'te-IN', text: 'అమ్మమ్మ, మీరు ఆవకాయ ఎలా పెట్టేవారు?' },
  { id: 'tooth-english', language: 'en-IN', text: 'You swallowed your tooth, and Paati held you in her lap.' },
]

/** How a family would spell each word in English letters. Small differences are forgiven. */
export const SPELLED: { word: string; from: Language; as: [string, ...string[]] }[] = [
  { word: 'பல்', from: 'ta-IN', as: ['pal', 'pallu'] },
  { word: 'பாட்டி', from: 'ta-IN', as: ['paati', 'paatti'] },
  { word: 'தாத்தா', from: 'ta-IN', as: ['thatha', 'thaathaa'] },
  { word: 'முறுக்கு', from: 'ta-IN', as: ['murukku'] },
  { word: 'மடியில', from: 'ta-IN', as: ['madiyila', 'madiyil'] },
  { word: 'முந்தானை', from: 'ta-IN', as: ['mundhanai', 'munthanai'] },
  { word: 'வாழைப்பழம்', from: 'ta-IN', as: ['vazhaipazham', 'valaipalam'] },
  { word: 'கோலம்', from: 'ta-IN', as: ['kolam'] },
  { word: 'நிதானமே', from: 'ta-IN', as: ['nidhaname', 'nithaname'] },
  { word: 'மறுநாள்', from: 'ta-IN', as: ['marunaal'] },
  { word: 'दादी', from: 'hi-IN', as: ['dadi'] },
  { word: 'अजवाइन', from: 'hi-IN', as: ['ajwain', 'ajvain'] },
  { word: 'नानी', from: 'hi-IN', as: ['nani'] },
  { word: 'చెట్టు', from: 'te-IN', as: ['chettu'] },
  { word: 'ఆవకాయ', from: 'te-IN', as: ['avakaya', 'aavakaaya'] },
]
