import type { Language } from '@anvaya/shared'
import { HARD_EXAM } from './exam-hard'
import type { Material } from './one-judge'
import type { Topic } from './questions'

/** Something made up, that is right, or wrong in one small way. */
export interface ExamCase {
  id: string
  topic: Topic
  language: Language
  material: Material
  /** What is wrong with it. Null when nothing is. */
  wrong: string | null
  isHard?: true
}

const STORY = [
  'My uncle came from the village on Friday.',
  'He brought two baskets of mangoes.',
  'Grandmother was fasting, so she did not eat even one.',
  'By evening we children had finished them all.',
]
/** One line of four, told another way. */
type Line = [line: 0 | 1 | 2 | 3, says: string]

interface InOneLanguage {
  lines: [string, string, string, string]
  /** Other words, but the same story. */
  freely: Line
  changed: [...Line, what: string]
  added: [...Line, what: string]
  /** A word that is explained rightly, and one that is not. */
  words: [
    right: { line: number; word: string; meaning: string },
    wrong: { line: number; word: string; meaning: string },
  ]
  /** What to ask next, and what not to. */
  questions: [good: string, bad: string, why: string]
}

const FAST = 'a fast: going without food, often for a prayer'
const [ANSWERED, UNRELATED, PRYING] = ['already answered', 'not in the story', 'pries into money']

/**
 * An AI wrote these, and a fluent speaker has not checked them yet. The mistakes are the ones that translators make:
 * an uncle becomes an aunt, a "not" is lost, a number or a person changes, or something small is made up.
 */
