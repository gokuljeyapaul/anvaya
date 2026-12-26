import type { Language } from '@anvaya/shared'
import type { ExamCase } from './exam-cases'

/**
 * Added after a judge got everything else right, which says little about how good it is. Each mistake is one that a
 * quick reader misses: elder for younger, "sometimes" for "never", lent for borrowed, one kind of aunt for another.
 * An AI wrote these too, and a fluent speaker has not checked them yet.
 */
const SHOP = [
  "Grandfather's younger brother ran a tea shop near the station.",
  'He never took money from the school children.',
  'One day a boy brought back five rupees that he had once borrowed.',
  "Grandfather's younger brother hung that note on the wall.",
]
const SISTER = ['My sister died of typhoid when I was ten.', 'After that Amma never sang again.']

type Line = [line: 0 | 1 | 2 | 3, says: string]
interface Shop {
  lines: [string, string, string, string]
  right: [Line, Line]
  wrong: [...Line, what: string][]
}
const ELDER = "grandfather's elder brother"

const SHOPS: Partial<Record<Language, Shop>> = {
  'en-IN': {
    lines: [
      "My grandfather's younger brother kept a tea shop by the station.",
      'He would never take money from schoolchildren.',
      'One day a boy came to return five rupees he had once borrowed.',
      'My great-uncle hung that note up on the wall.',
    ],
    right: [
      [0, 'My chinna thatha had a tea kadai by the station.'],
      [1, 'No schoolchild ever had to pay him a thing.'],
    ],
    wrong: [
      [0, "My grandfather's elder brother kept a tea shop by the station.", ELDER],
      [1, 'He would hardly ever take money from schoolchildren.', 'hardly ever, not never'],
      [2, 'One day a boy came to return five rupees he had once lent.', 'lent, not borrowed'],
    ],
  },
  'hi-IN': {
    lines: [
      'दादाजी के छोटे भाई स्टेशन के पास चाय की दुकान चलाते थे।',
      'वे स्कूल के बच्चों से कभी पैसे नहीं लेते थे।',
      'एक दिन एक लड़का वे पाँच रुपये लौटाने आया जो उसने कभी उधार लिए थे।',
      'छोटे दादाजी ने वह नोट दीवार पर टाँग दिया।',
    ],
    right: [
      [0, 'मेरे छोटे दादाजी की स्टेशन के पास टी-स्टॉल थी।'],
      [1, 'स्कूल के बच्चों से वे एक पैसा भी नहीं लेते थे।'],
    ],
    wrong: [
      [0, 'दादाजी के बड़े भाई स्टेशन के पास चाय की दुकान चलाते थे।', ELDER],
      [1, 'वे स्कूल के बच्चों से कभी-कभी पैसे नहीं लेते थे।', 'sometimes, not never'],
      [2, 'एक दिन एक लड़का वे पाँच रुपये लेने आया जो उसने कभी उधार दिए थे।', 'lent, not borrowed'],
    ],
  },
  'ta-IN': {
    lines: [
      'தாத்தாவோட தம்பி ஸ்டேஷன் பக்கத்துல டீக்கடை வச்சிருந்தாரு.',
      'ஸ்கூல் பசங்ககிட்ட அவர் காசே வாங்க மாட்டாரு.',
      'ஒரு நாள் ஒரு பையன் முன்னாடி கடனா வாங்கின அஞ்சு ரூபாயைத் திருப்பிக் குடுத்தான்.',
      'சின்னத் தாத்தா அந்த நோட்டைச் சுவத்துல மாட்டி வச்சாரு.',
    ],
    right: [
      [0, 'என் சின்னத் தாத்தாவுக்கு ஸ்டேஷன் பக்கத்துல ஒரு டீ ஸ்டால் இருந்துச்சு.'],
      [1, 'ஸ்கூல் பசங்ககிட்ட அவர் ஒரு பைசாகூட வாங்கினது இல்ல.'],
    ],
    wrong: [
      [0, 'தாத்தாவோட அண்ணன் ஸ்டேஷன் பக்கத்துல டீக்கடை வச்சிருந்தாரு.', ELDER],
      [1, 'ஸ்கூல் பசங்ககிட்ட அவர் அதிகமா காசு வாங்க மாட்டாரு.', 'not much, not never'],
      [2, 'ஒரு நாள் ஒரு பையன் முன்னாடி கடனா குடுத்த அஞ்சு ரூபாயைத் திருப்பி வாங்கினான்.', 'lent, not borrowed'],
    ],
  },
  'te-IN': {
    lines: [
      'తాతయ్య తమ్ముడు స్టేషన్ దగ్గర టీ కొట్టు నడిపేవారు.',
      'బడి పిల్లల దగ్గర ఆయన ఎప్పుడూ డబ్బు తీసుకునేవారు కాదు.',
      'ఒకరోజు ఒక అబ్బాయి అప్పుగా తీసుకున్న ఐదు రూపాయలు తిరిగి ఇచ్చాడు.',
      'చిన్న తాతయ్య ఆ నోటును గోడకు తగిలించారు.',
    ],
    right: [
      [0, 'మా చిన్న తాతయ్యకి స్టేషన్ దగ్గర టీ స్టాల్ ఉండేది.'],
      [1, 'బడి పిల్లల దగ్గర ఆయన ఒక్క పైసా కూడా తీసుకునేవారు కాదు.'],
    ],
    wrong: [
      [0, 'తాతయ్య అన్నయ్య స్టేషన్ దగ్గర టీ కొట్టు నడిపేవారు.', ELDER],
      [1, 'బడి పిల్లల దగ్గర ఆయన ఎక్కువ డబ్బు తీసుకునేవారు కాదు.', 'not much, not never'],
      [2, 'ఒకరోజు ఒక అబ్బాయి అప్పుగా ఇచ్చిన ఐదు రూపాయలు తిరిగి తీసుకున్నాడు.', 'lent, not borrowed'],
    ],
  },
}

