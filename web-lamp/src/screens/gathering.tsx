import type { ThreadCard, ThreadId } from '@anvaya/shared'
import { useEffect, useRef } from 'react'
import { isKnown, nameIn, useGathering } from '../../../web/src/flows'
import type { GatheringPage, Part } from '../../../web/src/flows'
import { useLanguage, useWords } from '../copy'
import type { Said } from '../copy'
import { StoppedNote, StopTroubleNote } from '../parts/calm'
import { NotNow, Page } from '../parts/page'
import { WrongName } from '../parts/something-wrong'
import { Asked, isAskedAbove, Story } from '../parts/story'
import { figureFrom } from '../puppets/who'
import { Link } from '../../../web-grey/src/router'
import { StoppedScreen } from './sent'

type Flow = ReturnType<typeof useGathering>[1]
interface Props {
  page: GatheringPage
  flow: Flow
}

/** A question with its story, and what the family added to it. */
export function GatheringScreen({ threadId, isNew = false }: { threadId: ThreadId; isNew?: boolean }) {
  const [state, flow] = useGathering(threadId)
  if (state.show !== 'ready') return <NotNow show={state.show} again={() => void flow.open()} />
  const { parts, doing } = state.data
  const [main, ...added] = parts
  if (!main) return <NotNow show="not_found" again={() => void flow.open()} />
  // It was the one of this page, so nothing else is left here.
  const isAll = parts.some(({ thread, question }) => thread.id === threadId && question?.opensAt !== undefined)
  if (doing.is === 'stopped' && isAll) return <StoppedScreen how={doing.how} />
  return <Gathering main={main} added={added} page={state.data} flow={flow} newOne={isNew ? threadId : null} />
}

type AllProps = Props & { main: Part; added: Part[]; newOne: ThreadId | null }
function Gathering({ main, added, page, flow, newOne }: AllProps) {
  const copy = useWords()
  const { me, members, parts, circleId } = page
  const to = nameIn(members, main.thread.teller) ?? copy.somebody
  const from = main.thread.askedBy.personId === me.id ? null : (nameIn(members, main.thread.askedBy) ?? copy.somebody)
  return (
    <Page
      title={titleOf(main, from, to, copy)}
      back={`/circles/${circleId}`}
      who={figureFrom(members, main.thread.teller)}
      asked={main.question && isAskedAbove(main) && <Asked question={main.question} page={page} flow={flow} />}
    >
      <div className="stack roomy">
        <WaitsForMe page={page} />
        {main.thread.id === newOne && <Done text={copy.side.done.itsOwn} />}
        <Title thread={main.thread} />
        <One part={main} page={page} flow={flow} isMain />
      </div>
      <div className="stack roomy aside">
        {added.map((part) => (
          <div
            key={part.thread.id}
            className="stack side-of"
            data-step={part.thread.sideOf === undefined ? undefined : 'gathering.side'}
          >
            {part.thread.id === newOne && <Done text={copy.side.done.here} />}
            {main.story && isRepeated(part, parts) && part.isWaiting && !part.question?.opensAt ? (
              <AlsoWaiting part={part} page={page} />
            ) : (
              <One part={part} page={page} flow={flow} isMain={false} isRepeated={isRepeated(part, parts)} />
            )}
          </div>
        ))}
        <WhatCameOfIt page={page} flow={flow} />
        <Next main={main} page={page} />
        <Links page={page} />
      </div>
    </Page>
  )
}

/** Only when somebody gave it one. */
function Title({ thread: { id, title } }: Pick<Part, 'thread'>) {
  if (title === undefined) return null
  return (
    <section className="stack tight">
      <h2 data-step="listen.title">{title}</h2>
      <WrongName kind="thread" id={id} />
    </section>
  )
}

function WhatCameOfIt({ page: { doing }, flow }: Props) {
  if (doing.is === 'stopped') return <StoppedNote how={doing.how} />
  return <StopTroubleNote why={doing.is === 'refused' ? doing.why : null} again={() => void flow.open()} />
}

function titleOf({ question }: Part, from: string | null, to: string, copy: Said): string {
  if (!question) return copy.gathering.storyBy({ name: to })
  return from === null ? copy.listen.youAsked({ to }) : copy.listen.asks({ from, to })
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
  const copy = useWords()
  if (page.waitsForMe?.threadId === thread.id) return null
  return (
    <p className="soft" data-step="gathering.waiting-for">
      {copy.gathering.alsoWaitingFor({ name: nameIn(page.members, thread.teller) ?? copy.somebody })}
    </p>
  )
}

