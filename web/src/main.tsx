import { createRoot } from 'react-dom/client'
import { en } from './copy/en'

createRoot(document.getElementById('root')!).render(
  <main>
    <h1>{en.name}</h1>
    <p>{en.promise}</p>
  </main>,
)
