import type { PostingState, SharedThing } from '../../../web/src/flows'
import { en } from '../copy/en'
import { onDay } from '../dates'
import { CheckNote } from '../parts/check-note'
import { Page } from '../parts/page'
import { Link } from '../router'

type Shared = Extract<PostingState, { show: 'shared' }>

/** What became of it: one post, or a letter for each circle. */
export function SharedScreen({ state: { things, circles }, back }: { state: Shared; back: string | undefined }) {
  const namesOf = ({ circleIds }: SharedThing) =>
    new Intl.ListFormat('en-GB').format(circles.filter(({ id }) => circleIds.includes(id)).map(({ name }) => name))
  const isLetter = things.some(({ kind }) => kind === 'letter')
  const isOut = things.some(({ check }) => check === null || check.status === 'fine')
  const kind = isLetter ? 'letter' : 'post'
  return (
    <Page title={en.post.shared.title[isOut ? kind : 'held']}>
      {things.map((thing) => (
        <section key={thing.id} className="col" data-step="post.done">
          <CheckNote check={thing.check} words={en.check} />
          <Link to={thing.kind === 'post' ? `/posts/${thing.id}` : `/letters/${thing.id}`} className="card outlined">
            <b>{en.post.shared.with(namesOf(thing))}</b>
            {thing.kind === 'letter' && thing.landsOn && (
              <span className="small soft">
                {en.post.shared.lands(onDay(thing.landsOn))} {en.post.shared.takeBack}
              </span>
            )}
            <span className="under">{en.post.shared.see}</span>
          </Link>
        </section>
      ))}
      <Link to={back === undefined ? '/' : `/circles/${back}`} className="big end" data-step="post.back">
        {en.post.shared.done}
      </Link>
    </Page>
  )
}
