import { isUnwanted } from './safe'
import type { Param } from './viewer'

/** The one they gave is still being looked at, or was held. Nobody else may know of it. */
const waits = (viewer: Param) => `(thread.wanted_title is not null and exists (
  select 1 from safety_check mine where mine.thread_id = thread.id and mine.author_id = ${viewer}))`

/** What somebody who may hear something in a conversation reads as its title, as SQL over `thread`. */
export const titleFor = (viewer: Param) => `case
  when ${waits(viewer)} then thread.wanted_title
  when thread.titled_by = ${viewer}
    or not ${isUnwanted({ kind: 'thread', id: 'thread.id', author: 'thread.titled_by' }, viewer)} then thread.title end`

/** Since when it has had the title that they read. */
export const titledAtFor = (viewer: Param) =>
  `case when ${waits(viewer)} then thread.wanted_at else thread.titled_at end`
