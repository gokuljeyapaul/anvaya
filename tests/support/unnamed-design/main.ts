import type { Result } from '../../../web/src/api/client'
import { createClient } from '../../../web/src/api/client'

// Pages as somebody draws them who has never heard of the player: no step names, and some that aren't done yet.

const call = createClient({ baseUrl: '/api', invitationToken: location.hash.slice(1) })
const main = document.querySelector('main') ?? document.body

function must<T>(result: Result<T>): T {
  if (!result.ok) throw new Error(result.error)
  return result.data
}
function add(tag: string, text: string, onTap?: () => unknown): void {
  const made = document.createElement(tag)
  made.textContent = text
  if (onTap) made.addEventListener('click', () => void onTap())
  main.append(made)
}
function field(label: string, type = 'text'): () => string {
  const [around, made] = [document.createElement('label'), document.createElement('input')]
  made.type = type
  around.append(label, made)
  main.append(around)
  return () => made.value
}
function goTo(address: string): void {
  history.pushState(null, '', address)
  void show()
}

function asksWho(
  title: string,
  go: string,
  then: (who: { name: string; email: string; password: string }) => Promise<void>,
) {
  add('h1', title)
  const [name, email, password] = [field('Your name'), field('Email', 'email'), field('Password', 'password')]
  add('button', go, async () => {
    await then({ name: name(), email: email(), password: password() })
    goTo('/')
  })
}

async function home(): Promise<void> {
  const me = await call('seeProfile', {})
  if (!me.ok) {
    add('h1', 'Hello, stranger')
    add('button', 'Sign up', () => {
      goTo('/sign-up')
    })
    return
  }
  add('h1', 'Your family')
  add('button', 'Start a circle', () => {
    goTo('/begin')
  })
  add('p', 'Here is what your family told each other lately. '.repeat(60))
}

const PAGES: Partial<Record<string, () => unknown>> = {
  '/': home,
  '/sign-up': () => {
    asksWho('Welcome', 'Create account', async (who) => void must(await call('signUp', { ...who, language: 'en-IN' })))
  },
  '/join': () => {
    asksWho(
      'Ravi, come in',
      'Join them',
      async (who) => void must(await call('join', { email: who.email, password: who.password })),
    )
  },
  '/begin': () => {
    add('h1', 'A new circle')
    const name = field('What your family is called')
    // Nobody has connected this one yet.
    add('button', 'Start it', () => name())
  },
  '/cocoon': () => {
    add('h1', 'Soon')
  },
  '/broken': () => {
    add('h1', 'Broken')
    throw new Error('This page isn’t finished')
  },
}

async function show(): Promise<void> {
  main.replaceChildren()
  const page = PAGES[location.pathname]
  if (page) await page()
  else add('p', `Nothing here at ${location.pathname}`)
}
await show()
