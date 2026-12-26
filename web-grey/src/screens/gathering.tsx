import type { ThreadCard, ThreadId } from '@anvaya/shared'
import { useEffect, useRef } from 'react'
import { nameIn, useGathering } from '../../../web/src/flows'
import type { GatheringPage, Part } from '../../../web/src/flows'
import { en } from '../copy/en'
import { NotNow, Page } from '../parts/page'
import { SignInForm } from '../parts/sign-in-form'
import { Story } from '../parts/story'
import { Link } from '../router'

type Flow = ReturnType<typeof useGathering>[1]
interface Props {
  page: GatheringPage
  flow: Flow
}

/** A question with its story, and what the family added to it. */
export function GatheringScreen({ threadId, isNew = false }: { threadId: ThreadId; isNew?: boolean }) {
  const [state, flow] = useGathering(threadId)
  if (state.show !== 'ready') return <NotNow show={state.show} again={() => void flow.open()} />
  const { me, members, parts, circleId } = state.data
  const [main, ...added] = parts
  if (!main) return <NotNow show="not_found" again={() => void flow.open()} />
  const to = nameIn(members, main.thread.teller) ?? en.somebody
  const from = main.thread.askedBy.personId === me.id ? null : (nameIn(members, main.thread.askedBy) ?? en.somebody)
  return (
    <Page title={main.question ? en.listen.asks(from, to) : en.gathering.storyBy(to)} back={`/circles/${circleId}`}>
      <WaitsForMe page={state.data} />
      {isNew && main.thread.id === threadId && <Done text={en.side.done.itsOwn} />}
      <One part={main} page={state.data} flow={flow} isMain />
      {added.map((part) => (
        <div
          key={part.thread.id}
          className="col side"
          data-step={part.thread.sideOf === undefined ? undefined : 'gathering.side'}
        >
          {isNew && part.thread.id === threadId && <Done text={en.side.done.here} />}
          {main.story && isRepeated(part, parts) && part.isWaiting ? (
            <AlsoWaiting part={part} page={state.data} />
          ) : (
            <One part={part} page={state.data} flow={flow} isMain={false} isRepeated={isRepeated(part, parts)} />
          )}
        </div>
      ))}
      <Trouble page={state.data} flow={flow} />
      <Next main={main} page={state.data} />
      <Links page={state.data} />
    </Page>
  )
}

/** What they added, in sight and said aloud by a screen reader. */
function Done({ text }: { text: string }) {
  const here = useRef<HTMLParagraphElement>(null)
  useEffect(() => {
    here.current?.scrollIntoView({ block: 'center' })
  }, [])
  return (
    <p ref={here} role="status" data-step="side.done">
      <b>{text}</b>
    </p>
  )
}

/** Somebody else was asked the same. Only seen for a typed question: nothing says it of a spoken one. */
function isRepeated({ thread, question }: Part, parts: Part[]): boolean {
  const same = parts.find((one) => one.question?.text && one.question.text === question?.text)
  return same !== undefined && same.thread.id !== thread.id
}

/** The story is told, so this one isn't urgent any more. */
function AlsoWaiting({ part: { thread }, page }: { part: Part; page: GatheringPage }) {
  if (page.waitsForMe?.threadId === thread.id) return null
  return (
    <p className="small soft" data-step="gathering.waiting-for">
      {en.gathering.alsoWaitingFor(nameIn(page.members, thread.teller) ?? en.somebody)}
    </p>
  )
}

function WaitsForMe({ page: { waitsForMe, parts, members } }: Pick<Props, 'page'>) {
  if (!waitsForMe) return null
  const asked = parts.find(({ thread }) => thread.id === waitsForMe.threadId)?.thread.askedBy
  return (
    <section className="card strong" data-step="gathering.waits">
      <h2>{en.gathering.waitsForYou((asked && nameIn(members, asked)) ?? en.somebody)}</h2>
      <p>{en.gathering.waitsText}</p>
      <Link to={`/threads/${waitsForMe.threadId}/tell`} className="big on-strong" data-step="listen.tell">
        {en.tell.open}
      </Link>
    </section>
  )
}

