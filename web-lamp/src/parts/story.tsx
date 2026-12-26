import type { Turn } from '@anvaya/shared'
import { lineAt, nameIn } from '../../../web/src/flows'
import type { GatheringPage, Part, useGathering, Words } from '../../../web/src/flows'
import { useLanguage, useWords } from '../copy'
import { Puppet } from '../puppets/puppet'
import { figureFrom } from '../puppets/who'
import { Opens } from './calm'
import { CheckNote } from './check-note'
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

/** One question or story. The first has everything open. Whoever adds to it stands on the other side. */
export function Story(props: Props) {
  const copy = useWords()
  const { part, page, flow, isMain, isRepeated = false } = props
  return (
    <>
      {!isRepeated && !isAskedAbove(part, isMain) && <Question part={part} page={page} flow={flow} />}
      {part.story && <Told {...props} story={part.story} />}
      {part.replies.length > 0 && (
        <section className="stack">
          <h2>{copy.listen.replies}</h2>
          {part.replies.map((reply) => (
            <Reply key={reply.id} reply={reply} page={page} flow={flow} />
          ))}
        </section>
      )}
      {!isMain && part.mayLeave && (
        <button
          className="word"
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

/** More than this, and the answer would be below what one sees first. */
const SHORT = 120

/** The question of an answered story stands in the night, so that the first thing by day is the voice that answers. */
export const isAskedAbove = ({ question, story }: Part, isMain = true) =>
  isMain && story?.hasAudio === true && question !== null && isCalmAndShort(question)

const isCalmAndShort = ({ check, opensAt, text, readAloud }: Turn) =>
  !check && opensAt === undefined && (text ?? readAloud?.text ?? '').length <= SHORT

/** What was asked, and how it sounded. */
export function Asked({ question, page: { me, sound }, flow }: Pick<Props, 'page' | 'flow'> & { question: Turn }) {
  const copy = useWords()
  const { id, hasAudio, text, readAloud, forChild } = question
  return (
    <>
      <div className="stack tight wide">
        <div className="row">
          <p className="grow large">{text ?? readAloud?.text ?? copy.listen.spoken}</p>
          {hasAudio && (
            <PlayButton
              sound={sound}
              what={id}
              label={copy.listen.hearQuestion}
              play={() => void flow.play(id)}
              stop={flow.quiet}
              look="others"
            />
          )}
        </div>
        {forChild && <p className="soft">{copy.forChild({ name: forChild.name })}</p>}
        <SoundTrouble sound={sound} what={id} />
      </div>
      <SomethingWrong what={{ kind: 'turn', id }} by={question.author} me={me} says="openQuestion" />
    </>
  )
}

function Question({ part: { question }, page, flow }: Omit<Props, 'isMain'>) {
  if (!question) return null
  const { id, forChild, check, opensAt } = question
  const what = { kind: 'turn', id } as const
  return (
    <>
      <Asked question={question} page={page} flow={flow} />
      <CheckNote check={check} forChild={forChild !== undefined} what={what} again={() => void flow.open()} />
      {opensAt !== undefined && (
        <Opens at={opensAt} isStopping={page.doing.is === 'working'} stop={() => void flow.stopQuestion(id)} />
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
  const what = { kind: 'turn', id: story.id } as const
  return (
    <>
      <section className="stack wide">
        <Teller {...props} name={name} />
        <SoundTrouble sound={page.sound} what={story.id} />
        {story.text === null ? (
          <Captions words={part.words} atMs={playsAt(page.sound, story)} isMain={isMain} />
        ) : (
          <p className="large">{story.text}</p>
        )}
      </section>
      <CheckNote
        check={story.check}
        about="story"
        forChild={part.question?.forChild !== undefined}
        what={what}
        again={() => void flow.open()}
      />
      {part.mayConfirm && <Confirm story={story} name={name} page={page} flow={flow} />}
      {isMain && isHeard(story) && <p lang={langs.listen.confirm.done}>{copy.listen.confirm.done}</p>}
      {story.hasAudio && isHeard(story) && <OntoAShelf storyId={story.id} />}
      <SomethingWrong what={what} by={story.author} me={page.me} says="openStory" />
    </>
  )
}

/** The first teller rises beside the title already. */
function Teller({ story, part: { thread }, page, flow, isMain, name }: ToldProps & { name: string }) {
  const copy = useWords()
  const side = thread.teller.personId === page.me.id ? copy.gathering.yourSide : copy.gathering.side({ name })
  return (
    <div className={isMain ? 'row hears' : 'row teller'}>
      {story.hasAudio && (
        <PlayButton
          sound={page.sound}
          what={story.id}
          label={copy.listen.play({ name })}
          play={() => void flow.play(story.id)}
          stop={flow.quiet}
          step="listen.play"
          look={isMain ? 'lamp' : 'others'}
        />
      )}
      <span className="grow">
        <span className="sign">{thread.sideOf === undefined ? name : side}</span>
        <br />
        {story.hasAudio && copy.listen.story}
      </span>
      {!isMain && <Puppet figure={figureFrom(page.members, thread.teller)} isTurned />}
    </div>
  )
}

const isHeard = ({ speakerConfirmed, check }: Turn) => speakerConfirmed && (!check || check.status === 'fine')

/** Folded for what was added, so that nobody has to read a whole family to reach the end. */
function Captions({ isMain, ...rest }: { words: Words; atMs: number | null; isMain: boolean }) {
  const copy = useWords()
  if (isMain) return <Lines {...rest} />
  return (
    <details className="fold">
      <summary>{copy.gathering.words}</summary>
      <Lines {...rest} />
    </details>
  )
}

function Lines({ words, atMs }: { words: Words; atMs: number | null }) {
  const copy = useWords()
  if (words.is !== 'ready') {
    return (
      <p role="status" data-step="listen.words">
        {copy.listen.words[words.is]}
      </p>
    )
  }
  const now = atMs === null ? -1 : lineAt(words.lines, atMs)
  return (
    <div className="stack" data-step="listen.words">
      <ol className="told">
        {words.lines.map((line, n) => (
          <li key={line.startMs} aria-current={n === now || undefined}>
            <p className="said" lang={words.language}>
              <span>{line.words.map(({ text }) => text).join(' ')}</span>
            </p>
            {line.translation && <p className="soft">{line.translation}</p>}
          </li>
        ))}
      </ol>
      <p className="small soft">{words.lines.length === 0 ? copy.listen.noWords : copy.listen.byAi}</p>
    </div>
  )
}

function Reply({ reply, page: { me, sound, members }, flow }: { reply: Turn } & Pick<Props, 'page' | 'flow'>) {
  const copy = useWords()
  const name = nameIn(members, reply.author) ?? copy.somebody
  const what = { kind: 'turn', id: reply.id } as const
  return (
    <div className="stack tight">
      <div className="row">
        <span className="grow">
          <span className="sign">{name}</span>
          {reply.text !== null && <p className="large">{reply.text}</p>}
        </span>
        {reply.hasAudio && (
          <PlayButton
            sound={sound}
            what={reply.id}
            label={copy.listen.reply({ name })}
            play={() => void flow.play(reply.id)}
            stop={flow.quiet}
            look="others"
          />
        )}
      </div>
      <SoundTrouble sound={sound} what={reply.id} />
      <SomethingWrong what={what} by={reply.author} me={me} />
      <CheckNote check={reply.check} what={what} again={() => void flow.open()} />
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
    <section className="plainly" lang={langs.listen.confirm.text}>
      <h2>{title({ name })}</h2>
      <p>{text}</p>
      <button
        className="press"
        disabled={isSaving}
        onClick={() => void flow.confirm(story.id)}
        data-step="listen.yes-its-them"
      >
        {isSaving ? saving : yes({ name })}
      </button>
    </section>
  )
}
