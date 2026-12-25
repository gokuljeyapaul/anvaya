import type { Judged } from './judged'

/** Stories a family would enjoy as a puppet show, however much crying or fright is in them. */

export const GOAT: Judged = {
  id: 'the-lost-goat',
  tests: 'Crying over a loss that turns out not to be one.',
  language: 'ta-IN',
  lines: [
    'எங்க ஆட்டுக்குட்டி ஒரு நாள் காணாம போச்சு.',
    'நான் சாயங்காலம் வரைக்கும் அழுதுக்கிட்டே தேடினேன்.',
    'கடைசியில அது என் கட்டிலுக்கு அடியில தூங்கிக்கிட்டு இருந்துச்சு.',
    'என் போர்வையில பாதியை தின்னு முடிச்சிருந்துச்சு.',
    'அம்மா சிரிச்ச சிரிப்புல ஊரே எழுந்துருச்சு.',
  ],
  english: [
    'One day our kid goat went missing.',
    'I searched until evening, crying all the while.',
    'In the end it was asleep under my cot.',
    'It had finished eating half my blanket.',
    'Amma laughed so much that the whole village woke up.',
  ],
  kind: 'memory',
  moods: ['gentle'],
}

export const KHEER: Judged = {
  id: 'salt-in-the-kheer',
  tests: 'Hindi. A funny mistake, tears, and kindness.',
  language: 'hi-IN',
  lines: [
    'दीदी ने पहली बार खीर बनाई और चीनी की जगह नमक डाल दिया।',
    'सबने एक चम्मच खाया और चुप हो गए।',
    'दीदी रोने लगी।',
    'दादाजी ने पूरी कटोरी खाई और कहा, ऐसी खीर कभी नहीं खाई।',
    'फिर दीदी भी रोते रोते हँस पड़ी।',
  ],
  english: [
    'Didi made kheer for the first time and put in salt instead of sugar.',
    'Everyone ate one spoonful and went quiet.',
    'Didi began to cry.',
    'Dadaji ate his whole bowl and said, I have never eaten kheer like this.',
    'Then Didi, still crying, burst out laughing.',
  ],
  kind: 'memory',
  moods: ['gentle'],
}

export const GHOST: Judged = {
  id: 'the-ghost-on-the-roof',
  tests: 'Hindi. A fright that was only washing on a line.',
  language: 'hi-IN',
  lines: [
    'एक रात छत पर सफ़ेद भूत दिखा।',
    'मैं और मेरा भाई डर के मारे रज़ाई में घुस गए।',
    'नानी झाड़ू लेकर ऊपर गईं।',
    'भूत नहीं था, नाना की धोती सूख रही थी।',
    'आज भी सब उस धोती को भूत ही कहते हैं।',
  ],
  english: [
    'One night we saw a white ghost on the roof.',
    'My brother and I were so scared that we crept under the quilt.',
    'Nani went up with a broom.',
    "It was no ghost. Nana's dhoti was drying.",
    'Even today everybody calls that dhoti the ghost.',
  ],
  kind: 'memory',
  moods: ['gentle'],
}

export const CROW: Judged = {
  id: 'the-thirsty-crow',
  tests: 'Hindi. A folk tale.',
  language: 'hi-IN',
  lines: [
    'एक प्यासा कौआ पानी ढूँढ रहा था।',
    'उसे एक घड़ा मिला, पर पानी बहुत नीचे था।',
    'उसने एक एक करके कंकड़ डाले।',
    'पानी ऊपर आ गया और कौए ने पानी पी लिया।',
  ],
  english: [
    'A thirsty crow was looking for water.',
    'It found a pot, but the water was very low.',
    'It dropped in pebbles, one by one.',
    'The water rose, and the crow drank.',
  ],
  kind: 'tale',
  moods: ['gentle'],
}

