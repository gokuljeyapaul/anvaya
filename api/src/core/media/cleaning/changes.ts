import { Unclean } from './bytes'
import type { Bytes } from './bytes'

/** Bytes to write over. Null means zeros. Nothing ever moves, so everything that says where something is stays right. */
export interface Change {
  from: number
  to: number
  bytes: Bytes | null
}

export const zeros = (from: number, to: number): Change => ({ from, to, bytes: null })

/** In order, with zeros that touch or overlap made into one. */
export function inOrder(changes: Change[]): Change[] {
  const ordered: Change[] = []
  for (const change of changes.toSorted((a, b) => a.from - b.from)) {
    const last = ordered.at(-1)
    if (last && !last.bytes && !change.bytes && change.from <= last.to) last.to = Math.max(last.to, change.to)
    else ordered.push({ ...change })
  }
  return ordered
}

/** Makes the changes while the file streams past, so only one piece of it is ever in memory. */
export function changing(changes: Change[], size: number): TransformStream<Bytes, Bytes> {
  const ordered = inOrder(changes)
  let next = 0
  let at = 0
  return new TransformStream({
    transform(piece, out) {
      const end = at + piece.length
      let changed = piece
      for (let i = next; i < ordered.length; i += 1) {
        const change = ordered[i]
        if (!change || change.from >= end) break
        if (changed === piece) changed = piece.slice()
        write(changed, at, change)
        if (change.to <= end && i === next) next += 1
      }
      at = end
      out.enqueue(changed)
    },
    flush() {
      if (at !== size) throw new Unclean()
    },
  })
}

function write(piece: Bytes, at: number, { from, to, bytes }: Change): void {
  const [start, end] = [Math.max(from, at), Math.min(to, at + piece.length)]
  if (bytes) piece.set(bytes.subarray(start - from, end - from), start - at)
  else piece.fill(0, start - at, end - at)
}
