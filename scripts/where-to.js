const LOCAL = ['localhost', '127.0.0.1', '[::1]']
/** Where `npm run dev:web` has the website, which is the only page a server on this machine listens to. */
const LOCAL_PAGE = 'http://localhost:5173'

/**
 * Where the journeys go, from what was typed after `npm run test:journeys --`. Throws rather than touch a server that
 * real families may be using.
 * @param {string[]} typed
 */
export function whereTo(typed) {
  const left = [...typed]
  const has = (/** @type {string} */ flag) => {
    const at = left.indexOf(flag)
    if (at >= 0) left.splice(at, 1)
    return at >= 0
  }
  const after = (/** @type {string} */ flag) => {
    const at = left.indexOf(flag)
    if (at < 0) return null
    const [, value] = left.splice(at, 2)
    if (value === undefined || value.startsWith('--')) throw new Error(`Say something after ${flag}.`)
    return value
  }

  const at = after('--at')
  const [origin, emails] = [after('--origin'), after('--emails')]
  const [evenIfLive, withAi, tell] = [has('--even-if-live'), has('--with-ai'), has('--tell')]
  if (at === null) {
    const stray = [origin && '--origin', emails && '--emails', evenIfLive && '--even-if-live', withAi && '--with-ai']
    const first = stray.find(Boolean)
    if (first) throw new Error(`${first} only makes sense together with --at <address>.`)
    return { at, origin: null, emails, isLocal: true, withAi, tell, rest: left }
  }
  if (!URL.canParse(at) || !/^https?:$/.test(new URL(at).protocol)) throw new Error(`${at} is not a web address.`)
  const { hostname, origin: page } = new URL(at)
  const isLocal = LOCAL.includes(hostname)
  if (!isLocal && !evenIfLive) {
    throw new Error(
      `${hostname} isn't this machine, so real families may be using it. If you are sure, add --even-if-live.`,
    )
  }
  const address = at.replace(/\/+$/, '')
  return { at: address, origin: origin ?? (isLocal ? LOCAL_PAGE : page), emails, isLocal, withAi, tell, rest: left }
}
