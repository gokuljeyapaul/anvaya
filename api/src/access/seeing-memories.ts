import { mayHear } from './hearing'
import { maySeeLetter } from './seeing-letters'
import { maySeePost } from './seeing-posts'
import type { Param, Viewer } from './viewer'

/**
 * Who may open a memory, as SQL over `memory`. The one definition: can() and every list use it.
 * Its owner always may. Others may while they are in a circle it is shared with. So may they open the files put
 * straight into it, but nothing else that is in it.
 */
export function maySeeMemory(viewer: Param): string {
  return `memory.id in (
    select own.id from memory own where own.owner_id = ${viewer}
    union all
    select shared.memory_id from memory_circle shared
      join circle_member viewer on viewer.circle_id = shared.circle_id
     where viewer.person_id = ${viewer} and viewer.removed_at is null
  )`
}

/**
 * Whether someone could open a thing in a memory by itself, as SQL over `memory_thing`, with `post`, `turn`, `thread`
 * and `letter` joined where it has one. It asks the same rules as those things themselves, so a memory can never show
 * more. A file put straight into it goes wherever the memory goes.
 */
export function maySeeThing(viewer: Viewer, nowParam: Param): string {
  return `case
    when memory_thing.post_id is not null then ${maySeePost(viewer)}
    when memory_thing.turn_id is not null then ${mayHear(viewer)}
    when memory_thing.letter_id is not null then ${maySeeLetter(viewer, nowParam)}
    else true end`
}
