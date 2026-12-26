import { useEffect, useState } from 'react'
import { useAdmin } from '../../../web/src/flows'
import type { AdminState } from '../../../web/src/flows'
import { useLanguage } from '../copy'
import { arrived } from '../../../web-grey/src/dates'
import { AdminCasePage } from '../parts/admin-case'
import { AdminOrder } from '../parts/admin-order'
import { AdminRecords } from '../parts/admin-records'
import { AdminDid, AdminTroubleNote } from '../parts/admin-trouble'
import { Field } from '../parts/fields'
import { NothingHere } from '../parts/nothing-here'
import { NotNow, Page } from '../parts/page'
import { goTo } from '../../../web-grey/src/router'

type Flow = ReturnType<typeof useAdmin>[1]
type Showing<K extends AdminState['show']> = Extract<AdminState, { show: K }>

/** For the two admins. Everybody else finds here what they find at any address that isn't there. */
export function AdminScreen() {
  const [state, flow] = useAdmin()
  const hasLeft = state.show === 'left'
  useEffect(() => {
    if (hasLeft) goTo('/', { instead: true })
  }, [hasLeft])
  return state.show === 'left' ? null : <Shown state={state} flow={flow} />
}

function Shown({ state, flow }: { state: Exclude<AdminState, { show: 'left' }>; flow: Flow }) {
  switch (state.show) {
    case 'nothing_here':
      return <NothingHere />
    case 'loading':
    case 'offline':
    case 'failed':
      return <NotNow show={state.show} again={() => void flow.open()} />
    case 'door':
      return <Door state={state} enter={flow.enter} />
    case 'cases':
      return <Cases state={state} flow={flow} />
    case 'case':
      return <AdminCasePage key={state.one.id} state={state} flow={flow} />
    case 'order':
      return <AdminOrder state={state} flow={flow} />
    case 'records':
      return <AdminRecords state={state} flow={flow} />
  }
}

function Door({ state, enter }: { state: Showing<'door'>; enter: Flow['enter'] }) {
  const [{ words: copy, langs }] = useLanguage()
  const [password, setPassword] = useState('')
  const words = copy.admin.door
  return (
    <Page quiet title={words.title} heading={<span lang={langs.admin.door.title}>{words.title}</span>} back="/">
      <p className="soft" lang={langs.admin.door.text}>
        {state.isOver && words.over} {words.text}
      </p>
      <form
        className="stack roomy"
        onSubmit={(event) => {
          event.preventDefault()
          setPassword('')
          void enter(password)
        }}
        lang={langs.admin.door.password}
      >
        {state.provesBy === 'password' ? (
          <Field
            label={words.password}
            type="password"
            autoComplete="current-password"
            required
            value={password}
            change={setPassword}
            step="admin.password"
          />
        ) : (
          <p className="small soft">{words.byPhone}</p>
        )}
        <AdminTroubleNote why={state.trouble} />
        <button className="press" type="submit" disabled={state.isWorking} data-step="admin.enter">
          {words.enter}
        </button>
      </form>
    </Page>
  )
}

function Cases({ state: { cases, hasMore, isWorking, did, trouble }, flow }: { state: Showing<'cases'>; flow: Flow }) {
  const [{ words: copy, langs, tag }] = useLanguage()
  const words = copy.admin
  return (
    <Page quiet title={words.title} heading={<span lang={langs.admin.title}>{words.title}</span>}>
      <AdminDid what={did} />
      <AdminTroubleNote why={trouble} />
      {cases.length === 0 && (
        <p className="soft" lang={langs.admin.none}>
          {words.none}
        </p>
      )}
      {cases.map((one) => (
        <button
          key={one.id}
          className="plainly"
          disabled={isWorking}
          onClick={() => void flow.choose(one.id)}
          lang={langs.admin.why.child}
          data-step="admin.case"
        >
          <b>{words.why[one.why]}</b>
          <span>{one.kind === 'invitation' ? words.invitation : copy.safety.things[one.kind]}</span>
          <span className="small soft">{arrived(one.openedAt, copy.dates, tag)}</span>
        </button>
      ))}
      {hasMore && (
        <button className="press other" disabled={isWorking} onClick={() => void flow.more()} lang={langs.admin.older}>
          {words.older}
        </button>
      )}
      <button className="press other" onClick={flow.beginOrder} lang={langs.admin.order.open} data-step="admin.order">
        {words.order.open}
      </button>
      <button
        className="press other"
        onClick={() => void flow.seeRecords()}
        lang={langs.admin.records.title}
        data-step="admin.records"
      >
        {words.records.title}
      </button>
      <button className="word" onClick={() => void flow.leave()} lang={langs.admin.leave} data-step="admin.leave">
        {words.leave}
      </button>
    </Page>
  )
}
