import type { Result } from '../api/client'

/** Asks for several things at the same moment, and gives all of them, or the first refusal in the order they are listed. */
export async function together<T extends unknown[]>(
  ...asked: { [K in keyof T]: Promise<Result<T[K]>> }
): Promise<Result<T>> {
  const all: unknown[] = []
  for (const result of await Promise.all<Result<unknown>>(asked)) {
    if (!result.ok) return result
    all.push(result.data)
  }
  return { ok: true, data: all as T }
}
