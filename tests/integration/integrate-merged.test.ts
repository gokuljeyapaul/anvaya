import { beforeAll, describe, expect, it } from 'vitest'
import { MARKER } from '../../scripts/integrate/comment.js'
import { byUs, standInGitHub } from '../support/github-api'
import { runWith } from '../support/integrate-run'
import type { GitHub } from '../support/integrate-run'
import { temporaryFolders } from '../support/temporary'

const newFolder = temporaryFolders()
let github: GitHub
beforeAll(async () => void (github = await standInGitHub()))

const asset = (id: number, name: string, label?: string) => ({ id, name, type: 'x', bytes: 1, ...(label && { label }) })
const OURS = [
  asset(1, 'pr-12-run-70-1-grey-whole.mp4'),
  asset(2, 'pr-12-run-70-1-grey-whole.vtt'),
  asset(3, 'pr-12-run-70-1-grey-ask.mp4'),
]
const COMMENT = `${MARKER}\n\n## integrate-it\n\n[The whole film](x)`
const closed = async (mergedAt: string | null, assets = OURS, more: object = {}) => {
  const pull = { number: 12, state: 'closed', merged_at: mergedAt }
  const known = { assets: assets.map((one) => ({ ...one })), comments: [byUs(70, COMMENT)], pull, ...more }
  return runWith(github, await newFolder(), 'clear', { action: 'closed', known })
}
const left = ({ now }: Awaited<ReturnType<typeof closed>>) => now.assets?.map(({ id }) => id)
const now = () => new Date().toISOString()

describe('the films of a pull request that is over', () => {
  it('leave only the whole one after a merge, and the comment says until when', async () => {
    const done = await closed('2099-01-01T10:00:00Z')
    expect(done.code, done.said).toBe(0)
    expect(left(done)).toEqual([1])
    const [comment] = done.now.comments
    expect(comment?.body).toMatch(
      /> Merged\. The whole film stays here until 31 January 2099: \[Grey design\]\(https:\S+\/pr-12-run-70-1-grey-whole\.mp4\)/,
    )
    expect(comment?.body.startsWith(MARKER)).toBe(true)
  })

  it('all go without a merge, and the comment stays as it is', async () => {
    const done = await closed(null)
    expect(left(done)).toEqual([])
    expect(done.now.comments[0]?.body).toBe(COMMENT)
  })

  it('say it only once when that job runs again', async () => {
    const once = await closed(now())
    const { assets, comments } = once.now
    const again = await closed(now(), assets as typeof OURS, { comments })
    expect(left(again)).toEqual([1])
    expect(again.now.comments[0]?.body.match(/> Merged/g)).toHaveLength(1)
  })

  it('all stay when GitHub doesn’t let us write on them, and the job is red', async () => {
    const done = await closed(now(), OURS, { fails: /^PATCH/ })
    expect([done.code, left(done)]).toEqual([1, [1, 2, 3]])
  })

  it('go when their time is over, with the next one that is closed, and not a day before', async () => {
    const assets = [
      asset(4, 'pr-3-run-1-1-grey-whole.mp4', 'Kept until 2020-01-01'),
      asset(5, 'pr-4-run-1-1-grey-whole.mp4', 'Kept until 2099-01-01'),
      asset(6, 'pr-5-run-1-1-grey-whole.mp4'),
      asset(7, 'pr-6-run-1-1-grey-whole.mp4', `Kept until ${now().slice(0, 10)}`),
    ]
    expect(left(await closed(null, assets))).toEqual([5, 6, 7])
  })

  it('change nobody else’s comment', async () => {
    const theirs = { ...byUs(70, COMMENT), user: { login: 'arjun', type: 'User' } }
    expect((await closed(now(), OURS, { comments: [theirs] })).now.comments[0]?.body).toBe(COMMENT)
  })
})
