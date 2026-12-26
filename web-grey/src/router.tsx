import { useSyncExternalStore } from 'react'
import type { ComponentProps } from 'react'

const MOVED = 'popstate'

function watch(changed: () => void): () => void {
  window.addEventListener(MOVED, changed)
  return () => {
    window.removeEventListener(MOVED, changed)
  }
}

export const useAddress = () => useSyncExternalStore(watch, () => window.location.pathname + window.location.search)

/** With `instead`, going back doesn't come here again. */
export function goTo(address: string, { instead = false } = {}): void {
  if (instead) window.history.replaceState(null, '', address)
  else window.history.pushState(null, '', address)
  window.scrollTo(0, 0)
  window.dispatchEvent(new PopStateEvent(MOVED))
}

/** A real link, so it can be opened in a new tab too. */
export function Link({ to, ...rest }: { to: string } & Omit<ComponentProps<'a'>, 'href' | 'onClick'>) {
  return (
    <a
      {...rest}
      href={to}
      onClick={(event) => {
        if (event.metaKey || event.ctrlKey || event.shiftKey) return
        event.preventDefault()
        goTo(to)
      }}
    />
  )
}
