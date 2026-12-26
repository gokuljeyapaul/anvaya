import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './app'
import './look/tokens.css'
import './look/kit.css'
import './look/sky.css'
import './look/home.css'
import './look/people.css'
import './look/told.css'
import './look/parts.css'
import './look/theatre.css'
import './look/wide.css'

const root = document.getElementById('root')
if (!root) throw new Error('index.html has no #root element')

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