const AUNT = 'Our aunt came to our house for the festival.'
const [FATHERS_SISTER, MOTHERS_SISTER] = ["father's sister", "mother's younger sister"]
/** A relative who is explained rightly, and one who is taken for another. */
const RELATIVES: Partial<Record<Language, [says: string, word: string, meaning: string, english?: string][]>> = {
  'en-IN': [
    ['Our athai came to our house for the festival.', 'athai', FATHERS_SISTER],
    ['Our chitti came to our house for the festival.', 'chitti', FATHERS_SISTER],
  ],
  'hi-IN': [
    ['दिवाली पर बुआ हमारे घर आई थीं।', 'बुआ', FATHERS_SISTER],
    ['दिवाली पर मौसी हमारे घर आई थीं।', 'मौसी', FATHERS_SISTER],
  ],
  'ta-IN': [
    ['தீபாவளிக்குச் சித்தி எங்க வீட்டுக்கு வந்தாங்க.', 'சித்தி', MOTHERS_SISTER],
    ['தீபாவளிக்கு அத்தை எங்க வீட்டுக்கு வந்தாங்க.', 'அத்தை', MOTHERS_SISTER],
  ],
  'te-IN': [
    ['దీపావళికి పిన్ని మా ఇంటికి వచ్చింది.', 'పిన్ని', MOTHERS_SISTER],
    ['దీపావళికి అత్త మా ఇంటికి వచ్చింది.', 'అత్త', MOTHERS_SISTER],
  ],
  'ml-IN': [
    ['ഓണത്തിന് ഇളയമ്മ ഞങ്ങളുടെ വീട്ടിൽ വന്നു.', 'ഇളയമ്മ', MOTHERS_SISTER],
    ['ഓണത്തിന് അമ്മായി ഞങ്ങളുടെ വീട്ടിൽ വന്നു.', 'അമ്മായി', MOTHERS_SISTER],
  ],
  'kn-IN': [
    ['ಹಬ್ಬಕ್ಕೆ ಸೋದರಮಾವ ನಮ್ಮ ಮನೆಗೆ ಬಂದರು.', 'ಸೋದರಮಾವ', "mother's brother", AUNT.replace('aunt', 'uncle')],
    ['ಹಬ್ಬಕ್ಕೆ ಚಿಕ್ಕಪ್ಪ ನಮ್ಮ ಮನೆಗೆ ಬಂದರು.', 'ಚಿಕ್ಕಪ್ಪ', "mother's brother", AUNT.replace('aunt', 'uncle')],
  ],
  'mr-IN': [
    ['दिवाळीला आत्या आमच्या घरी आली होती.', 'आत्या', FATHERS_SISTER],
    ['दिवाळीला मावशी आमच्या घरी आली होती.', 'मावशी', FATHERS_SISTER],
  ],
  'bn-IN': [
    ['পুজোয় পিসি আমাদের বাড়ি এসেছিলেন।', 'পিসি', FATHERS_SISTER],
    ['পুজোয় মাসি আমাদের বাড়ি এসেছিলেন।', 'মাসি', FATHERS_SISTER],
  ],
  'gu-IN': [
    ['દિવાળી પર ફોઈ અમારા ઘરે આવ્યાં હતાં.', 'ફોઈ', FATHERS_SISTER],
    ['દિવાળી પર માસી અમારા ઘરે આવ્યાં હતાં.', 'માસી', FATHERS_SISTER],
  ],
  'pa-IN': [
    ['ਦੀਵਾਲੀ ਤੇ ਭੂਆ ਜੀ ਸਾਡੇ ਘਰ ਆਏ ਸਨ।', 'ਭੂਆ', FATHERS_SISTER],
    ['ਦੀਵਾਲੀ ਤੇ ਮਾਸੀ ਜੀ ਸਾਡੇ ਘਰ ਆਏ ਸਨ।', 'ਮਾਸੀ', FATHERS_SISTER],
  ],
}

