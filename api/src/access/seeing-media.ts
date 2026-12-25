import { mayHear } from './hearing'
import { isClosedFile, maySeePictureOf } from './safe'
import { maySeeLetter } from './seeing-letters'
import { maySeeMemory } from './seeing-memories'
import { maySeePost } from './seeing-posts'
import type { Param } from './viewer'

/**
 * Who may open a file, as SQL over `media`. The one definition. Whoever can see the thing it belongs to may: a post, a
 * letter, a memory, or a profile, which everyone in the same circle sees. Its owner may too, but a recording in a story
 * follows the story: whoever took somebody's place owns what they told, before anyone has said that it is them.
 * A picture or film in something that was closed opens for nobody.
 */
export function maySeeMedia(viewer: Param, nowParam: Param): string {
  return `(media.deleted_at is null and not ${isClosedFile} and (
    (media.owner_id = ${viewer} and not exists (
      select 1 from turn join thread on thread.id = turn.thread_id
       where turn.audio_path = media.path and not ${mayHear(viewer)}))
    or exists (
      select 1 from post_media join post on post.id = post_media.post_id
       where post_media.media_id = media.id and ${maySeePost(viewer)})
    or exists (
      select 1 from letter_media join letter on letter.id = letter_media.letter_id
       where letter_media.media_id = media.id and ${maySeeLetter(viewer, nowParam)})
    or exists (
      select 1 from memory_thing join memory on memory.id = memory_thing.memory_id
       where memory_thing.media_id = media.id and ${maySeeMemory(viewer)})
    or exists (
      select 1 from person owner
        join circle_member theirs on theirs.person_id = owner.id and theirs.removed_at is null
        join circle_member mine on mine.circle_id = theirs.circle_id and mine.removed_at is null
       where owner.picture_id = media.id and mine.person_id = ${viewer}
         and ${maySeePictureOf('owner.id', viewer)})
  ))`
}
