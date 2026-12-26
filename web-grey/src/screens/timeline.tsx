import type { Entry, Happened } from '@anvaya/shared'
import { useRef, useState } from 'react'
import { useKept, useTimeline, whoHas } from '../../../web/src/flows'
import type { TimelineItem, TimelinePage } from '../../../web/src/flows'
import { useLanguage, useWords } from '../copy'
import { happenedOn } from '../dates'
import { Icon } from '../parts/icons'
import { Older } from '../parts/older'
import { NotNow, Page } from '../parts/page'
import { TimelineCard } from '../parts/timeline'
import { WhenHappened } from '../parts/when-happened'
import { Link } from '../router'

type Flow = ReturnType<typeof useTimeline>[1]
type Search = TimelinePage['search']

/** Everything that reached somebody, and what they keep for themselves. */
export function TimelineScreen() {
  const copy = useWords()
  const [state, flow] = useTimeline()
  if (state.show !== 'ready') return <NotNow show={state.show} again={() => void flow.open()} />
  const { more } = state.data
  return (
    <Page title={copy.time.title} back="/me" bar>
      <p className="soft">{copy.time.text}</p>
      <Link to="/me/memory" className="big" data-step="memory.open">
        {copy.memory.open}
      </Link>
      <Find find={(search) => void flow.find(search)} />
      <Shown page={state.data} flow={flow} />
      <Older more={more} show={() => void flow.more()} />
    </Page>
  )
}

const WAYS = ['happened', 'arrived'] as const

function Find({ find }: { find: (search: Search) => void }) {
  const copy = useWords()
  const [by, setBy] = useKept<Search['by']>('timeline.by', 'happened')
  const [on, setOn] = useKept<Happened | null>('timeline.on', null)
  const [isOpen, setIsOpen] = useKept('timeline.find', false)
  const around = useRef<HTMLDetailsElement>(null)
  const [isMissing, setIsMissing] = useState(false)
  return (
    <details
      className="help card outlined"
      ref={around}
      open={isOpen}
      onToggle={({ currentTarget }) => {
        setIsOpen(currentTarget.open)
      }}
    >
      <summary data-step="timeline.find">{copy.time.find}</summary>
      <form
        className="col"
        onSubmit={(event) => {
          event.preventDefault()
          setIsMissing(on === null)
          if (on === null) return
          find({ by, on })
          // At the element, since what it is by now arrives here only a moment later.
          if (around.current) around.current.open = false
        }}
      >
        <div role="group" aria-label={copy.time.by} className="chips">
          {WAYS.map((way) => (
            <button
              key={way}
              type="button"
              className="chip"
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
        <button className="big" type="submit" data-step="timeline.go">
          {copy.time.go}
        </button>
      </form>
    </details>
  )
}

function Shown({ page, flow }: { page: TimelinePage; flow: Flow }) {
  const copy = useWords()
  const { timeline, looking, search, me, members } = page
  return (
    <section className="col">
      <Found page={page} flow={flow} />
      {looking === 'nothing' && timeline.length === 0 && (
        <p className="soft">{search.on ? copy.time.nothing[search.by] : copy.time.none}</p>
      )}
      <ol className="col roomy">
        {timeline.map((item) => (
          <Mine key={item.entry.id} item={item} by={search.by} seen={{ me: me.id, circle: { members } }} />
        ))}
      </ol>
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
        <button className="big quiet" onClick={() => void flow.open()}>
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
      <button className="plain" onClick={() => void flow.find({ by: 'arrived', on: null })} data-step="timeline.all">
        {copy.time.all}
      </button>
    </>
  )
}

interface MineProps {
  item: TimelineItem
  by: Search['by']
  seen: Pick<Parameters<typeof TimelineCard>[0], 'me' | 'circle'>
}

function Mine({ item, by, seen }: MineProps) {
  const [{ tag }] = useLanguage()
  const { entry } = item
  const when = by === 'happened' && entry.happened ? { when: happenedOn(entry.happened, tag, 'short') } : {}
  return (
    <TimelineCard {...seen} {...when} item={item} isPrivate={whoHas(entry) !== 'shared'} who={<Who entry={entry} />} />
  )
}

/** In words, and never only by how the card looks. */
function Who({ entry }: { entry: Entry }) {
  const [{ words: copy, langs }] = useLanguage()
  const who = whoHas(entry)
  const names = entry.circles.map(({ name }) => name)
  const { only_me, not_yet, shared, left } = copy.time.who
  const said = { only_me, not_yet, shared: names.length > 0 ? shared({ names }) : left }[who]
  return (
    <span className="who" lang={langs.time.who[who]} data-step="timeline.who">
      <Icon name={who === 'shared' ? 'circles' : 'lock'} />
      <span className="grow">{said}</span>
    </span>
  )
}
