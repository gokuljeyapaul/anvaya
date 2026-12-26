import type { PostingState, SharedThing, usePosting } from '../../../web/src/flows'
import { useLanguage, useWords } from '../copy'
import { onDay } from '../../../web-grey/src/dates'
import { Opens, StoppedNote, StopTroubleNote } from '../parts/calm'
import { CheckNote } from '../parts/check-note'
import { Page } from '../parts/page'
import { Link } from '../../../web-grey/src/router'

type Shared = Extract<PostingState, { show: 'shared' }>

interface Props {
  state: Shared
  flow: ReturnType<typeof usePosting>[1]
  back: string
}

/** What became of it: one post, or a letter for each circle. */
export function SharedScreen({ state: { things, circles }, flow, back }: Props) {
  const copy = useWords()
  const namesOf = ({ circleIds }: SharedThing) =>
    circles.filter(({ id }) => circleIds.includes(id)).map(({ name }) => name)
  const { title, lang } = titleOf(things, useLanguage()[0])
  return (
    <Page title={title} quiet={!isShared(things)} heading={<span lang={lang}>{title}</span>}>
      {things.map((thing) => (
        <section key={thing.id} className="stack" data-step="post.done">
          <CheckNote check={thing.check} />
          <Waits thing={thing} flow={flow} />
          {isStillThere(thing) && (
            <Link to={thing.kind === 'post' ? `/posts/${thing.id}` : `/letters/${thing.id}`} className="plainly">
              <b>
                {thing.stopping.is === 'stopped'
                  ? copy.thing.private
                  : copy.post.shared.with({ names: namesOf(thing) })}
              </b>
              {thing.kind === 'letter' && thing.landsOn && (
                <span className="small soft">
                  {copy.post.shared.lands({ day: onDay(thing.landsOn) })} {copy.post.shared.takeBack}
                </span>
              )}
              <span className="word">{copy.post.shared.see}</span>
            </Link>
          )}
        </section>
      ))}
      <Link to={back} className="press" data-step="post.back">
        {copy.post.shared.done}
      </Link>
    </Page>
  )
}

/** Only then is it a good moment. */
const isShared = (things: SharedThing[]) =>
  things.every(({ waits, stopping }) => waits.length === 0 && stopping.is !== 'stopped') && things.some(isOut)

const isOut = ({ check }: SharedThing) => check === null || check.status === 'fine'

/** Never that it is shared before others can see it, or once it was stopped. */
function titleOf(
  things: SharedThing[],
  { words: copy, langs }: ReturnType<typeof useLanguage>[0],
): { title: string; lang: string | undefined } {
  const titles = [copy.post.shared.title, langs.post.shared.title] as const
  const isLetter = things.some(({ kind }) => kind === 'letter')
  if (things.every(({ stopping }) => stopping.is === 'stopped')) {
    return isLetter
      ? { title: copy.mine.gone.title, lang: langs.mine.gone.title }
      : { title: titles[0].held, lang: titles[1].held }
  }
  if (things.some(({ waits }) => waits.length > 0)) return { title: copy.calm.title, lang: langs.calm.title }
  const which = things.some(isOut) ? (isLetter ? 'letter' : 'post') : 'held'
  return { title: titles[0][which], lang: titles[1][which] }
}

/** A post that was stopped is still their own, and a letter is not. */
const isStillThere = ({ kind, stopping }: SharedThing) => kind === 'post' || stopping.is !== 'stopped'

function Waits({ thing: { id, waits, stopping }, flow }: { thing: SharedThing; flow: Props['flow'] }) {
  const stop = () => void flow.stopSharing(id)
  if (stopping.is === 'stopped') return <StoppedNote how={stopping.how} />
  const [first] = waits
  return (
    <>
      {first && <Opens at={first.opensAt} isStopping={stopping.is === 'working'} stop={stop} />}
      <StopTroubleNote why={stopping.is === 'refused' ? stopping.why : null} again={stop} />
    </>
  )
}
