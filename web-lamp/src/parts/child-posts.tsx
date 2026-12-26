import type { Child, Post } from '@anvaya/shared'
import type { useChildPosts } from '../../../web/src/flows'
import { useLanguage, useWords } from '../copy'
import { Link } from '../../../web-grey/src/router'
import { aboutPost } from './entry-words'

type PostsOf = ReturnType<typeof useChildPosts>

/** What they shared for this child, and sharing or asking something new. */
export function ForThisChild({ child: { id, name }, posts }: { child: Child; posts: PostsOf }) {
  const copy = useWords()
  return (
    <>
      <Link to={`/post?child=${id}`} className="press other" data-step="child.share">
        {copy.children.share({ name })}
      </Link>
      <Link to={`/ask?child=${id}`} className="press other" data-step="child.ask">
        {copy.children.ask({ name })}
      </Link>
      <Posts posts={posts} />
    </>
  )
}

function Posts({ posts: [state, flow] }: { posts: PostsOf }) {
  const copy = useWords()
  if (state.show !== 'ready') return null
  const { posts, more } = state.data
  if (posts.length === 0) return null
  return (
    <section className="stack">
      <h2>{copy.children.shared}</h2>
      {posts.map((post) => (
        <Link key={post.id} to={`/posts/${post.id}`} className="item" data-step="child.post">
          {post.text !== null && <span className="large short">{post.text}</span>}
          <Note post={post} />
        </Link>
      ))}
      {more === 'failed' && <p role="alert">{copy.circle.olderFailed}</p>}
      {more !== 'none' && (
        <button className="press other" disabled={more === 'loading'} onClick={() => void flow.more()}>
          {more === 'loading' ? copy.circle.loadingOlder : copy.circle.older}
        </button>
      )}
    </section>
  )
}

function Note({ post }: { post: Post }) {
  const [{ words: copy, tag }] = useLanguage()
  const note = [post.circles?.length === 0 && copy.thing.private, aboutPost(post, copy, tag)]
    .filter(Boolean)
    .join(' · ')
  return note === '' ? null : <span className="small soft">{note}</span>
}
