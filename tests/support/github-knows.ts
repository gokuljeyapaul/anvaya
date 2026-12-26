import type { IncomingMessage } from 'node:http'

export interface Written {
  number: number
  id: number
  body: string
  state: string
  title?: string
  labels?: string[]
  created_at?: string
  user: { login: string; type: string }
}
interface Commit {
  sha: string
  message: string
  parents: string[]
  tree?: { sha: string }
  author?: Person
  committer?: Person
}
export interface Person {
  name: string
  email: string
}
/** What the stand-in for GitHub knows. */
export interface Known {
  /** Which files each commit has, by the commit. */
  trees: Record<string, Record<string, string>>
  refs: Record<string, string>
  /** The branches that open pull requests come from. */
  openFrom: string[]
  commits: Commit[]
  checks: { name: string; conclusion: string | null; html_url: string }[]
  roles: Record<string, string>
  files: string[]
  /** Who brought which commit last. */
  pushes: { after: string; actor: { login: string } | null }[]
  /** The rest of what it says about the pull request. */
  pull: object
  isDraft: boolean
  /** What it says when it is asked to make it a draft. */
  drafts: 'yes' | 'refuses' | 'only says so'
  comments: Written[]
  issues: Written[]
  /** Issues that somebody else opens right after ours. */
  meanwhile: Written[]
  assets: { id: number; name: string; type: string; bytes: number; state?: string; label?: string }[] | null
  fails: RegExp | null
  /** The first try to send this file goes wrong, and may leave half of it behind. */
  failsOnce: { name: string; status: number; isHalf: boolean } | null
  /** How many milliseconds it takes for a file. */
  slow: number
}
export interface Moves {
  repository: string
  name: string
  before: string
  after: string
}

/** What was sent, or how long it is when it is a file. */
export async function sentWith(request: IncomingMessage): Promise<Record<string, unknown>> {
  const pieces: Uint8Array[] = []
  for await (const piece of request) pieces.push(piece as Uint8Array)
  const sent = Buffer.concat(pieces)
  if (request.headers['content-type'] !== 'application/json') return { bytes: sent.length }
  return JSON.parse(sent.toString()) as Record<string, unknown>
}
