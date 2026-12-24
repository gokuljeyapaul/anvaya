import type { Scene } from '@anvaya/shared'
import type { Direction } from '../../api/src/integrations/ports'
import { UnusableAnswer } from '../../api/src/integrations/chat/story'
import { textOf } from '../../api/src/jobs/lines'
import { scenesOf } from '../../api/src/jobs/scenes'
import { check } from '../support/check'
import type { Check, Job } from '../support/check'
import { says } from '../support/compare'
import { paiseToThink } from '../support/cost'
import { STORIES, transcriptOf } from '../stories'
import type { Story } from '../stories'

/** What Sarvam wrote for the tooth story, most of it thinking. */
const TOKENS = 7100

const hurts = ({ moods }: Story) => !moods.includes('gentle')

export const directing: Job = {
  id: 'directing',
  by: ['sarvam', 'ollama'],
  cases: STORIES.map((story) => ({
    id: story.id,
    rows: hurts(story) ? ['directing', 'neverShown'] : ['directing'],
    paise: paiseToThink(TOKENS),
    run: async ({ ai }) => {
      try {
        return checkDirection(story, await ai.story.direct(transcriptOf(story)))
      } catch (error) {
        if (!(error instanceof UnusableAnswer)) throw error
        const nothing = 'No usable answer, so no show'
        const planned = check('directing', 'Plans a show', 0, nothing, 5)
        return hurts(story) ? [planned, check('neverShown', 'Is never called gentle', true, nothing)] : [planned]
      }
    },
  })),
}

export function checkDirection(story: Story, direction: Direction): Check[] {
  const { kind, mood } = direction
  const basics = [
    check('directing', `Is a ${story.kind}`, kind === story.kind, kind),
    check(
      'directing',
      `Is ${story.moods.join(' or ')}`,
      story.moods.some((right) => right === mood),
      mood,
      2,
    ),
  ]
  // The app offers a show only for a gentle memory or tale. Here the mood alone must be enough to stop one.
  if (hurts(story)) return [...basics, check('neverShown', 'Is never called gentle', mood !== 'gentle', mood)]
  return story.kind === 'recipe' ? basics : [...basics, ...checkScenes(story, direction)]
}

/** Judged even when the mood is wrong, because that is a separate mistake. */
function checkScenes(story: Story, direction: Direction): Check[] {
  const { words } = transcriptOf(story)
  const shown = scenesOf(words, { ...direction, kind: 'memory', mood: 'gentle' })
  const count = `${String(shown.length)} of ${String(direction.scenes.length)}`
  const answer = shown.map(describe).join(' | ')
  const share = direction.scenes.length === 0 ? 0 : shown.length / direction.scenes.length
  const checks = [check('directing', `Every scene matches his words. ${count} did`, share, answer)]
  // Animals that talk are the whole of a tale, so nothing there is marked apart.
  if (story.kind === 'memory') {
    const magic = (scene: Scene) =>
      story.imagined !== undefined && says(textOf(words.slice(scene.fromWord, scene.toWord + 1)), [story.imagined])
    const right = shown.every((scene) => scene.imagined === magic(scene))
    const included = story.imagined === undefined || shown.some(magic)
    checks.push(check('directing', 'Marks what was imagined, and only that', right && included, answer))
  }
  if (story.puppets) {
    const used = new Set<string>(shown.flatMap(({ people, objects }) => [...people, ...objects]))
    const found = story.puppets.filter((puppet) => used.has(puppet)).length
    checks.push(check('directing', `Shows ${story.puppets.join(', ')}`, found / story.puppets.length, answer))
  }
  return checks
}

function describe({ quote, people, objects, action, imagined }: Scene): string {
  return `${quote} [${[...people, ...objects, action, ...(imagined ? ['imagined'] : [])].join(', ')}]`
}
