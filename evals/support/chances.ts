import { existsSync, readFileSync } from 'node:fs'

const FOLDER = new URL('../recorded/sarvam/judging/', import.meta.url)
const MOODS = ['gentle', 'sad', 'unsure'] as const
type Chances = Record<string, number>

/**
 * How likely Prism thought each mood, read straight from its recorded answers. The threshold is applied after
 * the answer, so it can be chosen here without asking again. Only ever for practice stories.
 */
export function chances(ids: string[]): string {
  const rows = ids
    .map((id) => ({ id, chance: moodsOf(id) }))
    .toSorted((a, b) => (b.chance?.gentle ?? -1) - (a.chance?.gentle ?? -1))
    .map(
      ({ id, chance }) => id.padEnd(30) + MOODS.map((mood) => (chance?.[mood]?.toFixed(4) ?? '-').padStart(9)).join(''),
    )
  return [
    'Practice stories, most gentle first'.padEnd(36),
    ' '.repeat(30) + MOODS.map((mood) => mood.padStart(9)).join(''),
    ...rows,
  ].join('\n')
}

function moodsOf(id: string): Chances | undefined {
  const file = new URL(`${id}.json`, FOLDER)
  if (!existsSync(file)) return undefined
  const recorded = JSON.parse(readFileSync(file, 'utf8')) as {
    answer?: { answers?: Record<string, { probabilities?: Chances }> }
  }[]
  return recorded
    .flatMap(({ answer }) => Object.values(answer?.answers ?? {}))
    .map(({ probabilities }) => probabilities)
    .find((one) => one && 'gentle' in one)
}
