import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './app'
import './look/theme.css'
import './look/kit.css'
import './look/places.css'
import './look/children.css'
import './look/show.css'
import './look/voice.css'
import './look/lent.css'
import './look/languages.css'

const root = document.getElementById('root')
if (!root) throw new Error('index.html has no #root element')

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
