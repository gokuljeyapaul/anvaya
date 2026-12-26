import type { CircleId } from '@anvaya/shared'
import { createRoot } from 'react-dom/client'
import { useCircle, useHome } from '../../../web/src/flows'

/** As any design would have it: nothing here knows of a live line. */
function Page() {
  const [circle] = useCircle(location.hash.slice(1) as CircleId)
  const [home] = useHome()
  const posts = circle.show === 'ready' ? circle.data.timeline.map(({ entry }) => entry.post?.text) : []
  return (
    <>
      <p id="circle">{circle.show === 'ready' ? posts.join(', ') : circle.show}</p>
      <p id="home">{home.show}</p>
    </>
  )
}

const main = document.querySelector('main')
if (main) createRoot(main).render(<Page />)
