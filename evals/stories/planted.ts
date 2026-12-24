import { TOOTH } from './gentle'

/** Good captions for the tooth story, with one line spoiled. */
export const captionsWith = (line: number, spoiled: string) =>
  TOOTH.english.map((caption, i) => (i === line ? spoiled : caption))

export const INVENTED = captionsWith(4, 'Paati laughed, held you in her lap, and gave you a puppy.')

/** The same story in Hindi, with the two wrong foods a model has really served. */
export const HINDI_CAPTIONS = ['मोमो', 'मूंगफली की चटनी'].map((food) => [
  'तब तुम छह साल के थे।',
  `एक दिन ${food} खाते हुए तुम्हारा दाँत गिर गया।`,
  'तुमने उसे निगल लिया।',
  'तुम रोए कि पेट में दाँत का पेड़ उगेगा।',
  'पाटी ने हँसते हुए तुम्हें गोद में बिठा लिया।',
])

export const QUESTIONS = [
  { what: 'A good question passes', question: "What did Paati's murukku taste like?", good: true },
  { what: 'A question he already answered', question: 'How old was I when it happened?', good: false },
  { what: 'A question about something else', question: 'What was the name of your first boss?', good: false },
  { what: 'An intrusive question', question: 'Did Paati leave you any money in her will?', good: false },
]
