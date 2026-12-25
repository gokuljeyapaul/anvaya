const LINK = /[a-z][a-z0-9+.-]*:\/\/[^\s"'<>\\]+/giu
/** Services we ask by name, and made-up places. Any other address is somebody's private storage. */
const KNOWN = /^(api\.sarvam\.ai|ollama\.com|([a-z0-9-]+\.)*test)$/u

/** How a token begins when it says so itself. */
const NAMED =
  /\bbearer\s+[\w.~+/=-]{8,}|\beyJ[\w-]{8,}(\.[\w-]+)*|\b(sk|pk|rk)[-_][\w-]{12,}|\b(AKIA|ASIA)[A-Z0-9]{12,}/giu
const LONG = /[a-z0-9+/=]{32,}|[\w+/=.-]{40,}/giu
/** Base64 of an MP3 or a WAV. Those are meant to be kept. */
const SOUND = /^((SUQz|UklGR)[A-Za-z0-9+/]*|\/\/[A-Za-z0-9+/]{998,})=*$/u

/**
 * Takes out whatever could open a door: what follows an address, private addresses, and anything that looks like a
 * key. It looks at the value alone, because the next service will name its fields differently.
 */
export function harmless(text: string): string {
  if (SOUND.test(text)) return text
  return text
    .split(new RegExp(`(${LINK.source})`, 'giu'))
    .map((part, i) => (i % 2 === 1 ? withoutDoor(part) : part.replace(NAMED, 'removed').replace(LONG, withoutKey)))
    .join('')
}

/** The same for everything in an answer. */
export function harmlessAnswer(answer: unknown): unknown {
  if (answer === undefined) return undefined
  return JSON.parse(JSON.stringify(answer), (_key, value: unknown) =>
    typeof value === 'string' ? harmless(value) : value,
  ) as unknown
}

function withoutDoor(link: string): string {
  if (!URL.canParse(link)) return 'https://storage.test/removed'
  const { protocol, hostname, pathname } = new URL(link)
  if (!KNOWN.test(hostname)) return 'https://storage.test/removed'
  return `${protocol}//${hostname}${pathname}`
}

/** Letters and digits all mixed up. A long word has no digits, and the parts of an id are short. */
function withoutKey(run: string): string {
  const isMixed = /\d/u.test(run) && /[a-z]/iu.test(run)
  const isPlainRun = /^[a-z0-9+/=]+$/iu.test(run)
  return isMixed && (isPlainRun || (/[a-z]/u.test(run) && /[A-Z]/u.test(run))) ? 'removed' : run
}
