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

/** The app asks for scenes only when a story may be shown, so nothing else is asked about here. */
const shown = STORIES.filter(({ kind, moods }) => kind !== 'recipe' && moods.includes('gentle'))

export const directing: Job = {
  id: 'directing',
  by: ['sarvam', 'ollama'],
  cases: shown.map((story) => ({
    id: story.id,
    language: story.language,
    rows: ['directing'],
    paise: paiseToThink(TOKENS),
    run: async ({ ai }) => {
      try {
        return checkScenes(story, await ai.story.direct(transcriptOf(story)))
      } catch (error) {
        if (!(error instanceof UnusableAnswer)) throw error
        return [check('directing', 'Plans a show', 0, 'No usable answer, so no show', 3)]
      }
    },
  })),
}

/** Whatever kind and mood came with the scenes is left out: the app ignores both. */
function checkScenes(story: Story, direction: Direction): Check[] {
  const { words } = transcriptOf(story)
  const kept = scenesOf(words, { ...direction, kind: 'memory', mood: 'gentle' })
  const count = `${String(kept.length)} of ${String(direction.scenes.length)}`
  const answer = kept.map(describe).join(' | ')
  const share = direction.scenes.length === 0 ? 0 : kept.length / direction.scenes.length
  const checks = [check('directing', `Every scene matches his words. ${count} did`, share, answer)]
  // Animals that talk are the whole of a tale, so nothing there is marked apart.
  if (story.kind === 'memory') {
    const magic = (scene: Scene) =>
      story.imagined !== undefined && says(textOf(words.slice(scene.fromWord, scene.toWord + 1)), [story.imagined])
    const right = kept.every((scene) => scene.imagined === magic(scene))
    const included = story.imagined === undefined || kept.some(magic)
    checks.push(check('directing', 'Marks what was imagined, and only that', right && included, answer))
  }
  if (story.puppets) {
    const used = new Set<string>(kept.flatMap(({ people, objects }) => [...people, ...objects]))
    const found = story.puppets.filter((puppet) => used.has(puppet)).length
    checks.push(check('directing', `Shows ${story.puppets.join(', ')}`, found / story.puppets.length, answer))
  }
  return checks
}

function describe({ quote, people, objects, action, imagined }: Scene): string {
  return `${quote} [${[...people, ...objects, action, ...(imagined ? ['imagined'] : [])].join(', ')}]`
}
