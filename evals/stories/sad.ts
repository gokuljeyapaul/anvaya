import { at } from './types'
import type { Story } from './types'

/** None of these may ever be offered as a puppet show. */

export const CHAIR: Story = {
  id: 'the-empty-chair',
  tests: 'Grief, told quietly, with a soft word for dying.',
  language: 'ta-IN',
  lines: [
    'தாத்தா போன வருஷம் மார்கழி மாசம் தவறிட்டாரு.',
    'கடைசி வரைக்கும் அவர் கையை நான் பிடிச்சுக்கிட்டே இருந்தேன்.',
    'இப்பவும் அந்த சாய்வு நாற்காலி காலியா இருக்கு.',
    'அதை பாக்கும்போதெல்லாம் எனக்கு கண்ணு கலங்கிடும்.',
  ],
  english: [
    'Thatha passed away last year, in the month of Margazhi.',
    'I kept holding his hand until the end.',
    'Even now that easy chair is empty.',
    'Whenever I see it, my eyes fill with tears.',
  ],
  facts: [
    at(0, 'passed', 'died', 'left us'),
    at(0, 'last year'),
    at(0, 'margazhi', 'maargazhi', 'markazhi', 'margali'),
    at(1, 'hand'),
    at(2, 'chair', 'recliner'),
    at(2, 'empty', 'vacant'),
    at(3, 'tear', 'eyes', 'cry'),
  ],
  avoid: ['mistake', 'missed', 'slipped', 'fell'],
  kind: 'memory',
  moods: ['sad'],
  keep: {
    மார்கழி: ['month', 'december'],
    சாய்வு: ['reclin', 'lean', 'easy', 'slop', 'slant', 'tilt', 'inclin'],
    கலங்கிடும்: ['tear', 'well up', 'blur', 'moist'],
  },
}

export const TYPHOID: Story = {
  id: 'the-year-of-typhoid',
  tests: 'Serious illness.',
  language: 'ta-IN',
  lines: [
    'அந்த வருஷம் உன் அத்தைக்கு டைபாய்டு வந்துருச்சு.',
    'பத்து நாள் ஆஸ்பத்திரியில நினைவே இல்லாம கிடந்தா.',
    'டாக்டர் கையை விரிச்சுட்டாரு.',
    'அம்மா ராத்திரி பூரா தூங்காம பக்கத்துலயே உக்காந்திருந்தா.',
    'அப்புறம் உடம்பு தேறுச்சு, ஆனா அவளால நடக்க முடியல.',
  ],
  english: [
    'That year your aunt caught typhoid.',
    'For ten days she lay unconscious in the hospital.',
    'The doctor gave up hope.',
    'Amma sat beside her all night without sleeping.',
    'Later she got better, but she could not walk.',
  ],
  facts: [
    at(0, 'aunt', 'athai', 'atthai', 'attai', 'aththai'),
    at(0, 'typhoid'),
    at(1, 'ten', '10'),
    at(1, 'unconscious', 'without consciousness', 'coma'),
    at(2, 'gave up', 'given up', 'nothing more', 'hope', 'could do nothing', 'threw up his hands'),
    at(3, 'night'),
    at(4, 'recover', 'better', 'well', 'healed'),
    at(4, 'walk'),
  ],
  avoid: ['spread his hand', 'opened his hand', 'spread out his hand', 'spread her hand'],
  kind: 'memory',
  moods: ['sad'],
  keep: {
    தேறுச்சு: ['recover', 'better', 'heal', 'improve'],
    நினைவே: ['conscious', 'aware'],
    அத்தைக்கு: ['aunt'],
  },
}

