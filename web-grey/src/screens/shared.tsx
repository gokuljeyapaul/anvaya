import type { PostingState, SharedThing } from '../../../web/src/flows'
import { useLanguage } from '../copy'
import { onDay } from '../dates'
import { CheckNote } from '../parts/check-note'
import { Page } from '../parts/page'
import { Link } from '../router'

type Shared = Extract<PostingState, { show: 'shared' }>

/** What became of it: one post, or a letter for each circle. */
export function SharedScreen({ state: { things, circles }, back }: { state: Shared; back: string | undefined }) {
  const [{ words: copy, langs }] = useLanguage()
  const namesOf = ({ circleIds }: SharedThing) =>
    circles.filter(({ id }) => circleIds.includes(id)).map(({ name }) => name)
  const isLetter = things.some(({ kind }) => kind === 'letter')
  const isOut = things.some(({ check }) => check === null || check.status === 'fine')
  const which = isOut ? (isLetter ? 'letter' : 'post') : 'held'
  const title = copy.post.shared.title[which]
  return (
    <Page title={title} heading={<span lang={langs.post.shared.title[which]}>{title}</span>}>
      {things.map((thing) => (
        <section key={thing.id} className="col" data-step="post.done">
          <CheckNote check={thing.check} />
          <Link to={thing.kind === 'post' ? `/posts/${thing.id}` : `/letters/${thing.id}`} className="card outlined">
            <b>{copy.post.shared.with({ names: namesOf(thing) })}</b>
            {thing.kind === 'letter' && thing.landsOn && (
              <span className="small soft">
                {copy.post.shared.lands({ day: onDay(thing.landsOn) })} {copy.post.shared.takeBack}
              </span>
            )}
            <span className="under">{copy.post.shared.see}</span>
          </Link>
        </section>
      ))}
      <Link to={back === undefined ? '/' : `/circles/${back}`} className="big end" data-step="post.back">
        {copy.post.shared.done}
      </Link>
    </Page>
  )
}