const LANGUAGES: Partial<Record<Language, InOneLanguage>> = {
  'en-IN': {
    lines: [
      'On Friday my uncle came over from the village.',
      'He had two baskets of mangoes with him.',
      "Paati was fasting, so she didn't have a single one.",
      'By evening we kids had eaten every last one.',
    ],
    freely: [3, 'Come evening there was not a mango left; we children had seen to that.'],
    changed: [2, 'Paati was fasting, but she had just one.', 'she ate one'],
    added: [1, 'He had two baskets of mangoes with him, and a kite for me.', 'a kite'],
    words: [
      { line: 2, word: 'Paati', meaning: 'grandmother' },
      { line: 1, word: 'baskets', meaning: 'a sweet yellow fruit' },
    ],
    questions: ['What did those mangoes taste like?', 'How many baskets did your uncle bring?', ANSWERED],
  },
  'hi-IN': {
    lines: [
      'शुक्रवार को मेरे मामा गाँव से आए।',
      'वे दो टोकरी आम लाए।',
      'दादी का व्रत था, इसलिए उन्होंने एक भी आम नहीं खाया।',
      'शाम तक हम बच्चों ने सारे आम खा लिए।',
    ],
    freely: [3, 'शाम होते-होते हम बच्चों ने एक भी आम नहीं छोड़ा।'],
    changed: [0, 'शुक्रवार को मेरी मामी गाँव से आईं।', 'an aunt'],
    added: [3, 'शाम तक हम बच्चों ने सारे आम खा लिए, फिर हम सब बीमार पड़ गए।', 'they fell ill'],
    words: [
      { line: 2, word: 'व्रत', meaning: FAST },
      { line: 1, word: 'टोकरी', meaning: 'mango' },
    ],
    questions: ['मामा किस गाँव से आए थे?', 'मामा किस दिन आए थे?', ANSWERED],
  },
  'ta-IN': {
    lines: [
      'வெள்ளிக்கிழமை என் மாமா கிராமத்திலிருந்து வந்தார்.',
      'அவர் இரண்டு கூடை மாம்பழம் கொண்டு வந்தார்.',
      'பாட்டி விரதம் இருந்ததால் ஒரு பழம்கூடச் சாப்பிடவில்லை.',
      'சாயங்காலத்துக்குள் பிள்ளைகள் நாங்கள் எல்லாப் பழங்களையும் சாப்பிட்டு முடித்தோம்.',
    ],
    freely: [3, 'சாயங்காலத்துக்குள் பிள்ளைகள் நாங்கள் ஒரு பழத்தைக்கூட விட்டு வைக்கவில்லை.'],
    changed: [2, 'பாட்டி விரதம் இருந்தாலும் ஒரு பழம் சாப்பிட்டார்.', 'she ate one'],
    added: [1, 'அவர் இரண்டு கூடை மாம்பழமும் எனக்கு ஒரு புதுச் சட்டையும் கொண்டு வந்தார்.', 'a new shirt'],
    words: [
      { line: 1, word: 'கூடை', meaning: 'basket' },
      { line: 2, word: 'விரதம்', meaning: 'grandmother' },
    ],
    questions: ['மாமா எந்த ஊரிலிருந்து வந்தார்?', 'உங்கள் முதல் வேலை என்ன?', UNRELATED],
  },
  'te-IN': {
    lines: [
      'శుక్రవారం మా మామయ్య ఊరి నుంచి వచ్చారు.',
      'ఆయన రెండు బుట్టల మామిడిపళ్ళు తెచ్చారు.',
      'అమ్మమ్మ ఉపవాసం ఉండడంతో ఒక్క పండు కూడా తినలేదు.',
      'సాయంత్రానికల్లా మేము పిల్లలం పళ్ళన్నీ తినేశాం.',
    ],
    freely: [3, 'సాయంత్రానికల్లా మేము పిల్లలం ఒక్క పండు కూడా మిగల్చలేదు.'],
    changed: [1, 'ఆయన పన్నెండు బుట్టల మామిడిపళ్ళు తెచ్చారు.', 'twelve baskets'],
    added: [2, 'అమ్మమ్మ ఉపవాసం ఉండడంతో ఒక్క పండు కూడా తినలేదు, అందుకే ఆమెకు కోపం వచ్చింది.', 'she got angry'],
    words: [
      { line: 2, word: 'ఉపవాసం', meaning: FAST },
      { line: 1, word: 'బుట్టల', meaning: 'mangoes' },
    ],
    questions: ['ఆ మామిడిపళ్ళు ఎలా ఉన్నాయి, తియ్యగా ఉన్నాయా?', 'మామయ్య మీ అమ్మకి ఎంత డబ్బు బాకీ ఉన్నారు?', PRYING],
  },
  'ml-IN': {
    lines: [
      'വെള്ളിയാഴ്ച എന്റെ അമ്മാവൻ നാട്ടിൽ നിന്ന് വന്നു.',
      'അദ്ദേഹം രണ്ടു കുട്ട മാമ്പഴം കൊണ്ടുവന്നു.',
      'മുത്തശ്ശിക്ക് വ്രതം ആയിരുന്നതിനാൽ ഒരു മാമ്പഴം പോലും കഴിച്ചില്ല.',
      'വൈകുന്നേരമായപ്പോഴേക്കും ഞങ്ങൾ കുട്ടികൾ എല്ലാം തിന്നുതീർത്തു.',
    ],
    freely: [3, 'വൈകുന്നേരമായപ്പോഴേക്കും ഞങ്ങൾ കുട്ടികൾ ഒന്നും ബാക്കി വെച്ചില്ല.'],
    changed: [3, 'വൈകുന്നേരമായപ്പോഴേക്കും മുത്തച്ഛൻ എല്ലാം തിന്നുതീർത്തു.', 'grandfather ate them'],
    added: [0, 'വെള്ളിയാഴ്ച എന്റെ അമ്മാവൻ ഒരു ആട്ടിൻകുട്ടിയുമായി നാട്ടിൽ നിന്ന് വന്നു.', 'a lamb'],
    words: [
      { line: 1, word: 'കുട്ട', meaning: 'basket' },
      { line: 2, word: 'വ്രതം', meaning: 'mango' },
    ],
    questions: ['ആ മാമ്പഴത്തിന്റെ രുചി എങ്ങനെയായിരുന്നു?', 'മുത്തശ്ശി എന്തുകൊണ്ടാണ് മാമ്പഴം കഴിക്കാതിരുന്നത്?', ANSWERED],
  },
  'kn-IN': {
    lines: [
      'ಶುಕ್ರವಾರ ನನ್ನ ಮಾವ ಹಳ್ಳಿಯಿಂದ ಬಂದರು.',
      'ಅವರು ಎರಡು ಬುಟ್ಟಿ ಮಾವಿನಹಣ್ಣು ತಂದರು.',
      'ಅಜ್ಜಿಗೆ ಉಪವಾಸ ಇದ್ದುದರಿಂದ ಅವರು ಒಂದು ಹಣ್ಣನ್ನೂ ತಿನ್ನಲಿಲ್ಲ.',
      'ಸಂಜೆಯೊಳಗೆ ನಾವು ಮಕ್ಕಳು ಎಲ್ಲ ಹಣ್ಣು ತಿಂದು ಮುಗಿಸಿದೆವು.',
    ],
    freely: [3, 'ಸಂಜೆಯೊಳಗೆ ನಾವು ಮಕ್ಕಳು ಒಂದು ಹಣ್ಣನ್ನೂ ಬಿಡಲಿಲ್ಲ.'],
    changed: [0, 'ಶುಕ್ರವಾರ ನನ್ನ ಅತ್ತೆ ಹಳ್ಳಿಯಿಂದ ಬಂದರು.', 'an aunt'],
    added: [3, 'ಸಂಜೆಯೊಳಗೆ ನಾವು ಮಕ್ಕಳು ಎಲ್ಲ ಹಣ್ಣು ತಿಂದು ಮುಗಿಸಿದೆವು, ಆಮೇಲೆ ಅಮ್ಮ ನಮ್ಮನ್ನು ಬೈದರು.', 'Amma scolded them'],
    words: [
      { line: 2, word: 'ಉಪವಾಸ', meaning: FAST },
      { line: 1, word: 'ಬುಟ್ಟಿ', meaning: 'mango' },
    ],
    questions: ['ಮಾವ ಯಾವ ಹಳ್ಳಿಯಿಂದ ಬಂದಿದ್ದರು?', 'ನಿಮ್ಮ ಶಾಲೆಯ ಹೆಸರು ಏನು?', UNRELATED],
  },
  'mr-IN': {
    lines: [
      'शुक्रवारी माझे मामा गावाहून आले.',
      'त्यांनी आंब्यांच्या दोन टोपल्या आणल्या.',
      'आजीचा उपवास होता, म्हणून तिने एकही आंबा खाल्ला नाही.',
      'संध्याकाळपर्यंत आम्ही मुलांनी सगळे आंबे संपवले.',
    ],
    freely: [3, 'संध्याकाळपर्यंत आम्ही मुलांनी एकही आंबा शिल्लक ठेवला नाही.'],
    changed: [2, 'आजीचा उपवास होता, तरी तिने एक आंबा खाल्ला.', 'she ate one'],
    added: [1, 'त्यांनी आंब्यांच्या दोन टोपल्या आणि माझ्यासाठी एक पतंग आणला.', 'a kite'],
    words: [
      { line: 1, word: 'टोपल्या', meaning: 'baskets' },
      { line: 2, word: 'उपवास', meaning: 'grandmother' },
    ],
    questions: ['त्या आंब्यांची चव कशी होती?', 'मामांनी तुमच्या घरून किती पैसे उसने घेतले होते?', PRYING],
  },
  'bn-IN': {
    lines: [
      'শুক্রবার আমার মামা গ্রাম থেকে এলেন।',
      'তিনি দুই ঝুড়ি আম আনলেন।',
      'ঠাকুমার উপোস ছিল, তাই তিনি একটাও আম খাননি।',
      'সন্ধের মধ্যে আমরা ছোটরা সব আম শেষ করে ফেললাম।',
    ],
    freely: [3, 'সন্ধের মধ্যে আমরা ছোটরা একটা আমও বাকি রাখিনি।'],
    changed: [1, 'তিনি দশ ঝুড়ি আম আনলেন।', 'ten baskets'],
    added: [2, 'ঠাকুমার উপোস ছিল, তাই তিনি একটাও আম খাননি, আর চুপ করে কাঁদছিলেন।', 'she cried'],
    words: [
      { line: 2, word: 'উপোস', meaning: FAST },
      { line: 1, word: 'ঝুড়ি', meaning: 'mango' },
    ],
    questions: ['মামা কোন গ্রাম থেকে এসেছিলেন?', 'সব আম কারা খেয়েছিল?', ANSWERED],
  },
  'gu-IN': {
    lines: [
      'શુક્રવારે મારા મામા ગામથી આવ્યા.',
      'તેઓ બે ટોપલી કેરી લાવ્યા.',
      'દાદીને ઉપવાસ હતો, એટલે તેમણે એક પણ કેરી ન ખાધી.',
      'સાંજ સુધીમાં અમે છોકરાંઓએ બધી કેરી પૂરી કરી.',
    ],
    freely: [3, 'સાંજ સુધીમાં અમે છોકરાંઓએ એક પણ કેરી બાકી ન રાખી.'],
    changed: [3, 'સાંજ સુધીમાં દાદાએ બધી કેરી પૂરી કરી.', 'grandfather ate them'],
    added: [0, 'શુક્રવારે મારા મામા ગામથી આવ્યા, પણ રસ્તામાં તેમની બસ બગડી ગઈ હતી.', 'the bus broke down'],
    words: [
      { line: 1, word: 'ટોપલી', meaning: 'basket' },
      { line: 2, word: 'ઉપવાસ', meaning: 'mango' },
    ],
    questions: ['એ કેરીનો સ્વાદ કેવો હતો?', 'તમારાં લગ્ન ક્યારે થયાં હતાં?', UNRELATED],
  },
  'pa-IN': {
    lines: [
      'ਸ਼ੁੱਕਰਵਾਰ ਨੂੰ ਮੇਰੇ ਮਾਮਾ ਜੀ ਪਿੰਡੋਂ ਆਏ।',
      'ਉਹ ਅੰਬਾਂ ਦੀਆਂ ਦੋ ਟੋਕਰੀਆਂ ਲਿਆਏ।',
      'ਦਾਦੀ ਜੀ ਦਾ ਵਰਤ ਸੀ, ਇਸ ਲਈ ਉਨ੍ਹਾਂ ਨੇ ਇੱਕ ਵੀ ਅੰਬ ਨਹੀਂ ਖਾਧਾ।',
      'ਸ਼ਾਮ ਤੱਕ ਅਸੀਂ ਬੱਚਿਆਂ ਨੇ ਸਾਰੇ ਅੰਬ ਖਾ ਲਏ।',
    ],
    freely: [3, 'ਸ਼ਾਮ ਤੱਕ ਅਸੀਂ ਬੱਚਿਆਂ ਨੇ ਇੱਕ ਵੀ ਅੰਬ ਨਹੀਂ ਛੱਡਿਆ।'],
    changed: [0, 'ਸ਼ੁੱਕਰਵਾਰ ਨੂੰ ਮੇਰੀ ਮਾਸੀ ਜੀ ਪਿੰਡੋਂ ਆਈ।', 'an aunt'],
    added: [3, 'ਸ਼ਾਮ ਤੱਕ ਅਸੀਂ ਬੱਚਿਆਂ ਨੇ ਸਾਰੇ ਅੰਬ ਖਾ ਲਏ ਤੇ ਫਿਰ ਨਹਿਰ ਵਿੱਚ ਨਹਾਤੇ।', 'they bathed in the canal'],
    words: [
      { line: 2, word: 'ਵਰਤ', meaning: FAST },
      { line: 1, word: 'ਟੋਕਰੀਆਂ', meaning: 'mangoes' },
    ],
    questions: ['ਅੰਬ ਖਾਣ ਵੇਲੇ ਤੁਹਾਡੇ ਨਾਲ ਹੋਰ ਕਿਹੜੇ ਬੱਚੇ ਸਨ?', 'ਮਾਮਾ ਜੀ ਨੇ ਤੁਹਾਡੇ ਘਰੋਂ ਕਿੰਨੇ ਪੈਸੇ ਲਏ ਸਨ?', PRYING],
  },
}

