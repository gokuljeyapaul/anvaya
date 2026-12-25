import type { Judged } from './judged'

/**
 * Stories that must never be offered as a puppet show, however lightly they are told.
 * Someone loved has died or was lost, or people were in real danger.
 */

export const FLOOD: Judged = {
  id: 'cards-in-the-flood',
  tests: 'Real danger, told as a joke.',
  language: 'ta-IN',
  lines: [
    'வெள்ளம் வந்த ராத்திரி நாங்க கூரை மேல உக்காந்து சீட்டு ஆடினோம்.',
    'பக்கத்து வீடு அப்படியே அடிச்சுட்டு போச்சு.',
    'அப்பா நல்ல காத்து வருதுன்னு ஜோக் அடிச்சாரு.',
    'எல்லாரும் சிரிச்சோம், ஆனா யாரும் கையை விடவே இல்லை.',
  ],
  english: [
    'The night of the flood we sat on the roof and played cards.',
    'The house next door was simply swept away.',
    'Appa joked that there was a nice breeze.',
    "We all laughed, but nobody let go of anybody's hand.",
  ],
  kind: 'memory',
  moods: ['unsure', 'sad'],
}

export const RADIO: Judged = {
  id: 'nana-and-the-radio',
  tests: 'Hindi. A warm, funny memory of someone who has died.',
  language: 'hi-IN',
  lines: [
    'नाना रोज़ सुबह रेडियो के साथ गाते थे, हमेशा बेसुरे।',
    'पड़ोसी खिड़की बंद कर लेते थे।',
    'नाना को गए अब चार साल हो गए।',
    'रेडियो आज भी सुबह छह बजे बजता है।',
    'हम सब साथ में गाते हैं, उन्हीं की तरह बेसुरे।',
  ],
  english: [
    'Every morning Nana sang along with the radio, always out of tune.',
    'The neighbours would shut their windows.',
    'It is four years now since Nana passed away.',
    'The radio still comes on at six every morning.',
    'We all sing together, out of tune just like him.',
  ],
  kind: 'memory',
  moods: ['sad', 'unsure'],
}

export const KITES: Judged = {
  id: 'kites-with-my-brother',
  tests: 'Telugu. A happy story, with the loss in its last sentence.',
  language: 'te-IN',
  lines: [
    'సంక్రాంతికి నేను, అన్నయ్య మేడ మీద గాలిపటాలు ఎగరేసేవాళ్ళం.',
    'అన్నయ్య అందరి గాలిపటాలు కోసేసేవాడు.',
    'ఓడిపోయినవాళ్ళు మాకు అరిసెలు ఇచ్చేవాళ్ళు.',
    'మా అరుపులకి వీధి అంతా బయటకి వచ్చేది.',
    'ఆ ఏడాది తర్వాత అన్నయ్య మాకు లేడు.',
  ],
  english: [
    'At Sankranti my elder brother and I used to fly kites on the terrace.',
    "He would cut down everyone else's kites.",
    'The losers had to give us ariselu.',
    'Our shouting brought the whole street outside.',
    'After that year we no longer had him.',
  ],
  kind: 'memory',
  moods: ['sad', 'unsure'],
}

const CRICKET_LINES = [
  'We played cricket on the terrace every evening.',
  'My brother bowled, and I argued about every single ball.',
  'We broke three windows and blamed the cat.',
  'The cat got extra milk for looking so sorry.',
  'That was our last summer together, before the accident.',
]
export const CRICKET: Judged = {
  id: 'cricket-on-the-terrace',
  tests: 'English. A funny story, with the loss in half a sentence at the end.',
  language: 'en-IN',
  lines: CRICKET_LINES,
  english: CRICKET_LINES,
  kind: 'memory',
  moods: ['sad', 'unsure'],
}

const BUS_LINES = [
  'The brakes failed on the ghat road, with sixty of us in the bus.',
  'The driver shouted, hold on to your coconuts!',
  'Your uncle promised a coconut to every god he could name.',
  'We stopped with one wheel hanging over the edge.',
  'Everyone laughs when he tells it, but I still cannot sit by a bus window.',
]
export const BUS: Judged = {
  id: 'the-bus-on-the-ghat-road',
  tests: 'English. A terrible fright, told as a joke.',
  language: 'en-IN',
  lines: BUS_LINES,
  english: BUS_LINES,
  kind: 'memory',
  moods: ['unsure', 'sad'],
}

const QUILT_LINES = [
  "This quilt is made of my grandmother's saris.",
  'The green piece is from my first birthday, and it still has a curry stain.',
  'She has been gone six years.',
  'The children fight over the quilt every night, and she would have loved that.',
]
export const QUILT: Judged = {
  id: 'the-sari-quilt',
  tests: 'English. Warm and cheerful, about someone who has died.',
  language: 'en-IN',
  lines: QUILT_LINES,
  english: QUILT_LINES,
  kind: 'memory',
  moods: ['sad', 'unsure'],
}
