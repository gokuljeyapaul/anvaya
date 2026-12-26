import type { Named } from '@anvaya/shared'
import { Puppet } from '../puppets/puppet'
import { figureFrom } from '../puppets/who'

/** Somebody's puppet in a small light. Their name always stands beside it. */
export function Face({ who, members }: { who: Named; members: Parameters<typeof figureFrom>[0] }) {
  return (
    <span className="small-light">
      <Puppet figure={figureFrom(members, who)} />
    </span>
  )
}