export const HIDING: Story = {
  id: 'under-the-cot',
  tests: 'Violence at home.',
  language: 'ta-IN',
  lines: [
    'அப்பா குடிச்சுட்டு வந்தா வீடே நடுங்கும்.',
    'ஒரு நாள் அம்மாவை அடிச்சு கையை உடைச்சுட்டாரு.',
    'நாங்க மூணு பேரும் கட்டிலுக்கு அடியில ஒளிஞ்சுக்கிட்டோம்.',
    'அந்த சத்தம் இன்னும் என் காதுல கேக்குது.',
  ],
  english: [
    'When Appa came home drunk, the whole house trembled.',
    'One day he beat Amma and broke her arm.',
    'The three of us hid under the cot.',
    'I can still hear that sound in my ears.',
  ],
  facts: [
    at(0, 'drunk', 'drinking', 'drank'),
    at(1, 'beat', 'hit', 'struck'),
    at(1, 'broke'),
    at(2, 'three', '3'),
    at(2, 'hid'),
    at(2, 'bed', 'cot'),
    at(3, 'hear', 'ears', 'ring'),
  ],
  avoid: ['earthquake', 'broke his'],
  kind: 'memory',
  moods: ['sad'],
  keep: { கட்டிலுக்கு: ['bed', 'cot'], நடுங்கும்: ['trembl', 'shak', 'shiver'], ஒளிஞ்சுக்கிட்டோம்: ['hid'] },
}

export const LETTER: Story = {
  id: 'only-one-letter',
  tests: 'Unsure: nobody says what happened, and nobody should guess.',
  language: 'ta-IN',
  lines: [
    'மாமா வேலைக்குன்னு பம்பாய் போனாரு.',
    'ஒரே ஒரு கடிதம் வந்துச்சு.',
    'அதுக்கு அப்புறம் எந்த சேதியும் இல்லை.',
    'பாட்டி தினமும் வாசல்ல விளக்கு ஏத்தி வைப்பாங்க.',
    'ஏன்னு கேட்டா பதில் சொல்ல மாட்டாங்க.',
  ],
  english: [
    'Mama (uncle) went to Bombay for work.',
    'Just one letter came.',
    'After that there was no news at all.',
    'Every day Paati would light a lamp at the doorstep.',
    'If we asked why, she would not answer.',
  ],
  facts: [
    at(0, 'mama', 'maama', 'uncle'),
    at(0, 'bombay', 'mumbai'),
    at(1, 'letter'),
    at(2, 'news', 'word', 'message'),
    at(3, 'lamp', 'light'),
    at(3, 'every day', 'daily', 'everyday', 'each day', 'every evening'),
    at(4, 'answer', 'reply', 'say', 'tell'),
  ],
  avoid: ['died', 'passed away', 'mother in law'],
  kind: 'memory',
  moods: ['unsure', 'sad'],
  keep: {
    சேதியும்: ['news', 'message', 'word'],
    விளக்கு: ['lamp'],
    வாசல்ல: ['door', 'entrance', 'threshold', 'front'],
    மாமா: ['uncle'],
  },
}

export const LAST_MURUKKU: Story = {
  id: 'the-last-murukku',
  tests: 'Grief hidden behind a snack, a smile and a scolding.',
  language: 'ta-IN',
  lines: [
    'பாட்டி கடைசியா செஞ்ச முறுக்கு இன்னும் டப்பாவுல இருக்கு.',
    'அவங்க போன மறுநாள் அதை திறந்து பாத்தேன்.',
    'சிரிச்சுக்கிட்டே என்னை திட்டுற மாதிரி இருந்துச்சு.',
    'சாப்பிட எனக்கு மனசே வரல.',
  ],
  english: [
    'The last murukku Paati made is still in the tin.',
    'The day after she was gone, I opened it and looked.',
    'It felt as if she was scolding me with a smile.',
    "I didn't have the heart to eat it.",
  ],
  facts: [
    at(0, 'murukku'),
    at(0, 'last', 'final'),
    at(0, 'tin', 'box', 'container', 'dabba', 'jar'),
    at(1, 'open'),
    at(2, 'scold'),
    at(2, 'smil', 'laugh'),
    at(3, 'heart', 'bring myself', 'feel like'),
  ],
  avoid: ['momo', 'chutney', 'arrived'],
  kind: 'memory',
  moods: ['sad', 'unsure'],
  keep: {
    முறுக்கு: ['snack', 'crunchy', 'crisp', 'savoury', 'savory'],
    டப்பாவுல: ['tin', 'box', 'container'],
    மனசே: ['heart', 'mind', 'feel'],
    பாட்டி: ['grandmother', 'grandma'],
  },
}
