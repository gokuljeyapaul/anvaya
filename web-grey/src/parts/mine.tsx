import type { Post } from '@anvaya/shared'
import { useState } from 'react'
import type { ThingPage, useThing } from '../../../web/src/flows'
import { useLanguage, useWords } from '../copy'
import { SignInForm } from './sign-in-form'
import { WhenHappened } from './when-happened'

type Flow = ReturnType<typeof useThing>[1]
interface Props {
  page: ThingPage
  flow: Flow
}

/** What its writer can do with a post: change it, share it elsewhere, delete it. */
export function MyPost({ post, page, flow }: Props & { post: Post }) {
  const copy = useWords()
  const [isChanging, setIsChanging] = useState(false)
  if (isChanging) {
    const close = () => {
      setIsChanging(false)
    }
    return <Change post={post} page={page} flow={flow} close={close} />
  }
  return (
    <>
      <Circles shared={post.circles ?? []} page={page} flow={flow} />
      <Trouble page={page} flow={flow} />
      <button
        className="big quiet"
        onClick={() => {
          setIsChanging(true)
        }}
        data-step="thing.change"
      >
        {copy.mine.change}
      </button>
      <TakeAway how="delete" page={page} flow={flow} />
    </>
  )
}

function Change({ post, page, flow, close }: Props & { post: Post; close: () => void }) {
  const copy = useWords()
  const [words, setWords] = useState(post.text ?? '')
  const [happened, setHappened] = useState(post.happened)
  const isWorking = page.doing.is === 'working'
  const isEmpty = words.trim() === '' && post.media.length === 0
  return (
    <>
      <label className="col tight">
        <span className="small soft">{copy.post.words}</span>
        <textarea
          className="field"
          value={words}
          onChange={({ target }) => {
            setWords(target.value)
          }}
          data-step="thing.new-words"
        />
      </label>
      <WhenHappened was={post.happened} change={setHappened} />
      <Trouble page={page} flow={flow} />
      <button
        className="big"
        disabled={isWorking || isEmpty}
        onClick={() => {
          void flow.change({ text: words.trim() || null, happened }).then((worked) => {
            if (worked) close()
          })
        }}
        data-step="thing.save"
      >
        {isWorking ? copy.mine.saving : copy.mine.save}
      </button>
      <button className="plain" onClick={close}>
        {copy.mine.cancel}
      </button>
    </>
  )
}

function Circles({ shared, page: { circles, doing }, flow }: Props & { shared: NonNullable<Post['circles']> }) {
  const copy = useWords()
  const left = shared.filter((id) => circles.every((circle) => circle.id !== id))
  const isWorking = doing.is === 'working'
  return (
    <div role="group" aria-label={copy.mine.circles} className="col">
      <h2>{copy.mine.circles}</h2>
      <div className="chips">
        {circles.map(({ id, name }) => (
          <button
            key={id}
            className="chip"
            aria-pressed={shared.includes(id)}
            disabled={isWorking}
            onClick={() => void flow.share(id, !shared.includes(id))}
            data-step="thing.circle"
          >
            {name}
          </button>
        ))}
      </div>
      <p className="small soft">{copy.mine.circlesNote}</p>
      {left.length > 0 && (
        <button
          className="big quiet"
          disabled={isWorking}
          onClick={() => void left.reduce((before, id) => before.then(() => flow.share(id, false)), Promise.resolve())}
        >
          {copy.mine.left}
        </button>
      )}
    </div>
  )
}

/** It asks once more, because there is no way back. */
export function TakeAway({ how, page, flow }: Props & { how: 'delete' | 'takeBack' | 'remove' }) {
  const copy = useWords()
  const [isAsking, setIsAsking] = useState(false)
  if (!isAsking) {
    return (
      <button
        className="plain"
        onClick={() => {
          setIsAsking(true)
        }}
        data-step="thing.take-away"
      >
        {copy.mine[how]}
      </button>
    )
  }
  return (
    <div className="card" role="group" aria-label={copy.mine[how]}>
      <p>{copy.mine.sure[how]}</p>
      <button
        className="big"
        disabled={page.doing.is === 'working'}
        onClick={() => void flow.takeAway()}
        data-step="thing.yes-take-away"
      >
        {copy.mine.yes[how]}
      </button>
      <button
        className="plain"
        onClick={() => {
          setIsAsking(false)
        }}
      >
        {copy.mine.no}
      </button>
    </div>
  )
}

export function Trouble({ page: { doing }, flow }: Props) {
  const [{ words: copy, langs }] = useLanguage()
  if (doing.is !== 'refused') return null
  return (
    <>
      <p role="alert" lang={langs.mine.trouble[doing.why]}>
        {copy.mine.trouble[doing.why]}
      </p>
      {doing.why === 'signed_out' && <SignInForm done={() => void flow.open()} />}
    </>
  )
}
