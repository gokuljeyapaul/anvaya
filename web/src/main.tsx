import { createRoot } from 'react-dom/client'
import { useLanguage } from './copy'

const root = document.getElementById('root')
if (!root) throw new Error('index.html has no #root element')

function App() {
  const [{ words, langs, isReady }] = useLanguage()
  if (!isReady) return null
  return (
    <main>
      <h1 lang={langs.name}>{words.name}</h1>
      <p lang={langs.promise}>{words.promise}</p>
    </main>
  )
}

createRoot(root).render(<App />)
