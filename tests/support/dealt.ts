import { basename, dirname, join } from 'node:path'
import { BaseSequencer } from 'vitest/node'
import type { TestSpecification } from 'vitest/node'
import { longestFirst, partsOf } from './parts'

/** Seconds on GitHub of the test files that take longest, on 26 December 2026. */
const LONG: Record<string, number> = {
  'integration/children-walk.test.ts': 147,
  'journeys/all.test.ts': 135,
  'integration/live-test-runs.test.ts': 113,
  'integration/clean-command.test.ts': 112,
  'integration/deploy-workflow-runs.test.ts': 84,
  'integration/helper-and-closing.test.ts': 57,
  'integration/joined-before-they-were-known.test.ts': 47,
  'behaviour/stage-21-safe-to-share.test.ts': 43,
  'integration/evals-paid-once.test.ts': 41,
  'integration/calm-attacks-4.test.ts': 39,
  'behaviour/stage-13-whatever-is-posted.test.ts': 39,
  'integration/supabase-database.test.ts': 38,
  'integration/live-line-only-for-news.test.ts': 38,
  'integration/try-live-runs.test.ts': 37,
  'integration/migrate-command.test.ts': 34,
  'integration/live-screens.test.ts': 33,
  'integration/local.test.ts': 27,
  'integration/child-shelf.test.ts': 26,
  'integration/worker.test.ts': 25,
  'integration/saying-who-joined.test.ts': 25,
  'integration/testing-place.test.ts': 24,
  'integration/how-long-it-is.test.ts': 24,
  'integration/kept-in-a-folder.test.ts': 23,
  'behaviour/stage-26-a-question-gathers-the-family.test.ts': 23,
  'integration/new-attacks.test.ts': 22,
  'integration/sent-attacks.test.ts': 21,
  'integration/letter-times-locally.test.ts': 21,
  'integration/gathering-sides.test.ts': 21,
  'integration/kept-for-a-while.test.ts': 20,
  'integration/integrate-ai-asking-again.test.ts': 20,
  'integration/close-circle.test.ts': 20,
  'integration/close-account.test.ts': 20,
  'integration/a-fair-share.test.ts': 20,
}
/** Of all the others, on average. */
const SHORT: Record<string, number> = { unit: 0.1, smoke: 3, behaviour: 6.5, integration: 6.4 }

const nameOf = (path: string) => join(basename(dirname(path)), basename(path))
const secondsOf = (path: string) => LONG[nameOf(path)] ?? SHORT[basename(dirname(path))] ?? 5

/** Every file in exactly one part, and all parts about as long, whichever of them a change makes run. */
export const deal = (paths: string[], count: number): string[][] => partsOf(paths, count, secondsOf)

/** The longest first, so that none of them is still running alone at the end. */
export const inOrder = (paths: string[]) => longestFirst(paths, secondsOf)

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

  override sort(files: TestSpecification[]): Promise<TestSpecification[]> {
    const places = inOrder(files.map(({ moduleId }) => moduleId))
    return Promise.resolve(files.toSorted((a, b) => places.indexOf(a.moduleId) - places.indexOf(b.moduleId)))
  }
}
