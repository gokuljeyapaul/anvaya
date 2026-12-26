import type { CircleId } from '@anvaya/shared'
import { useState } from 'react'
import { useChildren } from '../../../web/src/flows'
import type { AboutChild, ChildrenPage } from '../../../web/src/flows'
import { useLanguage, useWords } from '../copy'
import { ChildFields, ChildTroubleNote } from '../parts/child-fields'
import { Choice } from '../parts/fields'
import { NotNow, Page } from '../parts/page'
import { goTo, Link } from '../router'

type Flow = ReturnType<typeof useChildren>[1]

/** The children somebody looks after. */
export function ChildrenScreen() {
  const [{ words: copy, langs }] = useLanguage()
  const [state, flow] = useChildren()
  const [isAdding, setIsAdding] = useState(false)
  if (state.show !== 'ready') return <NotNow show={state.show} again={() => void flow.open()} />
  const { children, homes } = state.data
  const close = () => {
    setIsAdding(false)
  }
  if (isAdding) return <Add page={state.data} flow={flow} close={close} />
  return (
    <Page
      title={copy.children.title}
      heading={<span lang={langs.children.title}>{copy.children.title}</span>}
      back="/me"
      bar
    >
      <p className="soft" lang={langs.children.text}>
        {copy.children.text}
      </p>
      {children.length === 0 && (
        <p className="soft" lang={langs.children.none}>
          {copy.children.none}
        </p>
      )}
      <ul className="lines">
        {children.map(({ id, name, ageBand }) => (
          <li key={id}>
            <Link to={`/children/${id}`} className="row" data-step="children.child">
              <b className="grow">{name}</b>
              <span className="small soft">{copy.children.ages[ageBand]}</span>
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
          className="big quiet"
          onClick={() => {
            setIsAdding(true)
          }}
          lang={langs.children.add}
          data-step="children.new"
        >
          {copy.children.add}
        </button>
      )}
    </Page>
  )
}

function Add({ page, flow, close }: { page: ChildrenPage; flow: Flow; close: () => void }) {
  const [{ words: copy, langs }] = useLanguage()
  const { homes, doing, trouble } = page
  const [about, setAbout] = useState<AboutChild>({ name: '', ageBand: '0-3' })
  const [circleId, setCircleId] = useState<CircleId | undefined>(homes[0]?.id)
  const [isGuardian, setIsGuardian] = useState(false)
  const send = () => {
    if (circleId === undefined) return
    void flow.make({ ...about, circleId, isGuardian }).then((id) => {
      if (id !== null) goTo(`/children/${id}`, { instead: true })
    })
  }
  return (
    <Page title={copy.children.add} heading={<span lang={langs.children.add}>{copy.children.add}</span>}>
      <ChildFields about={about} change={setAbout} send={send}>
        <Where homes={homes} circleId={circleId} choose={setCircleId} />
        <label className="tick">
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
          className="big"
          type="submit"
          disabled={doing === 'working'}
          lang={langs.children.make}
          data-step="child.make"
        >
          {doing === 'working' ? copy.children.making : copy.children.make}
        </button>
        <button type="button" className="plain" onClick={close}>
          {copy.children.not}
        </button>
      </ChildFields>
    </Page>
  )
}

interface WhereProps extends Pick<ChildrenPage, 'homes'> {
  circleId: CircleId | undefined
  choose: (id: CircleId) => void
}
function Where({ homes, circleId, choose }: WhereProps) {
  const copy = useWords()
  if (circleId === undefined || homes.length < 2) return null
  const options = homes.map(({ id: value, name }) => ({ value, name }))
  return <Choice label={copy.children.circle} value={circleId} options={options} change={choose} />
}
