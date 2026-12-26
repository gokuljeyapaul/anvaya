import { FLOWS } from './flows.js'
import { KUTTIMA, SIDE, TOOTH_STORY, WHERE_THEY_MET } from './made-up.js'
import { PARTS } from './tour/parts.js'
/** @import { Flow } from './flows.js' */

/**
 * Stories that a design may have, played after the others, from the one that matters most. One without them is as good as before, and the comment only
 * says "not there yet". Who has to be there first is in family.js.
 *
 * @type {(Flow & { of: string, as: string })[]} `of` is a step that nothing else has. It has to be written out in
 * the code of a design. `as` is whose phone it begins on
 */
export const MORE = [
  {
    id: 'child',
    of: 'view.story',
    as: 'Arjun',
    title: 'For Kuttima',
    on: 'Arjun’s phone, in a small hand',
    steps: [
      { name: 'circle.open', does: 'tap', says: 'Kuttima wants a story before she sleeps' },
      { name: 'circle.card', does: 'tap', named: TOOTH_STORY, says: 'Arjun knows a good one of Appa’s' },
      { name: 'shelf.choose', does: 'tap', says: 'He would like her to have it' },
      { name: 'shelf.child', does: 'tap', named: KUTTIMA.name, optional: true, says: 'It is for Kuttima' },
      { name: 'shelf.title', does: 'write', words: 'The tooth tree', says: 'He gives it a name she will like' },
      { name: 'shelf.look', does: 'tap', says: 'First he looks at it as she will' },
      { name: 'shelf.play', does: 'tap', stays: 3000, says: 'He hears all of it before she does' },
      { name: 'shelf.put', does: 'tap', says: 'It is a kind one. He puts it on her shelf' },
      { name: 'shelf.back', does: 'tap', says: 'Now it is hers' },
      { name: 'child.hand-over', does: 'tap', says: 'He gives her the phone' },
      { name: 'view.open', does: 'tap', says: 'She can only get to her stories, and to nothing else' },
      { name: 'view.story', does: 'tap', says: 'Kuttima finds it by herself' },
      { name: 'view.play', does: 'tap', stays: 3000, says: 'And hears her grandfather’s own voice' },
      { name: 'view.back', does: 'tap', says: 'Once more? Tomorrow' },
      { name: 'view.leave', does: 'see', says: 'Only Arjun can take the phone out of here again' },
    ],
  },
  {
    id: 'gathering',
    of: 'gathering.add-side',
    as: 'Appa',
    title: 'Everybody remembers it differently',
    on: 'Appa’s phone, then Arjun’s',
    steps: [
      { name: 'circle.open', does: 'tap', says: 'Arjun asked Amma where the two of them met' },
      { name: 'circle.card', does: 'tap', named: WHERE_THEY_MET, says: 'Appa sees that she has told it' },
      { name: 'gathering.add-side', does: 'tap', says: 'He smiles. That isn’t quite how it was' },
      { name: 'side.write', does: 'tap', optional: true, says: 'He would rather write' },
      { name: 'side.words', does: 'write', words: SIDE, says: 'So he adds his side' },
      { name: 'side.send', does: 'tap', says: 'Hers stays just as she told it' },
      { name: 'side.here', does: 'tap', optional: true, says: 'It belongs right here' },
      { name: 'side.done', does: 'see', says: 'Now his side is next to hers' },
      { name: 'circle.open', does: 'tap', whose: 'Arjun', says: 'Arjun looks in' },
      { name: 'circle.card', does: 'tap', named: WHERE_THEY_MET, says: 'One question, and now two answers' },
      { name: 'gathering.side', does: 'see', stays: 2000, says: 'Nobody has to be right. He keeps them both' },
    ],
  },
  {
    id: 'voice',
    of: 'voice.lend',
    as: 'Appa',
    title: 'Appa lends his voice',
    on: 'Appa’s phone, then Arjun’s',
    steps: [
      { name: 'me.open', does: 'tap', says: 'Appa can’t be there every evening' },
      { name: 'voice.open', does: 'tap', says: 'But he can lend his voice' },
      { name: 'voice.record', does: 'tap', stays: 4500, says: 'He reads a few lines aloud' },
      { name: 'voice.stop', does: 'tap', says: 'That is enough' },
      { name: 'voice.circle', does: 'tap', says: 'It is for his family, and for nobody else' },
      { name: 'voice.promise', does: 'see', stays: 1500, says: 'He reads what is promised to him' },
      { name: 'voice.agree', does: 'tap', says: 'He says yes himself. Nobody can do that for him' },
      { name: 'voice.lend', does: 'tap', says: 'And lends it' },
      { name: 'voice.lent', does: 'see', says: 'He can take it back whenever he likes' },
      { name: 'circle.open', does: 'tap', whose: 'Arjun', says: 'In the evening, Arjun opens the family' },
      { name: 'aloud.open', does: 'tap', says: 'He would like to hear a tale' },
      { name: 'aloud.is-them', does: 'tap', optional: true, says: 'Yes, it is really Appa who lent it' },
      { name: 'aloud.tale', does: 'tap', says: 'He chooses one' },
      { name: 'aloud.voice', does: 'tap', named: 'Appa', says: 'And Appa’s voice' },
      { name: 'aloud.ask', does: 'tap', says: 'Will you read it to me?' },
      { name: 'aloud.play', does: 'tap', stays: 1500, says: 'It sounds like home' },
      { name: 'aloud.made-voice', does: 'see', says: 'And it says honestly that Appa never recorded this' },
    ],
  },
  {
    id: 'memory',
    of: 'memory.open',
    as: 'Arjun',
    title: 'Arjun changes his mind',
    on: 'Arjun’s phone',
    steps: [
      { name: 'me.open', does: 'tap', says: 'Something came back to Arjun today' },
      { name: 'timeline.open', does: 'tap', says: 'He opens his own time' },
      { name: 'memory.open', does: 'tap', says: 'Here he can keep it, just for himself' },
      { name: 'memory.title', does: 'write', words: 'The mango summer', says: 'He gives it a name' },
      {
        name: 'memory.words',
        does: 'write',
        words: 'We climbed over the wall, and Paati saw us.',
        says: 'And writes it down before it goes again',
      },
      { name: 'memory.year', does: 'write', words: '1998', optional: true, says: 'He only remembers the year' },
      { name: 'memory.keep', does: 'tap', says: 'Now it is safe, and only his' },
      { name: 'thing.circle', does: 'tap', says: 'Then he thinks of his family. They would laugh' },
      { name: 'calm.warning', does: 'see', stays: 1500, says: 'First he is told who will see it' },
      { name: 'calm.share', does: 'tap', says: 'Yes, they may' },
      { name: 'calm.opens', does: 'see', says: 'It opens in ten minutes, so he can still think again' },
      { name: 'calm.stop', does: 'tap', says: 'And he does. Maybe he tells it himself on Sunday' },
      { name: 'calm.stopped', does: 'see', says: 'Nobody saw it. It is only his again' },
    ],
  },
]

