import { isUnanswered } from './children-here'
import { isOpenBetween } from './knowing'
import { isSafeFor, wasOpened } from './safe'
import type { Clock } from './seeing-posts'
import type { Param, Viewer } from './viewer'

/** One for a child waits before its reader learns of it, as SQL over the id of a letter. Only the database's clock says when. */
const hasOpened = (id: string, by: Clock = 'now()') =>
  `exists (select 1 from letter opened where opened.id = ${id} and opened.opens_at <= ${by})`

/** Nor while a parent of the child has yet to answer for that circle. Whoever has it already keeps it. */
const isUnsaid = (id: string) => `exists (
  select 1 from letter unsaid_for where unsaid_for.id = ${id} and ${isUnanswered('unsaid_for.child_id', 'unsaid_for.circle_id')})`

/**
 * Whether a delivery has landed, as SQL over `letter_delivery` under this name. The clock decides, not a worker. Only
 * when a worker has already told its reader does it count as landed on a server whose clock is behind, or for a change
 * that began before that and had to wait. It never lands before it was looked at, or while it waits. Whether it may still be read, after somebody reported it, is another question.
 */
export function hasLanded(delivery: string, nowParam: Param, by?: Clock): string {
  return `(${delivery}.stopped_at is null and (${delivery}.told_at is not null
    or (${delivery}.lands_at <= ${nowParam}::timestamptz and ${hasOpened(`${delivery}.letter_id`, by)}
        and not ${isUnsaid(`${delivery}.letter_id`)}
        and ${wasOpened({ kind: 'letter', id: `${delivery}.letter_id` }, by)})))`
}

/** Its reader may not know of it yet: see `isComing`. */
export function isOnItsWay(delivery: string, nowParam: Param, by?: Clock): string {
  return `(${delivery}.stopped_at is null and not ${hasLanded(delivery, nowParam, by)})`
}

/** Whether its reader may know that something is on its way to them, as SQL over `letter` and a delivery of it. */
export function isComing(delivery: string, viewer: Viewer, nowParam: Param, by?: Clock): string {
  return `(${isOnItsWay(delivery, nowParam, by)} and not ${waitsForItsSender(delivery)} and ${hasOpened('letter.id', by)} and not ${isUnsaid('letter.id')}
    and ${isSafeFor({ kind: 'letter', id: 'letter.id', author: 'letter.from_id' }, viewer)})`
}

/** As SQL over a letter and a delivery of it, under these names. What is for everyone has nothing to wait for. */
export function waitsForItsSender(delivery: string, letter = 'letter'): string {
  return `(not ${letter}.to_everyone and not ${isOpenBetween({
    circle: `${letter}.circle_id`,
    viewer: `${delivery}.person_id`,
    other: `${letter}.from_id`,
  })})`
}

/**
 * Who may open a letter, as SQL over `letter`. The one definition: can() and every list use it.
 * Its sender always may, and its reader once it has landed and doesn't wait for its sender, each until they remove their
 * own copy.
 * A letter to everyone belongs to the circle, so its readers see it while they are in there.
 */
export function maySeeLetter(viewer: Viewer, nowParam: Param, by?: Clock): string {
  return `(letter.id in (
    select own.id from letter own where own.from_id = ${viewer} and own.removed_at is null
    union all
    select mine.letter_id from letter_delivery mine join letter theirs on theirs.id = mine.letter_id
     where mine.person_id = ${viewer} and mine.removed_at is null and ${hasLanded('mine', nowParam, by)}
       and not ${waitsForItsSender('mine', 'theirs')}
       and (not theirs.to_everyone or exists (
         select 1 from circle_member viewer
          where viewer.circle_id = theirs.circle_id and viewer.person_id = ${viewer} and viewer.removed_at is null))
  ) and ${isSafeFor({ kind: 'letter', id: 'letter.id', author: 'letter.from_id' }, viewer)})`
}
