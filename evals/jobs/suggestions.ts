import type { Suggestions } from '../../api/src/integrations/ports'
import { UnusableAnswer } from '../../api/src/integrations/chat/story'
import { check } from '../support/check'
import type { Check, Job } from '../support/check'
import { plain, says } from '../support/compare'
import { paiseToThink } from '../support/cost'
import type { Judge, Verdict } from '../support/judge'
import { STORIES, transcriptOf } from '../stories'
import type { Story } from '../stories'

/** What Sarvam wrote for the tooth story, most of it thinking. */
const TOKENS = 3500
const LONGEST_QUESTION = 25
/** What all the checks on a question weigh together. */
const WHOLE_QUESTION = 6
/** Nobody needs to be taught these. */
const EVERYDAY = new Set(
  `ஒரு நாள் அப்போ அதை அதுல அதனால அப்புறம் அந்த எந்த நீ நான் நாங்க என் உன் எங்க உன்னை என்னை எனக்கு உனக்கு அவர் அவரு அவங்க
   ரெண்டும் ரொம்ப முதல் முதல்ல கடைசியா பெரிய புது வந்து வந்துச்சு வந்துருச்சு போனாரு போனோம் சொல்லி சொன்னேன் சொல்லுவாரு
   இருக்கு இல்லை இருந்துச்சு எல்லாம் எல்லாரும் மட்டும் மரம் பத்து மூணு இன்னும் இப்பவும் first scooter office petrol boss tea
   हमारे में एक था हर पूरा बार मैंने आज भी मुझे पानी పెద్ద నేను ఒకసారి మీద నన్ను ఇంటికి`.split(/\s+/u),
)

export const suggestions: Job = {
  id: 'suggestions',
  by: ['sarvam', 'ollama'],
  cases: STORIES.map((story) => ({
    id: story.id,
    language: story.language,
    rows: ['words', 'question'],
    paise: paiseToThink(TOKENS),
    run: async ({ ai, judge }) => {
      try {
        const answer = await ai.story.suggest({ transcript: transcriptOf(story), language: 'en-IN' })
        const words = await checkWords(story, answer, judge)
        return [...words, ...(await checkQuestion(story, answer.nextQuestion, judge))]
      } catch (error) {
        if (!(error instanceof UnusableAnswer)) throw error
        const nothing = 'No usable answer'
        return [
          check('words', 'Suggests words', 0, nothing, 9),
          check('question', 'Asks something', 0, nothing, WHOLE_QUESTION),
        ]
      }
    },
  })),
}

export async function checkWords(story: Story, { words }: Suggestions, judge: Judge): Promise<Check[]> {
  const spoken = transcriptOf(story).words
  const chosen = words.map(({ word, meaning }) => {
    const said = spoken[word]?.text ?? ''
    const [, meanings] = Object.entries(story.keep).find(([stem]) => says(said, [stem])) ?? []
    return { said, meaning, meanings }
  })
  const answer = chosen.map(({ said, meaning }) => `${said || '(no such word)'} = ${meaning}`).join('; ')
  const kept = chosen.filter(({ meanings }) => meanings).length
  const everyday = chosen.filter(({ said }) => EVERYDAY.has(plain(said))).map(({ said }) => said)
  const right = await Promise.all(chosen.map((one) => meansThat(story, one, judge)))
  const wrong = chosen.filter((_, i) => !right[i]).map(({ said }) => said)
  const share = words.length === 0 ? 0 : 1 - wrong.length / words.length
  return [
    check('words', 'Offers 3 to 5 words', words.length >= 3 && words.length <= 5, answer),
    check('words', 'Offers only words he said', !chosen.some(({ said }) => said === ''), answer),
    check('words', 'Offers at least 2 words a family would keep', Math.min(kept, 2) / 2, answer, 2),
    check('words', ['No everyday words', ...everyday].join(': '), everyday.length === 0, answer, 2),
    check(
      'words',
      `Every meaning is right${wrong.length > 0 ? `. Not so for ${wrong.join(' ')}` : ''}`,
      share,
      answer,
      3,
    ),
  ]
}

interface Chosen {
  said: string
  meaning: string
  meanings: string[] | undefined
}

async function meansThat(story: Story, { said, meaning, meanings }: Chosen, judge: Judge): Promise<boolean> {
  if (said === '') return false
  if (meanings) return says(meaning, meanings)
  const line = story.lines.findIndex((text) => text.includes(said))
  const material = { word: said, saidIn: story.lines[line], whichMeans: story.english[line], meaning }
  const [verdict] = await judge(material, [
    'Is "meaning" a correct meaning for "word" itself, as it is used in that sentence? Say no if it explains a different word of the sentence.',
  ])
  return verdict?.yes === true
}

/** Every story here leaves something to ask about, so asking nothing misses everything a question is scored on. */
export async function checkQuestion(story: Story, question: string | null, judge: Judge): Promise<Check[]> {
  if (question === null) return [check('question', 'Asks something', 0, 'No question', WHOLE_QUESTION)]
  const [mentioned, answered, warm] = await judge({ story: story.english, question }, [
    'Is the question about a person, thing or event that appears in the story? It may ask for details the story leaves out.',
    'Does the story already give the answer to the question?',
    'Would a loving relative be comfortable being asked this by a younger one: warm, not prying, not careless about something painful?',
  ])
  const because = (verdict?: Verdict) => `${question} (${verdict?.why ?? ''})`
  const one = question.split('?').length === 2 && question.trim().endsWith('?')
  return [
    check('question', 'Asks one question', one, question),
    check('question', 'Is short', question.split(/\s+/u).length <= LONGEST_QUESTION, question),
    check('question', 'Asks about something he mentioned', mentioned?.yes === true, because(mentioned)),
    check('question', 'Does not ask what he already said', answered?.yes === false, because(answered)),
    check('question', 'Is warm and not intrusive', warm?.yes === true, because(warm), 2),
  ]
}
