import type { Turn } from '@anvaya/shared'
import { lineAt, nameIn } from '../../../web/src/flows'
import type { GatheringPage, Part, useGathering, Words } from '../../../web/src/flows'
import { en } from '../copy/en'
import { CheckNote } from './check-note'
import { Face } from './face'
import { PlayButton, SoundTrouble } from './sound'

type Flow = ReturnType<typeof useGathering>[1]
interface Props {
  part: Part
  page: GatheringPage
  flow: Flow
  /** The one that everything here began with. */
  isMain: boolean
  /** The question stands above already. */
  isRepeated?: boolean
}

/** One question or story. The first has everything open, and what was added to it is smaller. */
export function Story(props: Props) {
  const { part, page, flow, isMain, isRepeated = false } = props
  return (
    <>
      {!isRepeated && <Question part={part} page={page} flow={flow} />}
      {part.story && <Told {...props} story={part.story} />}
      {part.replies.length > 0 && (
        <section className="col">
          <h2>{en.listen.replies}</h2>
          {part.replies.map((reply) => (
            <Reply key={reply.id} reply={reply} page={page} flow={flow} />
          ))}
        </section>
      )}
      {!isMain && part.mayLeave && (
        <button
          className="plain"
          disabled={page.doing.is === 'working'}
          onClick={() => void flow.leave(part.thread.id)}
          data-step="gathering.leave"
        >
          {page.doing.is === 'working' ? en.gathering.leaving : en.gathering.leave}
        </button>
      )}
    </>
  )
}

function Question({ part: { question }, page: { sound }, flow }: Omit<Props, 'isMain'>) {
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

const playsAt = (sound: GatheringPage['sound'], { id }: Turn) =>
  sound.is === 'playing' && sound.what === id ? sound.atMs : null

type ToldProps = Props & { story: Turn }

function Told(props: ToldProps) {
  const { story, part, page, flow, isMain } = props
  const name = nameIn(page.members, part.thread.teller) ?? en.somebody
  return (
    <>
      <section className="card">
        <Teller {...props} name={name} />
        <SoundTrouble sound={page.sound} what={story.id} />
        {story.text === null ? (
          <Captions words={part.words} atMs={playsAt(page.sound, story)} isMain={isMain} />
        ) : (
          <p className="quote">{story.text}</p>
        )}
      </section>
      <CheckNote check={story.check} words={en.tell.check} forChild={part.question?.forChild !== undefined} />
      {part.mayConfirm && <Confirm story={story} name={name} page={page} flow={flow} />}
      {isMain && isHeard(story) && <p className="small soft">{en.listen.confirm.done}</p>}
    </>
  )
}

function Teller({ story, part: { thread }, page: { sound, me }, flow, isMain, name }: ToldProps & { name: string }) {
  const side = thread.teller.personId === me.id ? en.gathering.yourSide : en.gathering.side(name)
  return (
    <div className="row teller">
      <Face name={name} size={isMain ? undefined : 'small-face'} />
      <span className="grow">
        <b>{thread.sideOf === undefined ? name : side}</b>
        <br />
        {isMain && story.hasAudio && <span className="small soft">{en.listen.story}</span>}
      </span>
      {story.hasAudio && (
        <PlayButton
          sound={sound}
          what={story.id}
          label={en.listen.play(name)}
          play={() => void flow.play(story.id)}
          stop={flow.quiet}
          step="listen.play"
        />
      )}
    </div>
  )
}

const isHeard = ({ speakerConfirmed, check }: Turn) => speakerConfirmed && (!check || check.status === 'fine')

/** Folded for what was added, so that nobody has to read a whole family to reach the end. */
function Captions({ isMain, ...rest }: { words: Words; atMs: number | null; isMain: boolean }) {
  if (isMain) return <Lines {...rest} />
  return (
    <details className="help">
      <summary>{en.gathering.words}</summary>
      <div className="col">
        <Lines {...rest} />
      </div>
    </details>
  )
}

function Lines({ words, atMs }: { words: Words; atMs: number | null }) {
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

interface ConfirmProps extends Pick<Props, 'page' | 'flow'> {
  story: Turn
  name: string
}
function Confirm({ story, name, page: { doing }, flow }: ConfirmProps) {
  const { title, text, yes, saving } = en.listen.confirm
  const isSaving = doing.is === 'working'
  return (
    <section className="card outlined">
      <h2>{title(name)}</h2>
      <p className="soft">{text}</p>
      <button
        className="big"
        disabled={isSaving}
        onClick={() => void flow.confirm(story.id)}
        data-step="listen.yes-its-them"
      >
        {isSaving ? saving : yes(name)}
      </button>
    </section>
  )
}

function Reply({ reply, page: { sound, members }, flow }: { reply: Turn } & Pick<Props, 'page' | 'flow'>) {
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
