import type { CircleId } from '@anvaya/shared'
import { useState } from 'react'
import { newChildFrom, useChildren } from '../../../web/src/flows'
import type { AboutChild, ChildrenPage } from '../../../web/src/flows'
import { useLanguage } from '../copy'
import { ChildFields, ChildTroubleNote } from '../parts/child-fields'
import { NeedHelp } from '../parts/help'
import { NotNow, Page } from '../parts/page'
import { ParentRequests } from '../parts/parent-requests'
import { Puppet } from '../puppets/puppet'
import { goTo, Link } from '../../../web-grey/src/router'

type Flow = ReturnType<typeof useChildren>[1]

/** The children somebody looks after. `from`: the circle they come from. */
export function ChildrenScreen({ from }: { from: string | undefined }) {
  const [{ words: copy, langs }] = useLanguage()
  const [state, flow] = useChildren()
  const [isAdding, setIsAdding] = useState(false)
  if (state.show !== 'ready') return <NotNow show={state.show} again={() => void flow.open()} />
  const { children, homes } = state.data
  const close = () => {
    setIsAdding(false)
  }
  if (isAdding) return <Add page={state.data} flow={flow} close={close} from={from} />
  return (
    <Page
      title={copy.children.title}
      heading={<span lang={langs.children.title}>{copy.children.title}</span>}
      back="/me"
      who="child"
      scene={<p lang={langs.children.text}>{copy.children.text}</p>}
    >
      <ParentRequests />
      {children.length === 0 && (
        <p className="soft" lang={langs.children.none}>
          {copy.children.none}
        </p>
      )}
      <ul className="places">
        {children.map(({ id, name, ageBand }) => (
          <li key={id}>
            <Link to={`/children/${id}`} className="row" data-step="children.child">
              <span className="small-light">
                <Puppet figure="child" />
              </span>
              <span className="grow">
                <span className="sign">{name}</span>
                <br />
                <span className="small soft">{copy.children.ages[ageBand]}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
      {homes.length === 0 ? (
        <p className="small soft" lang={langs.children.noHome}>
          {copy.children.noHome}
        </p>
      ) : (
        <button
          className="press other"
          onClick={() => {
            setIsAdding(true)
          }}
          lang={langs.children.add}
          data-step="children.new"
        >
          {copy.children.add}
        </button>
      )}
      <NeedHelp />
    </Page>
  )
}

interface AddProps {
  page: ChildrenPage
  flow: Flow
  close: () => void
  from: string | undefined
}
function Add({ page, flow, close, from }: AddProps) {
  const [{ words: copy, langs }] = useLanguage()
  const { circles, doing, trouble } = page
  const [about, setAbout] = useState<AboutChild>({ name: '', ageBand: '0-3' })
  const [begun] = useState(() => newChildFrom(page, from))
  const [allowedIn, setAllowedIn] = useState<readonly CircleId[]>(begun?.allowedIn ?? [])
  const [isGuardian, setIsGuardian] = useState(false)
  const send = () => {
    if (!begun) return
    void flow.make({ ...about, circleId: begun.circleId, allowedIn, isGuardian }).then((id) => {
      if (id !== null) goTo(`/children/${id}`, { instead: true })
    })
  }
  return (
    <Page title={copy.children.add} quiet heading={<span lang={langs.children.add}>{copy.children.add}</span>}>
      <ChildFields about={about} change={setAbout} send={send}>
        <Where circles={circles} allowedIn={allowedIn} choose={setAllowedIn} />
        <label className="tick-box">
          <input
            type="checkbox"
            checked={isGuardian}
            onChange={({ target }) => {
              setIsGuardian(target.checked)
            }}
            data-step="child.guardian"
          />
          <span className="grow" lang={langs.children.guardian}>
            {copy.children.guardian}
          </span>
        </label>
        <ChildTroubleNote why={isGuardian && trouble === 'guardian' ? null : trouble} />
        <button
          className="press"
          type="submit"
          disabled={doing === 'working'}
          lang={langs.children.make}
          data-step="child.make"
        >
          {doing === 'working' ? copy.children.making : copy.children.make}
        </button>
        <button type="button" className="word" onClick={close}>
          {copy.children.not}
        </button>
      </ChildFields>
    </Page>
  )
}

interface WhereProps extends Pick<ChildrenPage, 'circles'> {
  allowedIn: readonly CircleId[]
  choose: (ids: readonly CircleId[]) => void
}
/** A yes to each of these circles, right away. */
function Where({ circles, allowedIn, choose }: WhereProps) {
  const [{ words: copy, langs }] = useLanguage()
  if (circles.length === 0) return null
  const hint = allowedIn.length === 0 ? 'circlesNone' : 'circlesHint'
  return (
    <div role="group" aria-label={copy.children.circles} className="stack">
      <b className="sign" lang={langs.children.circles}>
        {copy.children.circles}
      </b>
      <div className="choices">
        {circles.map(({ id, name }) => (
          <button
            key={id}
            type="button"
            className="choice"
            aria-pressed={allowedIn.includes(id)}
            onClick={() => {
              choose(allowedIn.includes(id) ? allowedIn.filter((one) => one !== id) : [...allowedIn, id])
            }}
            data-step="child.circle"
          >
            {name}
          </button>
        ))}
      </div>
      <p className="small soft" lang={langs.children[hint]}>
        {copy.children[hint]}
      </p>
    </div>
  )
}
