import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './app'
import { IfItBreaks } from './parts/if-it-breaks'
import './look/tokens.css'
import './look/kit.css'
import './look/sky.css'
import './look/home.css'
import './look/people.css'
import './look/told.css'
import './look/parts.css'
import './look/choosing.css'
import './look/letter.css'
import './look/theatre.css'
import './look/wide.css'
import './look/older.css'

const root = document.getElementById('root')
if (!root) throw new Error('index.html has no #root element')

/** So that no button moves away from under a finger when they come. A slow phone gets the page without them. */
const letters = Promise.all(['1em Anton', '600 1em Oswald', '1em Anek'].map((one) => document.fonts.load(one)))
const patience = new Promise((resolve) => setTimeout(resolve, 1500))

const show = () => {
  createRoot(root).render(
    <StrictMode>
      <IfItBreaks>
        <App />
      </IfItBreaks>
    </StrictMode>,
  )
}
Promise.race([letters, patience]).then(show, show)
