import type { Turn } from '@anvaya/shared'
import { lineAt, nameIn } from '../../../web/src/flows'
import type { GatheringPage, Part, useGathering, Words } from '../../../web/src/flows'
import { useLanguage, useWords } from '../copy'
import { Opens } from './calm'
import { CheckNote } from './check-note'
import { Face } from './face'
import { OntoAShelf } from './shelf'
import { SomethingWrong } from './something-wrong'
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
  const copy = useWords()
  const { part, page, flow, isMain, isRepeated = false } = props
  return (
    <>
      {!isRepeated && <Question part={part} page={page} flow={flow} />}
      {part.story && <Told {...props} story={part.story} />}
      {part.replies.length > 0 && (
        <section className="col">
          <h2>{copy.listen.replies}</h2>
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
          {page.doing.is === 'working' ? copy.gathering.leaving : copy.gathering.leave}
        </button>
      )}
    </>
  )
}

/** One that was kept back never opens. */
const opening = ({ isKeptBack, opensAt }: Turn) => (isKeptBack ? undefined : opensAt)

function Question({ part: { question }, page: { me, sound, doing }, flow }: Omit<Props, 'isMain'>) {
  const copy = useWords()
  if (!question) return null
  const { id, hasAudio, text, readAloud, forChild, check } = question
  const opensAt = opening(question)
  const what = { kind: 'turn', id } as const
  return (
    <>
      <div className="card">
        <div className="row">
          {hasAudio && (
            <PlayButton
              sound={sound}
              what={id}
              label={copy.listen.hearQuestion}
              play={() => void flow.play(id)}
              stop={flow.quiet}
            />
          )}
          <p className={`grow ${(text ?? readAloud) ? 'quote' : ''}`}>
            {text ?? readAloud?.text ?? copy.listen.spoken}
          </p>
        </div>
        {forChild && <p className="small soft">{copy.forChild({ name: forChild.name })}</p>}
        <SoundTrouble sound={sound} what={id} />
      </div>
      <SomethingWrong what={what} by={question.author} me={me} says="openQuestion" />
      <CheckNote check={check} forChild={forChild !== undefined} what={what} again={() => void flow.open()} />
      {opensAt !== undefined && (
        <Opens at={opensAt} isStopping={doing.is === 'working'} stop={() => void flow.stopQuestion(id)} />
      )}
    </>
  )
}

const playsAt = (sound: GatheringPage['sound'], { id }: Turn) =>
  sound.is === 'playing' && sound.what === id ? sound.atMs : null

type ToldProps = Props & { story: Turn }

function Told(props: ToldProps) {
  const [{ words: copy, langs }] = useLanguage()
  const { story, part, page, flow, isMain } = props
  const name = nameIn(page.members, part.thread.teller) ?? copy.somebody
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
      <SomethingWrong what={{ kind: 'turn', id: story.id }} by={story.author} me={page.me} says="openStory" />
      <CheckNote
        check={story.check}
        about="story"
        forChild={part.question?.forChild !== undefined}
        what={{ kind: 'turn', id: story.id }}
        again={() => void flow.open()}
      />
      {part.mayConfirm && <Confirm story={story} name={name} page={page} flow={flow} />}
      {isMain && isHeard(story) && (
        <p className="small soft" lang={langs.listen.confirm.done}>
          {copy.listen.confirm.done}
        </p>
      )}
      {story.hasAudio && isHeard(story) && <OntoAShelf storyId={story.id} />}
    </>
  )
}

function Teller({ story, part: { thread }, page: { sound, me }, flow, isMain, name }: ToldProps & { name: string }) {
  const copy = useWords()
  const side = thread.teller.personId === me.id ? copy.gathering.yourSide : copy.gathering.side({ name })
  return (
    <div className="row teller">
      <Face name={name} size={isMain ? undefined : 'small-face'} />
      <span className="grow">
        <b>{thread.sideOf === undefined ? name : side}</b>
        <br />
        {isMain && story.hasAudio && <span className="small soft">{copy.listen.story}</span>}
      </span>
      {story.hasAudio && (
        <PlayButton
          sound={sound}
          what={story.id}
          label={copy.listen.play({ name })}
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
  const copy = useWords()
  if (isMain) return <Lines {...rest} />
  return (
    <details className="help">
      <summary>{copy.gathering.words}</summary>
      <div className="col">
        <Lines {...rest} />
      </div>
    </details>
  )
}

function Lines({ words, atMs }: { words: Words; atMs: number | null }) {
  const copy = useWords()
  if (words.is !== 'ready') {
    return (
      <p role="status" className="soft" data-step="listen.words">
        {copy.listen.words[words.is]}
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
      <p className="small soft">{words.lines.length === 0 ? copy.listen.noWords : copy.listen.byAi}</p>
    </div>
  )
}

interface ConfirmProps extends Pick<Props, 'page' | 'flow'> {
  story: Turn
  name: string
}
function Confirm({ story, name, page: { doing }, flow }: ConfirmProps) {
  const [{ words: copy, langs }] = useLanguage()
  const { title, text, yes, saving } = copy.listen.confirm
  const isSaving = doing.is === 'working'
  return (
    <section className="card outlined" lang={langs.listen.confirm.text}>
      <h2>{title({ name })}</h2>
      <p className="soft">{text}</p>
      <button
        className="big"
        disabled={isSaving}
        onClick={() => void flow.confirm(story.id)}
        data-step="listen.yes-its-them"
      >
        {isSaving ? saving : yes({ name })}
      </button>
    </section>
  )
}

function Reply({ reply, page: { me, sound, members }, flow }: { reply: Turn } & Pick<Props, 'page' | 'flow'>) {
  const copy = useWords()
  const name = nameIn(members, reply.author) ?? copy.somebody
  const what = { kind: 'turn', id: reply.id } as const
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
            label={copy.listen.reply({ name })}
            play={() => void flow.play(reply.id)}
            stop={flow.quiet}
          />
        )}
      </div>
      <SoundTrouble sound={sound} what={reply.id} />
      <SomethingWrong what={what} by={reply.author} me={me} />
      <CheckNote check={reply.check} what={what} again={() => void flow.open()} />
    </div>
  )
}
