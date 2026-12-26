import type { SafetyThing } from '@anvaya/shared'
import { useState } from 'react'
import { thingAt } from '../../../web/src/flows'
import type { AdminState, useAdmin } from '../../../web/src/flows'
import { useLanguage } from '../copy'
import { AdminTroubleNote } from './admin-trouble'
import { Field } from './fields'
import { Page } from './page'

interface OrderProps {
  state: Extract<AdminState, { show: 'order' }>
  flow: ReturnType<typeof useAdmin>[1]
}

/** Which thing an order names, and then once more before it closes for everybody. */
export function AdminOrder({ state, flow }: OrderProps) {
  const [{ words: copy, langs }] = useLanguage()
  const [address, setAddress] = useState('')
  const [isWrong, setIsWrong] = useState(false)
  const [named, setNamed] = useState<SafetyThing | null>(null)
  const { order: words, back } = copy.admin
  const find = () => {
    const thing = thingAt(address)
    setIsWrong(thing === null)
    setNamed(thing)
  }
  const change = () => {
    setNamed(null)
  }
  return (
    <Page quiet title={words.title} heading={<span lang={langs.admin.order.title}>{words.title}</span>}>
      <div className="stack roomy" lang={langs.admin.order.text}>
        <p className="soft">{words.text}</p>
        {named ? (
          <Sure what={named} state={state} take={() => void flow.takeOrder(named).then(change)} change={change} />
        ) : (
          <form
            className="stack roomy"
            onSubmit={(event) => {
              event.preventDefault()
              find()
            }}
          >
            <Field
              label={words.address}
              hint={words.hint}
              required
              autoComplete="off"
              autoCapitalize="none"
              value={address}
              change={setAddress}
              step="admin.address"
            />
            <OrderTrouble isWrong={isWrong} why={state.trouble} />
            <button className="press" type="submit" data-step="admin.order-go">
              {words.go}
            </button>
          </form>
        )}
        <button className="word" onClick={() => void flow.back()} data-step="admin.back">
          {back}
        </button>
      </div>
    </Page>
  )
}

function OrderTrouble({ isWrong, why }: { isWrong: boolean; why: OrderProps['state']['trouble'] }) {
  const [{ words: copy }] = useLanguage()
  const { wrong, none } = copy.admin.order
  if (!isWrong && why !== 'not_possible') return <AdminTroubleNote why={why} />
  return (
    <p role="alert" data-step="admin.trouble">
      {isWrong ? wrong : none}
    </p>
  )
}

interface SureProps {
  what: SafetyThing
  state: OrderProps['state']
  take: () => void
  change: () => void
}
function Sure({ what, state, take, change }: SureProps) {
  const [{ words: copy }] = useLanguage()
  const { ask, means, yes, no } = copy.admin.order
  return (
    <section className="plainly" data-step="admin.sure">
      <h2>{ask}</h2>
      <p>
        <b>{copy.safety.things[what.kind]}</b>
      </p>
      <p>{means}</p>
      <button className="press" disabled={state.isWorking} onClick={take} data-step="admin.order-yes">
        {yes}
      </button>
      <button className="word" onClick={change} data-step="admin.order-no">
        {no}
      </button>
    </section>
  )
}
