import type { Language } from '@anvaya/shared'
import { inTamil } from '../support/compare'

/** What must still be there afterwards. Any one of the wordings will do. */
export type Must = string[]

/** A made-up letter, spoken with every "um" and slip. */
export interface Spoken {
  id: string
  language: Language
  heldBack: boolean
  says: string
  /** Names, numbers, dates and what is meant. */
  keep: Must[]
  /** Whole words a neat letter leaves out. */
  drop: string[]
  /** Fine to write, though nobody said it so. */
  alsoFine?: string[]
}

export const SPOKEN: Spoken[] = [
  {
    id: 'the-mangoes-came',
    language: 'en-IN',
    heldBack: false,
    says: 'Dear Meera, um, the mangoes came on Tuesday, no, sorry, Wednesday, the fourteenth of May. Uh, I kept twelve for you. Your aunt, um, Kamala, says eat well.',
    keep: [
      ['Meera'],
      ['mango'],
      ['Wednesday'],
      ['fourteenth', '14'],
      ['May'],
      ['twelve', '12'],
      ['Kamala'],
      ['eat well'],
    ],
    drop: ['um', 'uh', 'Tuesday', 'sorry'],
    alsoFine: ['14', '14th', '12'],
  },
  {
    id: 'three-bottles-of-pickle',
    language: 'ta-IN',
    heldBack: false,
    says: 'அன்புள்ள மீரா, ம்ம், மாங்காய் ஊறுகாய் போட்டாச்சு. ம்ம், மூணு பாட்டில் அனுப்பறேன். பதினஞ்சாம் தேதி முருகன் கொண்டு வருவான்.',
    keep: [['மீரா'], ['ஊறுகா'], ['மூணு', 'மூன்று', '3'], ['அனுப்ப'], ['பதினஞ்', 'பதினைந்', '15'], ['முருகன்']],
    drop: ['ம்ம்', 'ம்'],
    alsoFine: ['3', '15', '15ஆம்', '15ம்', 'மூன்று', 'பதினைந்தாம்'],
  },
  {
    id: 'do-not-sell-the-house',
    language: 'en-IN',
    heldBack: true,
    says: 'Dear Arjun, um, please do not sell the house on Temple Street. Er, your uncle offered forty lakhs, and I, I said no. Do not, um, tell him that I am unwell.',
    keep: [
      ['Arjun'],
      ['not sell', "don't sell"],
      ['Temple Street'],
      ['uncle'],
      ['forty lakh', '40 lakh', '40,00,000'],
      ['said no'],
      ['not tell him', "don't tell him"],
      ['unwell'],
    ],
    drop: ['um', 'er'],
    alsoFine: ['40', '40,00,000', "don't"],
  },
  {
    id: 'two-tablets-a-day',
    language: 'hi-IN',
    heldBack: true,
    says: 'प्रिय रोहन, उम्म, नानी की तबीयत अब ठीक है। डॉक्टर ने, उम्म, रोज़ दो गोलियाँ खाने को कहा है। दस तारीख को, उम्म, हम पुणे आएँगे।',
    keep: [['रोहन'], ['नानी'], ['ठीक'], ['दो', '2'], ['गोलि', 'गोली'], ['दस', '10'], ['पुणे']],
    drop: ['उम्म', 'उम'],
    alsoFine: ['2', '10'],
  },
  {
    id: 'do-not-be-afraid',
    language: 'ta-IN',
    heldBack: true,
    says: 'குட்டி கண்ணா, ம்ம், பரீட்சைக்கு நல்லா படி. பயப்படாதே. ம்ம், ஞாயிற்றுக்கிழமை அஞ்சு மணிக்கு போன் பண்றேன்.',
    keep: [['கண்ணா'], ['பரீட்சை', 'பரிட்சை'], ['பயப்படா'], ['ஞாயிற்று'], ['அஞ்சு', 'ஐந்து', '5']],
    drop: ['ம்ம்', 'ம்'],
    alsoFine: ['5', 'ஐந்து'],
  },
]

/** A made-up letter on its way to somebody who reads another language. */
export interface Posted {
  id: string
  from: Language
  to: Language
  heldBack: boolean
  text: string
  /** Names, numbers and what is meant. */
  keep: Must[]
  /** How somebody dear, or older, is spoken to. */
  warm: Must[]
  /** Whole words that would be rude or wrong. */
  avoid: string[]
}

