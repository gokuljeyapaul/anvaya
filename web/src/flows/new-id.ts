/** An older phone, and an address without https, have no `randomUUID`. */
export function newId(): string {
  const { randomUUID } = crypto as Partial<Crypto>
  if (randomUUID) return crypto.randomUUID()
  const hex = Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, '0'))
  const all = hex.join('')
  const parts = [all.slice(0, 8), all.slice(8, 12), `4${all.slice(13, 16)}`, `8${all.slice(17, 20)}`, all.slice(20)]
  return parts.join('-')
}
