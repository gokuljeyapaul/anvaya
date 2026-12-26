/** Something that changes, and that a screen can watch. React reads it through `useFlow`, and tests read it as it is. */
export interface Flow<S> {
  now: () => S
  /** Gives back how to stop watching. */
  watch: (changed: () => void) => () => void
}

export interface Held<S> extends Flow<S> {
  set: (next: S) => void
}

export function hold<S>(first: S): Held<S> {
  let current = first
  const watching = new Set<() => void>()
  return {
    now: () => current,
    watch(changed) {
      watching.add(changed)
      return () => watching.delete(changed)
    },
    set(next) {
      current = next
      for (const changed of watching) changed()
    },
  }
}