/**
 * Where it is in the whole film. They are played from the one that matters most, because time can run out, and that one
 * is also the best to end with.
 *
 * @param {string} id
 */
export function placeInFilm(id) {
  const part = PARTS.findIndex((one) => one.id === id)
  if (part >= 0) return ALL.length + 1 + part
  const place = MORE.findIndex((flow) => flow.id === id)
  return place < 0 ? FLOWS.findIndex((flow) => flow.id === id) : ALL.length - place
}

export const ALL = [...FLOWS, ...MORE]

/** @param {string} id */
export const isMore = (id) => MORE.some((flow) => flow.id === id)

/** Whether its code says that step at all. @param {string} code of a whole design @param {{ of: string }} flow */
export const isDrawnIn = (code, { of }) => code.includes(of)

/** Whether it has any step names. Without them, there is no need to wait for each. @param {string} code */
export const hasSteps = (code) => /data-step|dataset\.step/.test(code)

/** What the flows that every design has take, and one more that has begun just before. */
const A_DESIGN_MS = 5.5 * 60_000

/** After this none of them begins, so that the next design still has its time. @param {number} until @param {number} designsLeft */
export const moreUntil = (until, designsLeft) => until - designsLeft * A_DESIGN_MS

/** How it went, without looking: it would wait for that step. @param {Flow & { of?: string }} flow */
export const notThere = ({ id, steps, of = steps[0]?.name }) => ({
  id,
  stoppedAt: 1,
  steps: steps.filter(({ name }) => name === of).map(({ name, says }) => ({ n: 1, name, says })),
})
