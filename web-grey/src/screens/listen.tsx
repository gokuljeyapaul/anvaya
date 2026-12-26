import type { ThreadId, Turn } from '@anvaya/shared'
import { lineAt, nameIn, useListen } from '../../../web/src/flows'
import type { ListenState, Words } from '../../../web/src/flows'
import { en } from '../copy/en'
import { CheckNote } from '../parts/check-note'
import { Face } from '../parts/face'
import { NotNow, Page } from '../parts/page'
import { PlayButton, SoundTrouble } from '../parts/sound'
import { Link } from '../router'

type Flow = ReturnType<typeof useListen>[1]
type Seen = Extract<ListenState, { show: 'story' | 'no_story_yet' }>
type Story = Extract<ListenState, { show: 'story' }>

export function ListenScreen({ threadId }: { threadId: ThreadId }) {
  const [state, flow] = useListen(threadId)
  if (state.show !== 'story' && state.show !== 'no_story_yet') {
    return <NotNow show={state.show} again={() => void flow.open()} />
  }
  const { me, members, thread } = state
  const from = thread.askedBy.personId === me ? null : (nameIn(members, thread.askedBy) ?? en.somebody)
  const to = nameIn(members, thread.teller) ?? en.somebody
  return (
    <Page title={en.listen.asks(from, to)} back="/">
      <TheQuestion state={state} flow={flow} />
      {state.show === 'story' ? (
        <TheStory state={state} flow={flow} teller={to} />
      ) : (
        <NoStoryYet isMine={thread.teller.personId === me} name={to} threadId={threadId} />
      )}
    </Page>
  )
}

function NoStoryYet({ isMine, name, threadId }: { isMine: boolean; name: string; threadId: ThreadId }) {
  return (
    <>
      <div className="card outlined">
        <h2>{isMine ? en.tell.yourTurn : en.listen.noStory(name)}</h2>
        <p className="soft">{isMine ? en.tell.yourTurnText : en.listen.noStoryText}</p>
      </div>
      {isMine && (
        <Link to={`/threads/${threadId}/tell`} className="big" data-step="listen.tell">
          {en.tell.open}
        </Link>
      )}
    </>
  )
}

function TheQuestion({ state: { question, sound }, flow }: { state: Seen; flow: Flow }) {
  if (!question) return null
  const { id, hasAudio, text, readAloud, forChild, check } = question
  return (
    <>
      <div className="card">
        <div className="row">
          {hasAudio && (
            <PlayButton
              sound={sound}
              what={id}
              label={en.listen.hearQuestion}
              play={() => void flow.play(id)}
              stop={flow.quiet}
            />
          )}
          <p className={`grow ${(text ?? readAloud) ? 'quote' : ''}`}>{text ?? readAloud?.text ?? en.listen.spoken}</p>
        </div>
        {forChild && <p className="small soft">{en.forChild(forChild.name)}</p>}
        <SoundTrouble sound={sound} what={id} />
      </div>
      <CheckNote check={check} words={en.check} forChild={forChild !== undefined} />
    </>
  )
}

function TheStory({ state, flow, teller }: { state: Story; flow: Flow; teller: string }) {
  const { story, sound, replies, words, nextQuestion, thread } = state
  const atMs = sound.is === 'playing' && sound.what === story.id ? sound.atMs : null
  const next = new URLSearchParams({ person: thread.teller.personId, circle: thread.circleId })
  if (nextQuestion) next.set('words', nextQuestion)
  return (
    <>
      <section className="card">
        <div className="row teller">
          <Face name={teller} />
          <span className="grow">
            <b>{teller}</b>
            <br />
            <span className="small soft">{en.listen.story}</span>
          </span>
          {story.hasAudio && (
            <PlayButton
              sound={sound}
              what={story.id}
              label={en.listen.play(teller)}
              play={() => void flow.play(story.id)}
              stop={flow.quiet}
              step="listen.play"
            />
          )}
        </div>
        <SoundTrouble sound={sound} what={story.id} />
        {story.text === null ? <Captions words={words} atMs={atMs} /> : <p className="quote">{story.text}</p>}
      </section>
      <WhoHearsIt state={state} flow={flow} teller={teller} />
      {replies.length > 0 && (
        <section className="col">
          <h2>{en.listen.replies}</h2>
          {replies.map((reply) => (
            <Reply key={reply.id} reply={reply} state={state} flow={flow} />
          ))}
        </section>
      )}
      <div className="col end">
        {nextQuestion && (
          <div className="card outlined">
            <span className="small soft">
              {en.listen.next} · {en.listen.nextByAi}
            </span>
            <p className="quote">{nextQuestion}</p>
          </div>
        )}
        <Link to={`/ask?${next.toString()}`} className="big" data-step="listen.ask-next">
          {en.listen.askNext}
        </Link>
      </div>
    </>
  )
}

function Captions({ words, atMs }: { words: Words; atMs: number | null }) {
  if (words.is !== 'ready') {
    return (
      <p role="status" className="soft" data-step="listen.words">
        {en.listen.words[words.is]}
      </p>
    )
  }
  const now = atMs === null ? -1 : lineAt(words.lines, atMs)
  return (
    <div className="col" data-step="listen.words">
      <ol className="col captions">
        {words.lines.map((line, n) => (
          <li key={line.startMs} aria-current={n === now || undefined}>
            <p className="said" lang={words.language}>
              {line.words.map(({ text }) => text).join(' ')}
            </p>
            {line.translation && <p className="soft">{line.translation}</p>}
          </li>
        ))}
      </ol>
      <p className="small soft">{words.lines.length === 0 ? en.listen.noWords : en.listen.byAi}</p>
    </div>
  )
}

function WhoHearsIt({ state, flow, teller }: { state: Story; flow: Flow; teller: string }) {
  const { story, question, mayConfirm } = state
  return (
    <>
      <CheckNote check={story.check} words={en.tell.check} forChild={question?.forChild !== undefined} />
      {mayConfirm && <Confirm state={state} flow={flow} teller={teller} />}
      {story.speakerConfirmed && isOpen(story) && <p className="small soft">{en.listen.confirm.done}</p>}
    </>
  )
}

const isOpen = ({ check }: Turn) => !check || check.status === 'fine'

function Confirm({ state: { confirming, trouble }, flow, teller }: { state: Story; flow: Flow; teller: string }) {
  const { title, text, yes, saving } = en.listen.confirm
  return (
    <section className="card outlined">
      <h2>{title(teller)}</h2>
      <p className="soft">{text}</p>
      <p role="alert">{trouble && en.trouble[trouble].text}</p>
      <button className="big" disabled={confirming} onClick={() => void flow.confirm()} data-step="listen.yes-its-them">
        {confirming ? saving : yes(teller)}
      </button>
    </section>
  )
}

function Reply({ reply, state: { sound, members }, flow }: { reply: Turn; state: Story; flow: Flow }) {
  const name = nameIn(members, reply.author) ?? en.somebody
  return (
    <div className="card">
      <div className="row">
        <Face name={name} size="small-face" />
        <span className="grow">
          <b>{name}</b>
          {reply.text !== null && <p>{reply.text}</p>}
        </span>
        {reply.hasAudio && (
          <PlayButton
            sound={sound}
            what={reply.id}
            label={en.listen.reply(name)}
            play={() => void flow.play(reply.id)}
            stop={flow.quiet}
          />
        )}
      </div>
      <SoundTrouble sound={sound} what={reply.id} />
    </div>
  )
}
