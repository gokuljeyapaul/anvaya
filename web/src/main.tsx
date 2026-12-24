import { createRoot } from 'react-dom/client'
import { en } from './copy/en'

const root = document.getElementById('root')
if (!root) throw new Error('index.html has no #root element')

createRoot(root).render(
  <main>
    <h1>{en.name}</h1>
    <p>{en.promise}</p>
  </main>,
)
