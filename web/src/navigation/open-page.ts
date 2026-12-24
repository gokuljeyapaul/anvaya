import type { Output, Thread } from '@anvaya/shared'
import type { Call, Result } from '../api/client'

export type Page =
  | { show: 'home'; home: Output<'home'> }
  | { show: 'thread'; thread: Thread }
  /** `then` is where to go afterwards. */
  | { show: 'sign_in'; then: string }
  /** Says the same thing whether it is someone else's or was never there. */
  | { show: 'nothing_here' }
  | { show: 'try_again' }

const THREAD = /^\/threads\/([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$/

/** Decides what someone sees when they open Anvaya, or a link into it. Only known pages open. */
export async function openPage(call: Call, path: string): Promise<Page> {
  if (path === '/') {
    const home = await call('home', {})
    return home.ok ? { show: 'home', home: home.data } : refused(home.error, path)
  }
  const threadId = THREAD.exec(path)?.[1]
  if (threadId === undefined) return { show: 'nothing_here' }
  const thread = await call('seeThread', { threadId })
  return thread.ok ? { show: 'thread', thread: thread.data } : refused(thread.error, path)
}

function refused(error: Extract<Result<unknown>, { ok: false }>['error'], path: string): Page {
  if (error === 'sign_in_required') return { show: 'sign_in', then: path }
  return { show: error === 'not_found' ? 'nothing_here' : 'try_again' }
}
