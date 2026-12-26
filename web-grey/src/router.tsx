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

/** With `instead`, going back doesn't come here again. With `stay`, they stay where they had read to. */
export function goTo(address: string, { instead = false, stay = false } = {}): void {
  if (instead) window.history.replaceState(null, '', address)
  else window.history.pushState(null, '', address)
  if (!stay) window.scrollTo(0, 0)
  window.dispatchEvent(new PopStateEvent(MOVED))
}

type LinkProps = {
  to: string
  /** Asked when it is tapped, for a design that shows a list and what is opened from it side by side. */
  stay?: () => boolean
} & Omit<ComponentProps<'a'>, 'href'>

/** A real link, so it can be opened in a new tab too. Then `onClick` isn't called. */
export function Link({ to, stay, onClick, ...rest }: LinkProps) {
  return (
    <a
      {...rest}
      href={to}
      onClick={(event) => {
        if (event.metaKey || event.ctrlKey || event.shiftKey) return
        onClick?.(event)
        if (event.defaultPrevented) return
        event.preventDefault()
        goTo(to, { stay: stay?.() ?? false })
      }}
    />
  )
}