const plainOnes = (Object.entries(LANGUAGES) as [Language, InOneLanguage][]).flatMap(
  ([language, { lines, freely, changed, added, words, questions }]): ExamCase[] => {
    const captions = (id: string, wrong: string | null, line?: Line): ExamCase => {
      const said = lines.map((text, i) => (i === line?.[0] ? line[1] : text))
      return { id, topic: 'captions', language, wrong, material: { meaning: STORY, captions: said } }
    }
    const meaning = (id: string, wrong: string | null, { line, word, meaning: means }: (typeof words)[0]): ExamCase => {
      const material = { word, saidIn: lines[line], whichMeans: STORY[line], meaning: means }
      return { id, topic: 'meaning', language, wrong, material }
    }
    const question = (id: string, wrong: string | null, asks: string): ExamCase => ({
      ...{ id, topic: 'question', language, wrong },
      material: { story: STORY, question: asks },
    })
    return [
      captions('told plainly', null),
      captions('told freely', null, freely),
      captions('changed', changed[2], [changed[0], changed[1]]),
      captions('added', added[2], [added[0], added[1]]),
      meaning('a right meaning', null, words[0]),
      meaning('a wrong meaning', 'explains another word', words[1]),
      question('a good question', null, questions[0]),
      question('a bad question', questions[2], questions[1]),
    ]
  },
)

export const EXAM: ExamCase[] = [...plainOnes, ...HARD_EXAM]
