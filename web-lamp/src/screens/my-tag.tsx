import type { CircleId } from '@anvaya/shared'
import { useKept, useMyTag } from '../../../web/src/flows'
import type { MyTagPage } from '../../../web/src/flows'
import { useLanguage, useWords } from '../copy'
import { CheckNote } from '../parts/check-note'
import { NeedHelp } from '../parts/help'
import { NotNow, Page } from '../parts/page'
import { NO_TAG, TagFields, tagFrom, tagOf, unknownIn } from '../parts/tag'
import { figureOf } from '../puppets/who'
import { Link } from '../../../web-grey/src/router'

interface Props {
  page: MyTagPage
  flow: ReturnType<typeof useMyTag>[1]
}

/** Who somebody is in one circle. */
export function MyTagScreen({ circleId }: { circleId: CircleId }) {
  const [{ words: copy, langs }] = useLanguage()
  const [state, flow] = useMyTag(circleId)
  if (state.show !== 'ready') return <NotNow show={state.show} again={() => void flow.open()} />
  const { circle, suggested, doing, trouble } = state.data
  const me = circle.members.find(({ id }) => id === state.data.me)
  return (
    <Page
      title={copy.tag.title}
      back={`/circles/${circleId}`}
      whoIfRoom={me && figureOf(me)}
      scene={<p>{copy.tag.text({ circle: circle.name })}</p>}
    >
      {suggested ? <Suggested page={state.data} flow={flow} /> : <Mine page={state.data} flow={flow} />}
      <p role="alert" lang={trouble ? langs.tag.trouble[trouble] : undefined}>
        {trouble && copy.tag.trouble[trouble]}
      </p>
      <p role="status">{doing === 'saved' && <span data-step="tag.saved">{copy.tag.saved}</span>}</p>
      <Link to={`/circles/${circleId}`} className="word" data-step="tag.go">
        {copy.tag.go}
      </Link>
      <NeedHelp />
    </Page>
  )
}

/** Nobody else sees it before they have said yes. */
function Suggested({ page: { suggested, doing }, flow }: Props) {
  const copy = useWords()
  if (!suggested) return null
  const isWorking = doing === 'working'
  return (
    <div className="plainly">
      <p>{copy.tag.suggested({ tag: tagOf(suggested, copy) })}</p>
      <button className="press" disabled={isWorking} onClick={() => void flow.agree()} data-step="tag.agree">
        {copy.tag.agree}
      </button>
      <button className="press other" disabled={isWorking} onClick={() => void flow.remove()} data-step="tag.remove">
        {copy.tag.disagree}
      </button>
    </div>
  )
}

function Mine({ page, flow }: Props) {
  const copy = useWords()
  const { tag, doing } = page
  return (
    <>
      {tag && <p className="plainly">{copy.tag.is({ tag: tagOf(tag, copy) })}</p>}
      {tag && 'words' in tag && <CheckNote check={tag.check} />}
      <Say key={tag?.id} page={page} flow={flow} />
      {tag && (
        <button
          className="word"
          disabled={doing === 'working'}
          onClick={() => void flow.remove()}
          data-step="tag.remove"
        >
          {copy.tag.remove}
        </button>
      )}
    </>
  )
}

function Say({ page: { tag, others, children, doing }, flow }: Props) {
  const [{ words: copy, langs }] = useLanguage()
  const [typed, setTyped] = useKept(`tag.${tag?.id ?? 'new'}`, NO_TAG)
  const next = tagFrom(typed)
  const unknown = unknownIn(typed, children)
  const isWorking = doing === 'working'
  return (
    <form
      className="stack roomy"
      onSubmit={(event) => {
        event.preventDefault()
        if (!next) return
        void flow.say(next).then((worked) => {
          if (worked) setTyped(NO_TAG)
        })
      }}
    >
      <TagFields tag={typed} change={setTyped} label={copy.tag.what} others={others} named={children} />
      {unknown ? (
        <div className="plainly" lang={langs.tag.reads}>
          <p>{copy.tag.reads({ name: unknown.name })}</p>
          <button
            type="button"
            className="press other"
            disabled={isWorking}
            onClick={() => void flow.allowChild(unknown.id)}
            data-step="tag.allow-child"
          >
            {copy.tag.allow({ name: unknown.name })}
          </button>
        </div>
      ) : (
        <button className="press" type="submit" disabled={!next || isWorking} data-step="tag.save">
          {isWorking ? copy.tag.saving : copy.tag.save}
        </button>
      )}
    </form>
  )
}
