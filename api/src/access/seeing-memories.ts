import { isHeldFrom, isSafeFor } from './safe'
import { isTalking, mayHear } from './hearing'
import { maySeeLetter, waitsForItsSender } from './seeing-letters'
import { isOpenIn, maySeePost } from './seeing-posts'
import type { Clock } from './seeing-posts'
import type { Param, Viewer } from './viewer'

/**
 * Who may open a memory, as SQL over `memory`. The one definition: can() and every list use it.
 * Its owner always may. Others may while they are in a circle it has opened in, once it was looked at. So may they
 * open the files put straight into it, but nothing else that is in it.
 */
export function maySeeMemory(viewer: Viewer, by?: Clock): string {
  return `(memory.id in (
    select own.id from memory own where own.owner_id = ${viewer}
    union all
    select shared.memory_id from memory_circle shared
      join circle_member viewer on viewer.circle_id = shared.circle_id
     where viewer.person_id = ${viewer} and viewer.removed_at is null and ${isOpenIn('shared', by)}
  ) and ${isSafeFor({ kind: 'memory', id: 'memory.id', author: 'memory.owner_id' }, viewer)})`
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

/**
 * Whether a thing in a memory is held, or is between this person and somebody who has yet to say "Yes, that's them", as
 * SQL like the one above. They are never told that there is such a thing, not even after "Not them".
 * A post that waits to open is as good as private, so nothing changes for them when somebody shares it.
 */
export function waitsForThem(viewer: Param): string {
  return `case
    when memory_thing.post_id is not null then
      ${isHeldFrom({ kind: 'post', id: 'post.id', author: 'post.author_id' }, viewer)}
      and exists (select 1 from post_circle opened where opened.post_id = post.id and ${isOpenIn('opened')})
    when ${isHeldFrom({ kind: 'turn', id: 'memory_thing.turn_id', author: 'turn.author_id' }, viewer)} then true
    when ${isHeldFrom({ kind: 'letter', id: 'memory_thing.letter_id', author: 'letter.from_id' }, viewer)} then true
    when memory_thing.turn_id is not null then
      ${viewer} in (thread.asked_by, thread.teller_id) and not ${isTalking(viewer)}
    when memory_thing.letter_id is not null then exists (
      select 1 from letter_delivery mine
       where mine.letter_id = letter.id and mine.person_id = ${viewer} and ${waitsForItsSender('mine')})
    else false end`
}
