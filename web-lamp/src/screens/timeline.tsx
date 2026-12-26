import type { Entry, Happened } from '@anvaya/shared'
import { useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { useKept, useTimeline, whoHas } from '../../../web/src/flows'
import type { TimelinePage } from '../../../web/src/flows'
import { useLanguage, useWords } from '../copy'
import { happenedOn } from '../../../web-grey/src/dates'
import { NeedHelp } from '../parts/help'
import { Phase } from '../parts/lit'
import { Older } from '../parts/older'
import { ListNotNow, NotNow, Page } from '../parts/page'
import { Thread } from '../parts/thread'
import { WhenHappened } from '../parts/when-happened'
import { figureOf } from '../puppets/who'
import { Link } from '../../../web-grey/src/router'

type Flow = ReturnType<typeof useTimeline>[1]
type Search = TimelinePage['search']

/** Everything that reached somebody, and what they keep for themselves. */
export function TimelineScreen({ opened }: { opened: { from: string; it: ReactNode } | null }) {
  const copy = useWords()
  const [state, flow] = useTimeline()
  if (state.show !== 'ready') {
    const isNot = { show: state.show, again: () => void flow.open() }
    if (!opened) return <NotNow {...isNot} />
    // The same page as below, so what was opened beside the list goes on.
    return (
      <Page title={copy.time.title} opened={opened}>
        <ListNotNow {...isNot} />
      </Page>
    )
  }
  const { more } = state.data
  return (
    <Page
      title={copy.time.title}
      back="/me"
      whoIfRoom={figureOf({ id: state.data.me.id, callName: null })}
      scene={<p>{copy.time.text}</p>}
      opened={opened}
    >
      <Link to="/me/memory" className="press" data-step="memory.open">
        {copy.memory.open}
      </Link>
      <Find find={(search) => void flow.find(search)} />
      <Shown page={state.data} flow={flow} />
      <Older more={more} show={() => void flow.more()} />
      <NeedHelp />
    </Page>
  )
}

const WAYS = ['happened', 'arrived'] as const

function Find({ find }: { find: (search: Search) => void }) {
  const copy = useWords()
  const [by, setBy] = useKept<Search['by']>('timeline.by', 'happened')
  const [on, setOn] = useKept<Happened | null>('timeline.on', null)
  const [isOpen, setIsOpen] = useKept('timeline.find', false)
  const [isMissing, setIsMissing] = useState(false)
  const around = useRef<HTMLDetailsElement>(null)
  return (
    <details
      className="fold"
      ref={around}
      open={isOpen}
      onToggle={({ currentTarget }) => {
        setIsOpen(currentTarget.open)
      }}
    >
      <summary data-step="timeline.find">{copy.time.find}</summary>
      <form
        className="stack"
        onSubmit={(event) => {
          event.preventDefault()
          setIsMissing(on === null)
          if (on === null) return
          find({ by, on })
          // At the element, since what it is by now arrives here only a moment later.
          if (around.current) around.current.open = false
        }}
      >
        <div role="group" aria-label={copy.time.by} className="choices">
          {WAYS.map((way) => (
            <button
              key={way}
              type="button"
              className="choice"
              aria-pressed={by === way}
              onClick={() => {
                setBy(way)
              }}
              data-step={`timeline.by-${way}`}
            >
              {copy.time.byWay[way]}
            </button>
          ))}
        </div>
        <WhenHappened was={on} change={setOn} part="timeline" label={copy.time.findHint} />
        <p role="alert">{isMissing && on === null && copy.time.needYear}</p>
        <button className="press" type="submit" data-step="timeline.go">
          {copy.time.go}
        </button>
      </form>
    </details>
  )
}

function Shown({ page, flow }: { page: TimelinePage; flow: Flow }) {
  const [{ words: copy, tag }] = useLanguage()
  const whenOf = ({ happened }: Entry) =>
    search.by === 'happened' && happened ? { when: happenedOn(happened, tag, 'short') } : {}
  const { timeline, looking, search, me, members } = page
  return (
    <section className="stack">
      <Found page={page} flow={flow} />
      {looking === 'nothing' && timeline.length === 0 && (
        <p className="soft">{search.on ? copy.time.nothing[search.by] : copy.time.none}</p>
      )}
      <Thread
        all={timeline.map((item) => ({
          ...{ item, me: me.id, circle: { members }, who: <Who entry={item.entry} /> },
          ...whenOf(item.entry),
        }))}
      />
    </section>
  )
}

/** Which days these are, and the way back to everything. */
function Found({ page: { search, looking }, flow }: { page: TimelinePage; flow: Flow }) {
  const [{ words: copy, tag }] = useLanguage()
  if (looking === 'failed') {
    return (
      <>
        <p role="alert">{copy.time.failed}</p>
        <button className="press other" onClick={() => void flow.open()}>
          {copy.tryAgain}
        </button>
      </>
    )
  }
  if (looking === 'looking') return <p role="status">{copy.time.looking}</p>
  const { by, on } = search
  if (!on) return null
  return (
    <>
      <h2 role="status" data-step="timeline.found">
        {copy.time.found[by]({ when: happenedOn(on, tag) })}
      </h2>
      <button className="word" onClick={() => void flow.find({ by: 'arrived', on: null })} data-step="timeline.all">
        {copy.time.all}
      </button>
    </>
  )
}

/** In words, and never only by the ring. */
function Who({ entry }: { entry: Entry }) {
  const [{ words: copy, langs }] = useLanguage()
  const who = whoHas(entry)
  const names = entry.circles.map(({ name }) => name)
  const { only_me, not_yet, shared, left } = copy.time.who
  const said = { only_me, not_yet, shared: names.length > 0 ? shared({ names }) : left }[who]
  return (
    <span className="seen-by" lang={langs.time.who[who]} data-step="timeline.who">
      <Phase is={who === 'shared' ? 'full' : 'ring'} />
      <span className="grow">{said}</span>
    </span>
  )
}
