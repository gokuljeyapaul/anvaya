import type { ComponentProps } from 'react'
import { Link, useAddress } from '../../../web-grey/src/router'
import { hasRoom } from './beside'

/** Where a list and what is opened from it stand side by side, the list stays where they had read to. */
export function LinkBeside(props: Omit<ComponentProps<typeof Link>, 'stay'>) {
  return <Link {...props} stay={hasRoom} aria-current={useAddress() === props.to ? 'page' : undefined} />
}
