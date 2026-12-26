import type { PostId } from '@anvaya/shared'
import { nameIn, useSounds, useThing } from '../../../web/src/flows'
import type { ThingPage } from '../../../web/src/flows'
import { happenedOn } from '../../../web-grey/src/dates'
import { useLanguage } from '../copy'
import { CheckNote } from '../parts/check-note'
import { Files } from '../parts/files'
import { Phase } from '../parts/lit'
import { NotBuilt } from '../parts/not-built'
import { NotNow, Page } from '../parts/page'
import { SomethingWrong } from '../parts/something-wrong'
import { WhoSees } from '../parts/who-sees'

type Flow = ReturnType<typeof useThing>[1]

/** A post by itself. Changing it and deleting it come with the letters and the memories. */
export function PostScreen({ postId }: { postId: PostId }) {
  const [state, flow] = useThing({ kind: 'post', id: postId })
  if (state.show !== 'ready') return <NotNow show={state.show} again={() => void flow.open()} />
  if (state.data.doing.is === 'taken_away' || state.data.thing.kind !== 'post') return <NotBuilt />
  return <Post page={state.data} post={state.data.thing.post} flow={flow} />
}

type PostOf = Extract<ThingPage['thing'], { kind: 'post' }>['post']
function Post({ page, post, flow }: { page: ThingPage; post: PostOf; flow: Flow }) {
  const [{ words: copy }] = useLanguage()
  const sounds = useSounds()
  const { me, members } = page
  const { author, circles, forChild, text, media, check } = post
  const what = { kind: 'post', id: post.id } as const
  const title = author.personId === me.id ? copy.thing.yours : (nameIn(members, author) ?? copy.somebody)
  return (
    <Page title={title} back={circles?.[0] ? `/circles/${circles[0]}` : '/'} quiet>
      <About post={post} />
      <CheckNote check={check} forChild={forChild !== undefined} what={what} again={() => void flow.open()} />
      {text !== null && (
        <p className="large" data-step="thing.words">
          {text}
        </p>
      )}
      <Files media={media} sounds={sounds} />
      {circles && <WhoSees thing={post} page={page} flow={flow} />}
      <SomethingWrong what={what} by={author} me={me} />
    </Page>
  )
}

function About({ post: { forChild, happened, changed, circles } }: { post: PostOf }) {
  const [{ words: copy, tag }] = useLanguage()
  const about = [
    forChild && copy.forChild({ name: forChild.name }),
    happened && happenedOn(happened, tag),
    changed && copy.thing.changed,
    circles?.length === 0 && copy.thing.private,
  ].filter(Boolean)
  if (about.length === 0) return null
  return (
    <div className="row">
      {circles?.length === 0 && <Phase is="ring" />}
      <p className="soft">{about.join(' · ')}</p>
    </div>
  )
}
