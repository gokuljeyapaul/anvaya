import { basename, dirname, join } from 'node:path'
import { BaseSequencer } from 'vitest/node'
import type { TestSpecification } from 'vitest/node'
import { partsOf } from './parts'

/** Seconds on GitHub of the test files that take longest, on 26 December 2026. */
const LONG: Record<string, number> = {
  'integration/children-walk.test.ts': 159,
  'integration/live-test-runs.test.ts': 122,
  'integration/clean-command.test.ts': 106,
  'journeys/all.test.ts': 87,
  'integration/deploy-workflow-runs.test.ts': 83,
  'integration/evals-paid-once.test.ts': 70,
  'integration/live-line-only-for-news.test.ts': 70,
  'integration/helper-and-closing.test.ts': 45,
  'behaviour/stage-21-safe-to-share.test.ts': 45,
  'integration/migrate-command.test.ts': 44,
  'integration/supabase-database.test.ts': 39,
  'behaviour/stage-13-whatever-is-posted.test.ts': 38,
  'integration/kept-in-a-folder.test.ts': 35,
  'integration/calm-attacks-4.test.ts': 35,
  'integration/how-long-it-is.test.ts': 35,
  'integration/try-live-runs.test.ts': 32,
  'integration/joined-before-they-were-known.test.ts': 31,
  'integration/a-fair-share.test.ts': 30,
  'integration/a-voice-needs-your-yes.test.ts': 30,
}
/** Of all the others, on average. */
const SHORT: Record<string, number> = { unit: 0.5, smoke: 4, behaviour: 8, integration: 8 }

const nameOf = (path: string) => join(basename(dirname(path)), basename(path))
const secondsOf = (path: string) => LONG[nameOf(path)] ?? SHORT[basename(dirname(path))] ?? 5

/** Every file in exactly one part, and all parts about as long, whichever of them a change makes run. */
export const deal = (paths: string[], count: number): string[][] => partsOf(paths, count, secondsOf)

/** The long ones that there are, the longest first, for the test that none has another name by now. */
export const LONGEST = Object.keys(LONG)

/** `--shard` on its own deals the files out by a fingerprint of their name, however long they take. */
export class ByLength extends BaseSequencer {
  override shard(files: TestSpecification[]): Promise<TestSpecification[]> {
    const { index, count } = this.ctx.config.shard ?? { index: 1, count: 1 }
    const paths = files.map(({ moduleId }) => moduleId)
    const mine = new Set(deal(paths, count)[index - 1])
    return Promise.resolve(files.filter(({ moduleId }) => mine.has(moduleId)))
  }
}
