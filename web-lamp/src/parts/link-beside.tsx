import type { ComponentProps } from 'react'
import { goTo, useAddress } from '../../../web-grey/src/router'
import { hasRoom } from './beside'

/** Where a list and what is opened from it stand side by side, the list stays where they had read to. */
export function LinkBeside({
  to,
  open,
  ...rest
}: { to: string; open?: () => void } & Omit<ComponentProps<'a'>, 'href' | 'onClick'>) {
  return (
    <a
      {...rest}
      href={to}
      aria-current={useAddress() === to ? 'page' : undefined}
      onClick={(event) => {
        if (event.metaKey || event.ctrlKey || event.shiftKey) return
        event.preventDefault()
        open?.()
        if (!hasRoom()) {
          goTo(to)
          return
        }
        window.history.pushState(null, '', to)
        window.dispatchEvent(new PopStateEvent('popstate'))
      }}
    />
  )
}