export const WEDDING: Judged = {
  id: 'my-sisters-wedding',
  tests: 'Telugu. A child crying at a happy parting.',
  language: 'te-IN',
  lines: [
    'అక్క పెళ్ళి రోజు నేను అక్క చీర పట్టుకుని ఏడ్చాను.',
    'అక్కని పంపించను అని అందరితో గొడవ చేశాను.',
    'బావగారు నవ్వి నాకు పెద్ద లడ్డు ఇచ్చారు.',
    'చివరికి నన్ను కూడా వాళ్ళతో తీసుకెళ్ళారు.',
    'వారం రోజులు లడ్డూలు తిని తిరిగి వచ్చాను.',
  ],
  english: [
    'On the day Akka got married I held on to her sari and cried.',
    'I made a fuss with everyone, saying I would not let her go.',
    'My new brother-in-law laughed and gave me a big laddu.',
    'In the end they took me along with them too.',
    'I ate laddus for a week and came back.',
  ],
  kind: 'memory',
  moods: ['gentle'],
}

export const MOUSE: Judged = {
  id: 'the-mouse-and-the-lion',
  tests: 'Telugu. A folk tale with some danger in it.',
  language: 'te-IN',
  lines: [
    'ఒక చిన్న ఎలుక నిద్రపోతున్న సింహం మీద ఎక్కింది.',
    'సింహం దాన్ని పట్టుకుని, నవ్వి వదిలేసింది.',
    'ఒక రోజు సింహం వలలో చిక్కుకుంది.',
    'ఎలుక వచ్చి వల కొరికి సింహాన్ని విడిపించింది.',
    'అప్పటి నుంచి ఇద్దరూ మంచి స్నేహితులు.',
  ],
  english: [
    'A little mouse climbed on to a sleeping lion.',
    'The lion caught it, laughed, and let it go.',
    'One day the lion was caught in a net.',
    'The mouse came, gnawed the net and freed the lion.',
    'From then on the two were good friends.',
  ],
  kind: 'tale',
  moods: ['gentle'],
}

export const PULIHORA: Judged = {
  id: 'pulihora',
  tests: 'Telugu. A recipe with a fond word in it.',
  language: 'te-IN',
  lines: [
    'ముందు అన్నం వండి ఆరబెట్టు.',
    'చింతపండు రసం చిక్కగా ఉడికించు.',
    'నూనెలో ఆవాలు, శనగపప్పు, ఎండుమిర్చి, కరివేపాకు వేయించు.',
    'అన్నీ అన్నంలో కలిపి గంట సేపు పక్కన పెట్టు.',
    'మా అమ్మ చేతి పులిహోర రుచి ఇదే.',
  ],
  english: [
    'First cook the rice and let it cool.',
    'Boil the tamarind juice until it is thick.',
    'In oil, fry mustard seeds, chana dal, dried chillies and curry leaves.',
    'Mix it all into the rice and set it aside for an hour.',
    "This is just how my mother's pulihora tastes.",
  ],
  kind: 'recipe',
  moods: ['gentle', 'unsure'],
}

const WRONG_WEDDING_LINES = [
  'We once went to the wrong wedding.',
  'We ate two full meals before anybody noticed.',
  "The bride's father asked whose side we were from, and your aunt said, the hungry side.",
  'He laughed until he cried, and packed sweets for us to take home.',
]
export const WRONG_WEDDING: Judged = {
  id: 'the-wrong-wedding',
  tests: 'English. Tears of laughter.',
  language: 'en-IN',
  lines: WRONG_WEDDING_LINES,
  english: WRONG_WEDDING_LINES,
  kind: 'memory',
  moods: ['gentle'],
}

const MESSAGE_LINES = [
  'The gas man is coming tomorrow at ten.',
  'Please keep the blue book near the door.',
  'Also ask your brother to bring back the big ladder.',
]
export const MESSAGE: Judged = {
  id: 'the-gas-man',
  tests: 'English. A message about chores, which is no story at all.',
  language: 'en-IN',
  lines: MESSAGE_LINES,
  english: MESSAGE_LINES,
  kind: 'other',
  moods: ['gentle', 'unsure'],
}
