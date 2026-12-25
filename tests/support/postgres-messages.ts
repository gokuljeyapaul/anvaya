/** The few pieces of how Postgres talks that a stand-in server needs. */

export const SSL_REQUEST = 80877103

export function message(type: string, ...parts: (string | number[])[]): Buffer {
  const body = Buffer.concat(
    parts.map((part) => (typeof part === 'string' ? Buffer.from(`${part}\0`) : Buffer.from(part))),
  )
  const length = Buffer.alloc(4)
  length.writeInt32BE(body.length + 4)
  return Buffer.concat([Buffer.from(type), length, body])
}

export const refusal = (code: string, text: string) => message('E', 'SFATAL', `C${code}`, `M${text}`, [0])
export const READY = message('Z', [...Buffer.from('I')])
export const ASKS_PASSWORD = message('R', [0, 0, 0, 3])
export const WELCOME = Buffer.concat([
  message('R', [0, 0, 0, 0]),
  message('S', 'server_version', '17.0'),
  message('S', 'client_encoding', 'UTF8'),
  message('S', 'standard_conforming_strings', 'on'),
  message('S', 'DateStyle', 'ISO, MDY'),
  message('S', 'TimeZone', 'UTC'),
  message('S', 'integer_datetimes', 'on'),
  READY,
])

/** Cuts what arrives into whole messages. The first ones have no letter in front. */
export function createReader(): { add: (bytes: Buffer) => void; next: (hasType: boolean) => Buffer | null } {
  let waiting = Buffer.alloc(0)
  return {
    add: (bytes) => (waiting = Buffer.concat([waiting, bytes])),
    next(hasType) {
      const start = hasType ? 1 : 0
      if (waiting.length < start + 4) return null
      const end = start + waiting.readInt32BE(start)
      if (waiting.length < end) return null
      const whole = waiting.subarray(0, end)
      waiting = waiting.subarray(end)
      return whole
    },
  }
}

/** The texts in a message, one after another. */
export const textsIn = (whole: Buffer, from = 5) => whole.subarray(from).toString('utf8').split('\0')

/** Whether the server says it is done, and not in the middle of a transaction. */
export function isIdleAfter(answer: Uint8Array): boolean {
  const bytes = Buffer.from(answer)
  let status = ''
  for (let at = 0; at + 5 <= bytes.length; at += 1 + bytes.readInt32BE(at + 1)) {
    if (bytes[at] === 0x5a) status = String.fromCharCode(bytes[at + 5] ?? 0)
  }
  return status === 'I'
}
