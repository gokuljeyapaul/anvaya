import { LIVE } from '@anvaya/shared'
import type { OnLine } from './keep-up'

const PING_EVERY_MS = 20_000
const PONG_WITHIN_MS = 10_000
/** What browsers say themselves of a line that broke. */
const BROKEN = 1006

type Opened = Pick<WebSocket, 'send' | 'close' | 'addEventListener'>
const ADDRESS = `/api/v1${LIVE.path}`

/**
 * Opens the live line, for `connect` of `createKeepUp`, and gives back how to close it. A phone that changes from one
 * network to another often keeps a line that nobody is on any more, so it has to answer now and then.
 */
export function connectLine(
  on: OnLine,
  open: () => Opened = () => new WebSocket(location.origin.replace(/^http/, 'ws') + ADDRESS),
): () => void {
  let pong: ReturnType<typeof setTimeout> | undefined
  let ping: ReturnType<typeof setInterval> | undefined
  let isOver = false
  const socket = open()

  function end(code: number | null): void {
    if (isOver) return
    isOver = true
    clearInterval(ping)
    clearTimeout(pong)
    if (code !== null) on.closed(code)
  }

  socket.addEventListener('open', () => {
    if (isOver) return
    ping = setInterval(() => {
      socket.send(LIVE.ping)
      clearTimeout(pong)
      pong = setTimeout(() => {
        // A dead line may take minutes to say that it is closed, so nobody waits for that.
        end(BROKEN)
        socket.close()
      }, PONG_WITHIN_MS)
    }, PING_EVERY_MS)
    on.opened()
  })
  socket.addEventListener('message', ({ data }) => {
    if (isOver) return
    clearTimeout(pong)
    if (data === LIVE.ring) on.rang()
    else on.answered()
  })
  socket.addEventListener('close', ({ code }) => {
    end(code)
  })

  return () => {
    end(null)
    socket.close()
  }
}
