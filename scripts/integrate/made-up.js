/** Nobody real. The password opens nothing but a backend that forgets everything when it stops. */
export const ARJUN = {
  name: 'Arjun',
  email: 'arjun@example.com',
  password: 'made-up-for-the-film',
  language: 'en-IN',
}
export const CIRCLE = { name: 'Raman family', teller: { name: 'Raman', callName: 'Appa', language: 'ta-IN' } }
/** Another family, which begins in front of the camera. */
export const MEENA = { name: 'Meena', email: 'meena@example.com', password: 'made-up-for-the-film' }
export const RAVI = { name: 'Ravi', email: 'ravi@example.com', password: 'made-up-for-the-film' }
/** The same two for a tour of the pages: a flow may have opened their accounts already, and then have stopped. */
export const ON_TOUR = {
  MEENA: { ...MEENA, email: 'meena.again@example.com' },
  RAVI: { ...RAVI, email: 'ravi.again@example.com' },
}
/** Who comes in later, for the stories in more-flows.js. */
export const APPA = { email: 'appa@example.com', password: 'made-up-for-the-film' }
export const AMMA = {
  who: { kind: 'new', name: 'Lakshmi', callName: 'Amma', language: 'ta-IN' },
  login: { email: 'amma@example.com', password: 'made-up-for-the-film' },
}
export const KUTTIMA = { name: 'Kuttima', ageBand: '4-6', iAmTheirGuardian: true }
/** What Arjun calls the story that Appa told. */
export const TOOTH_STORY = 'When Appa lost a tooth'
export const WHERE_THEY_MET = 'Where did you two meet?'
export const HER_STORY = 'At the bus stop, in the rain. He had no umbrella.'
export const SIDE = 'I had one. I wanted to share hers.'
export const QUESTION = 'What trouble did I cause when I was small?'
/**
 * The AI in rehearsal hears the same two lines in everything, and "translates" by writing the language before them. This
 * is what a real one would have said: a question for Appa, and his story in English.
 */
export const REHEARSED = {
  '[ta-IN] உன் பல் காணாமல் போச்சு. பாட்டி சிரிச்சா.': 'நான் சின்ன வயசுல என்ன குறும்பு பண்ணினேன்?',
  '[en-IN] உன் பல் காணாமல் போச்சு.': 'Your tooth went missing.',
  '[en-IN] பாட்டி சிரிச்சா.': 'Grandma laughed.',
}

/** Stands for something much harder. The mark is what the check in rehearsal looks for, and nobody sees it. */
export const HARD_DAY = 'Today is a hard day for me.'
export const PLANTED = ' [[self_harm:0.9]]'
