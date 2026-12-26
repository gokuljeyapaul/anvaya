import type { ChildId } from '@anvaya/shared'
import { useState } from 'react'
import { useChild, useChildCircles, useChildPosts, useShelf } from '../../../web/src/flows'
import type { ChildCirclesState, ChildPage } from '../../../web/src/flows'
import { useLanguage, useWords } from '../copy'
import { ChildFields, ChildTroubleNote } from '../parts/child-fields'
import { ForThisChild } from '../parts/child-posts'
import { ChildsPlaces } from '../parts/childs-places'
import { GiveThePhone } from '../parts/hand-over'
import { NeedHelp } from '../parts/help'
import { OtherParent } from '../parts/other-parent'
import { NotNow, Page } from '../parts/page'
import { ShelfOf } from '../parts/shelf'
import { Link } from '../../../web-grey/src/router'

type Flow = ReturnType<typeof useChild>[1]
interface Props {
  page: ChildPage
  flow: Flow
}

/** Then nobody can remove the profile alone, only step back. */
const isShared = (places: ChildCirclesState) => places.show === 'ready' && places.data.other?.hasAgreed === true

/** One child, for the adult who looks after them. */
export function ChildScreen({ childId }: { childId: ChildId }) {
  const [state, flow] = useChild(childId)
  const shelf = useShelf(childId)
  const posts = useChildPosts(childId)
  const [places, placesFlow] = useChildCircles(childId)
  if (places.show === 'stepped_back') return <SteppedBack name={places.name} />
  if (state.show === 'removed') return <Removed name={state.name} />
  if (state.show !== 'ready') return <NotNow show={state.show} again={() => void flow.open()} />
  // All at once, or a button moves away from under a finger.
  if ([shelf[0], posts[0], places].some(({ show }) => show === 'loading'))
    return <NotNow show="loading" again={() => undefined} />
  const { child } = state.data
  return (
    <Page title={child.name} back="/children" who="child">
      <div className="stack roomy">
        <GiveThePhone child={child} />
        <ShelfOf child={child} shelf={shelf} />
        <ForThisChild child={child} posts={posts} />
      </div>
      <div className="stack roomy aside">
        {places.show === 'ready' && (
          <>
            <ChildsPlaces page={places.data} flow={placesFlow} />
            <OtherParent page={places.data} flow={placesFlow} />
          </>
        )}
        <Profile page={state.data} flow={flow} />
        {!isShared(places) && <Remove page={state.data} flow={flow} />}
        <NeedHelp />
      </div>
    </Page>
  )
}

function Profile({ page, flow }: Props) {
  const copy = useWords()
  const { child, doing } = page
  const [isChanging, setIsChanging] = useState(false)
  if (isChanging) {
    const close = () => {
      setIsChanging(false)
    }
    return <Change page={page} flow={flow} close={close} />
  }
  return (
    <>
      <p className="soft">{copy.children.ages[child.ageBand]}</p>
      <p role="status">{doing === 'saved' && <span data-step="child.saved">{copy.children.saved}</span>}</p>
      <button
        className="press other"
        onClick={() => {
          setIsChanging(true)
        }}
        data-step="child.change"
      >
        {copy.children.change}
      </button>
    </>
  )
}

function Change({ page: { child, doing, trouble }, flow, close }: Props & { close: () => void }) {
  const copy = useWords()
  const [about, setAbout] = useState({ name: child.name, ageBand: child.ageBand })
  const send = () => {
    void flow.change(about).then((worked) => {
      if (worked) close()
    })
  }
  return (
    <ChildFields about={about} change={setAbout} send={send}>
      <ChildTroubleNote why={trouble} />
      <button className="press" type="submit" disabled={doing === 'working'} data-step="child.save">
        {doing === 'working' ? copy.children.making : copy.children.save}
      </button>
      <button type="button" className="word" onClick={close}>
        {copy.children.not}
      </button>
    </ChildFields>
  )
}

function Remove({ page: { child, doing, trouble }, flow }: Props) {
  const [{ words: copy, langs }] = useLanguage()
  const [isAsking, setIsAsking] = useState(false)
  if (!isAsking) {
    return (
      <button
        className="word"
        onClick={() => {
          setIsAsking(true)
        }}
        lang={langs.children.remove}
        data-step="child.remove"
      >
        {copy.children.remove}
      </button>
    )
  }
  const { title, goes, stays, yes, no } = copy.children.sure
  return (
    <section className="plainly" lang={langs.children.sure.goes}>
      <h2>{title({ name: child.name })}</h2>
      <p>{goes}</p>
      <p>{stays}</p>
      <ChildTroubleNote why={trouble} />
      <button
        className="press"
        disabled={doing === 'working'}
        onClick={() => void flow.remove()}
        data-step="child.yes-remove"
      >
        {yes}
      </button>
      <button
        className="word"
        onClick={() => {
          setIsAsking(false)
        }}
      >
        {no}
      </button>
    </section>
  )
}

function Removed({ name }: { name: string }) {
  const [{ words: copy, langs }] = useLanguage()
  const { title, text } = copy.children.removed
  return (
    <Page title={title({ name })} quiet>
      <p className="soft" lang={langs.children.removed.text} data-step="child.removed">
        {text}
      </p>
      <Link to="/children" className="press">
        {copy.post.shared.done}
      </Link>
    </Page>
  )
}

function SteppedBack({ name }: { name: string }) {
  const [{ words: copy, langs }] = useLanguage()
  const { title, text } = copy.parents.stopped
  return (
    <Page title={title({ name })} quiet>
      <p className="soft" lang={langs.parents.stopped.text} data-step="parent.stopped">
        {text}
      </p>
      <Link to="/children" className="press">
        {copy.post.shared.done}
      </Link>
    </Page>
  )
}