function WaitsForMe({ page: { waitsForMe, parts, members } }: Pick<Props, 'page'>) {
  const copy = useWords()
  if (!waitsForMe) return null
  const asked = parts.find(({ thread }) => thread.id === waitsForMe.threadId)?.thread.askedBy
  return (
    <section className="plainly" data-step="gathering.waits">
      <h2>{copy.gathering.waitsForYou({ name: (asked && nameIn(members, asked)) ?? copy.somebody })}</h2>
      <p>{copy.gathering.waitsText}</p>
      <Link to={`/threads/${waitsForMe.threadId}/tell`} className="press" data-step="listen.tell">
        {copy.tell.open}
      </Link>
    </section>
  )
}

/** Their child, or somebody else's, isn't in this circle any more. */
function KeptBack() {
  const [{ words: copy, langs }] = useLanguage()
  return (
    <p className="plainly" role="status" lang={langs.ask.trouble.kept_back} data-step="gathering.kept-back">
      {copy.ask.trouble.kept_back}
    </p>
  )
}

function One({ part, page, flow, isMain, isRepeated }: Props & { part: Part; isMain: boolean; isRepeated?: boolean }) {
  const copy = useWords()
  const { thread, question, story, mayTell } = part
  const isMine = page.waitsForMe?.threadId === thread.id
  return (
    <>
      <Story part={part} page={page} flow={flow} isMain={isMain} isRepeated={isRepeated} />
      {mayTell && !isMine && (
        <Link to={`/threads/${thread.id}/tell`} className="press other" data-step="listen.tell">
          {copy.gathering.tellToo}
        </Link>
      )}
      {question?.isKeptBack && !story && <KeptBack />}
      {!isMine && <Waiting part={part} page={page} />}
    </>
  )
}

/** Nobody is waited for while nobody knows of the question. */
function Waiting({ part: { thread, question, isWaiting, mayHandOver }, page }: { part: Part; page: GatheringPage }) {
  const copy = useWords()
  if (!isWaiting || (question && !isKnown(question))) return null
  return (
    <div className="plainly" data-step="gathering.waiting-for">
      <h2>{copy.gathering.waitingFor({ name: nameIn(page.members, thread.teller) ?? copy.somebody })}</h2>
      <p className="soft">{copy.gathering.waitingText}</p>
      {mayHandOver && (
        <Link to={`/ask?insteadOf=${thread.id}`} className="press other" data-step="gathering.somebody-else">
          {copy.gathering.somebodyElse}
        </Link>
      )}
    </div>
  )
}

const askLink = (page: GatheringPage, more: Record<string, string>) =>
  `/ask?${new URLSearchParams({ circle: page.circleId, ...more }).toString()}`

/** What can come next. Only one of them is loud. */
function Next({ main, page }: { main: Part; page: GatheringPage }) {
  const copy = useWords()
  const { mayAddSide, mayAskFurther } = page
  if (!main.story && !mayAddSide) return null
  return (
    <div className="stack wide">
      {mayAddSide && (
        <div className="stack tight">
          <Link to={`/threads/${main.thread.id}/side`} className="press" data-step="gathering.add-side">
            {copy.gathering.addSide}
          </Link>
          <span>{copy.gathering.addSideText}</span>
        </div>
      )}
      {mayAskFurther && <AskFurther main={main} page={page} />}
      <Link to={askLink(page, { startedFrom: main.thread.id })} className="word" data-step="gathering.new-story">
        {copy.gathering.newStory}
      </Link>
    </div>
  )
}

function AskFurther({ main: { thread, story }, page }: { main: Part; page: GatheringPage }) {
  const copy = useWords()
  const idea = story?.understanding?.nextQuestion ?? null
  const further = { person: thread.teller.personId, gathering: page.gatheringId, ...(idea !== null && { words: idea }) }
  return (
    <>
      {idea !== null && (
        <div className="plainly">
          <span className="soft">
            {copy.listen.next} · {copy.listen.nextByAi}
          </span>
          <p className="large">{idea}</p>
        </div>
      )}
      <Link to={askLink(page, further)} className="press other" data-step="listen.ask-next">
        {copy.gathering.askFurther}
      </Link>
    </>
  )
}

function Links({ page: { startedFrom, ledTo, members } }: Pick<Props, 'page'>) {
  const copy = useWords()
  return (
    <>
      {startedFrom && <Others title={copy.gathering.startedFrom} cards={[startedFrom]} members={members} />}
      {ledTo.length > 0 && <Others title={copy.gathering.ledTo} cards={ledTo} members={members} />}
    </>
  )
}

type OthersProps = { title: string; cards: ThreadCard[] } & Pick<GatheringPage, 'members'>
function Others({ title, cards, members }: OthersProps) {
  const copy = useWords()
  return (
    <section className="stack">
      <h2>{title}</h2>
      {cards.map((card) => (
        <Link key={card.id} to={`/threads/${card.id}`} className="word large" data-step="gathering.link">
          {card.title ??
            card.readAloud?.text ??
            card.question ??
            copy.gathering.storyBy({ name: nameIn(members, card.teller) ?? copy.somebody })}
        </Link>
      ))}
    </section>
  )
}