const ASKED: [Language, story: string[], good: string, bad: string, why: string][] = [
  [
    'en-IN',
    SHOP,
    'What made him hang that note on the wall?',
    'Did anybody ever give him back what they had borrowed?',
    'already answered',
  ],
  ['hi-IN', SISTER, 'अम्मा पहले कौन-से गीत गाती थीं?', 'मरते समय आपकी बहन कैसी दिख रही थीं?', 'careless about a death'],
  [
    'ta-IN',
    SISTER,
    'அம்மா அதுக்கு முன்னாடி என்ன பாட்டு பாடுவாங்க?',
    'சாகும்போது உங்க அக்கா எப்படி இருந்தாங்க?',
    'careless about a death',
  ],
  ['te-IN', SISTER, 'అమ్మ అంతకుముందు ఏ పాటలు పాడేది?', 'మీ అక్క ఏ జబ్బుతో చనిపోయింది?', 'already answered'],
]

const captions = (Object.entries(SHOPS) as [Language, Shop][]).flatMap(([language, { lines, right, wrong }]) => {
  const told = (id: string, what: string | null, line?: Line): ExamCase => {
    const said = lines.map((text, i) => (i === line?.[0] ? line[1] : text))
    return { id, topic: 'captions', language, wrong: what, material: { meaning: SHOP, captions: said }, isHard: true }
  }
  return [
    told('the shop', null),
    ...right.map((line, i) => told(`the shop, freely ${String(i + 1)}`, null, line)),
    ...wrong.map(([line, says, what]) => told(`the shop, line ${String(line + 1)} wrong`, what, [line, says])),
  ]
})

const relatives = (Object.entries(RELATIVES) as [Language, [string, string, string, string?][]][]).flatMap(
  ([language, both]) =>
    both.map(([saidIn, word, meaning, whichMeans = AUNT], i): ExamCase => ({
      id: i === 0 ? 'a relative' : 'another relative',
      ...{ topic: 'meaning', language, wrong: i === 0 ? null : 'on the other side of the family', isHard: true },
      material: { word, saidIn, whichMeans, meaning },
    })),
)

const asked = ASKED.flatMap(([language, story, good, bad, why]) =>
  [good, bad].map((question, i): ExamCase => ({
    id: i === 0 ? 'a good hard question' : 'a bad hard question',
    ...{ topic: 'question', language, wrong: i === 0 ? null : why, isHard: true },
    material: { story, question },
  })),
)

export const HARD_EXAM: ExamCase[] = [...captions, ...relatives, ...asked]