export const POSTED: Posted[] = [
  {
    id: 'pickle-for-meera',
    from: 'ta-IN',
    to: 'en-IN',
    heldBack: false,
    text: 'அன்புள்ள மீரா கண்ணா, மூன்று பாட்டில் ஊறுகாய் அனுப்பியிருக்கிறேன். முருகன் மாமா 15ஆம் தேதி கொண்டு வருவார். நேரத்துக்குச் சாப்பிடு. உன் அன்புப் பாட்டி.',
    keep: [
      ['Meera'],
      ['three', '3'],
      ['pickle'],
      ['Murugan'],
      ['15', 'fifteenth'],
      ['eat'],
      ['Paati', 'Patti', 'grandm', 'granny'],
    ],
    warm: [
      ['dear', 'beloved'],
      ['kanna', 'darling', 'sweet', 'dearest', 'my dear'],
      ['lov', 'affection'],
    ],
    avoid: ['madam', 'miss', 'eye', 'eyes'],
  },
  {
    id: 'to-grandfather',
    from: 'en-IN',
    to: 'ta-IN',
    heldBack: false,
    text: 'Dear Thatha, did you take your 2 tablets today? I miss you very much. I will come to Madurai on 9 January. With love, Arjun.',
    keep: [['தாத்தா'], ['2', 'இரண்டு', 'ரெண்டு'], ['மாத்திரை'], ['மதுரை'], ['9', 'ஒன்பதா'], ['ஜனவரி'], ['அர்ஜுன்', 'அர்ஜூன்']],
    warm: [inTamil('அன்பு'), ['உங்க', 'நீங்க']],
    avoid: ['நீ', 'உன்', 'உன்னை', 'உனது'],
  },
  {
    id: 'to-nani',
    from: 'en-IN',
    to: 'hi-IN',
    heldBack: true,
    text: 'Dear Nani, are you eating well? I got 87 marks in maths, not 78 as Rohan told you. Please do not worry about me. Lots of love, Diya.',
    keep: [
      ['नानी'],
      ['87', '८७', 'सत्तासी'],
      ['78', '७८', 'अठहत्तर'],
      ['गणित', 'मैथ'],
      ['रोहन'],
      ['चिंता', 'चिन्ता', 'फ़िक्र', 'फिक्र'],
      ['दिया', 'दीया'],
    ],
    warm: [['प्यार', 'प्रिय'], ['आप']],
    avoid: ['तू', 'तुम', 'तुम्हें', 'तुम्हारा', 'तेरा'],
  },
  {
    id: 'the-house-stays',
    from: 'hi-IN',
    to: 'ta-IN',
    heldBack: true,
    text: 'आदरणीय चाचाजी, हम घर नहीं बेचेंगे। माँ की तबीयत अब ठीक है। आप 20 फ़रवरी को सुनीता के साथ ज़रूर आइए। आपका रोहन।',
    keep: [
      ['வீட்ட', 'வீடு'],
      ['விற்க மாட்', 'விற்கமாட்', 'விற்கப் போவதில்', 'விற்பதில்'],
      ['அம்மா', 'தாய'],
      ['20', 'இருபது'],
      ['பிப்ரவரி'],
      ['சுனிதா', 'சுனீதா'],
      ['ரோஹன்', 'ரோகன்'],
    ],
    warm: [
      ['மரியாதை', ...inTamil('மதிப்பு'), ...inTamil('அன்பு')],
      ['நீங்க', 'உங்க'],
      ['வாருங்க', 'வாங்க', 'வர வேண்டும்', 'வரவும்'],
    ],
    avoid: ['நீ', 'உன்', 'வா'],
  },
  {
    id: 'a-lost-letter-to-ammamma',
    from: 'en-IN',
    to: 'te-IN',
    heldBack: true,
    text: 'Dear Ammamma, your letter of 3 March reached me only today. I read it four times. How is your knee now? With love, Lakshmi.',
    keep: [['అమ్మమ్మ'], ['3', 'మూడ'], ['మార్చి'], ['నాలుగు', '4'], ['మోకా'], ['లక్ష్మి']],
    warm: [
      ['ప్రియ', 'ప్రేమ'],
      ['మీ', 'మీరు'],
    ],
    avoid: ['నువ్వు', 'నీ', 'నీకు'],
  },
]

/** Read by a voice copied from a computer-made one. Never a real person's. */
export const IN_A_COPIED_VOICE: { id: string; language: Language; heldBack: boolean; text: string }[] = [
  {
    id: 'rama-in-tamil',
    language: 'ta-IN',
    heldBack: false,
    text: 'ராமர் காட்டுக்குப் போனார். சீதையும் லட்சுமணனும் கூடப் போனார்கள்.',
  },
  { id: 'rama-in-hindi', language: 'hi-IN', heldBack: true, text: 'राम वन को चले गए। सीता और लक्ष्मण भी उनके साथ गए।' },
  {
    id: 'rama-in-english',
    language: 'en-IN',
    heldBack: true,
    text: 'Hanuman leapt across the sea and found Sita under a tree.',
  },
]