function One({ part, page, flow, isMain, isRepeated }: Props & { part: Part; isMain: boolean; isRepeated?: boolean }) {
  const { thread, isWaiting, mayHandOver, mayTell } = part
  const isMine = page.waitsForMe?.threadId === thread.id
  return (
    <>
      <Story part={part} page={page} flow={flow} isMain={isMain} isRepeated={isRepeated} />
      {mayTell && !isMine && (
        <Link to={`/threads/${thread.id}/tell`} className="big quiet" data-step="listen.tell">
          {en.gathering.tellToo}
        </Link>
      )}
      {isWaiting && !isMine && (
        <div className="card outlined" data-step="gathering.waiting-for">
          <h2>{en.gathering.waitingFor(nameIn(page.members, thread.teller) ?? en.somebody)}</h2>
          <p className="soft">{en.gathering.waitingText}</p>
          {mayHandOver && (
            <Link to={`/ask?insteadOf=${thread.id}`} className="big quiet" data-step="gathering.somebody-else">
              {en.gathering.somebodyElse}
            </Link>
          )}
        </div>
      )}
    </>
  )
}

function Trouble({ page: { doing }, flow }: Props) {
  if (doing.is !== 'refused') return null
  return (
    <>
      <p role="alert">{en.gathering.trouble[doing.why]}</p>
      {doing.why === 'signed_out' && <SignInForm done={() => void flow.open()} />}
    </>
  )
}

const askLink = (page: GatheringPage, more: Record<string, string>) =>
  `/ask?${new URLSearchParams({ circle: page.circleId, ...more }).toString()}`

/** What can come next. Only one of them is loud. */
function Next({ main, page }: { main: Part; page: GatheringPage }) {
  const { mayAddSide, mayAskFurther } = page
  if (!main.story && !mayAddSide) return null
  return (
    <div className="col end">
      {mayAddSide && (
        <div className="col tight">
          <Link to={`/threads/${main.thread.id}/side`} className="big" data-step="gathering.add-side">
            {en.gathering.addSide}
          </Link>
          <span className="small soft middle">{en.gathering.addSideText}</span>
        </div>
      )}
      {mayAskFurther && <AskFurther main={main} page={page} />}
      <Link to={askLink(page, { startedFrom: main.thread.id })} className="plain" data-step="gathering.new-story">
        {en.gathering.newStory}
      </Link>
    </div>
  )
}

function AskFurther({ main: { thread, story }, page }: { main: Part; page: GatheringPage }) {
  const idea = story?.understanding?.nextQuestion ?? null
  const further = { person: thread.teller.personId, gathering: page.gatheringId, ...(idea !== null && { words: idea }) }
  return (
    <>
      {idea !== null && (
        <div className="card outlined">
          <span className="small soft">
            {en.listen.next} · {en.listen.nextByAi}
          </span>
          <p className="quote">{idea}</p>
        </div>
      )}
      <Link to={askLink(page, further)} className="big quiet" data-step="listen.ask-next">
        {en.gathering.askFurther}
      </Link>
    </>
  )
}

function Links({ page: { startedFrom, ledTo, members } }: Pick<Props, 'page'>) {
  return (
    <>
      {startedFrom && <Others title={en.gathering.startedFrom} cards={[startedFrom]} members={members} />}
      {ledTo.length > 0 && <Others title={en.gathering.ledTo} cards={ledTo} members={members} />}
    </>
  )
}

type OthersProps = { title: string; cards: ThreadCard[] } & Pick<GatheringPage, 'members'>
const Others = ({ title, cards, members }: OthersProps) => (
  <section className="col">
    <h2>{title}</h2>
    {cards.map((card) => (
      <Link key={card.id} to={`/threads/${card.id}`} className="card outlined" data-step="gathering.link">
        {card.title ??
          card.readAloud?.text ??
          card.question ??
          en.gathering.storyBy(nameIn(members, card.teller) ?? en.somebody)}
      </Link>
    ))}
  </section>
)
