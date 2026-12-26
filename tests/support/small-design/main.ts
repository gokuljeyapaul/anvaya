import type { Turn } from '@anvaya/shared'
import { createClient } from '../../../web/src/api/client'
import type { Result } from '../../../web/src/api/client'
import { startRecording } from '../../../web/src/recording/microphone'
import type { Recording } from '../../../web/src/recording/microphone'
import { createPutFile } from '../../../web/src/recording/put-file'

// Every step that the player knows, on a page nobody has designed. The real designs stand on web/src/flows instead.

const linkToken = location.hash.slice(1)
const call = createClient({ baseUrl: '/api', linkToken })
const put = createPutFile()
const main = document.querySelector('main') ?? document.body
const sound = new Audio()

function must<T>(result: Result<T>): T {
  if (!result.ok) throw new Error(result.error)
  return result.data
}

type Tag = 'button' | 'h1' | 'input' | 'p' | 'small'
function add(tag: Tag, step: string, text: string, onTap?: () => unknown, look = ''): HTMLElement {
  const made = document.createElement(tag)
  if (step) made.dataset.step = step
  if (made instanceof HTMLInputElement) made.placeholder = text
  else made.textContent = text
  made.className = look
  if (onTap) made.addEventListener('click', () => void onTap())
  main.append(made)
  return made
}
const page = (title: string) => {
  main.replaceChildren()
  add('h1', '', title)
}

function plays(url: string): void {
  sound.src = url
  void sound.play()
}

/** One button that begins and ends, then one to listen and what comes after. */
function records(flow: 'ask' | 'answer', then: (recording: Recording) => void): void {
  const button = add(
    'button',
    `${flow}.record`,
    'Tap and talk',
    async () => {
      if (button.dataset.step === `${flow}.stop`) return
      sound.pause()
      const stop = await startRecording()
      button.textContent = 'Tap when you are done'
      button.dataset.step = `${flow}.stop`
      button.addEventListener(
        'click',
        () => {
          void stop().then((recording) => {
            button.remove()
            add(
              'button',
              `${flow}.play-back`,
              'Listen to it',
              () => {
                plays(URL.createObjectURL(recording.audio))
              },
              'calm',
            )
            then(recording)
          })
        },
        { once: true },
      )
    },
    'big',
  )
}

function signIn(): void {
  page('Welcome back')
  const email = add('input', 'sign-in.email', 'Email') as HTMLInputElement
  const password = add('input', 'sign-in.password', 'Password') as HTMLInputElement
  password.type = 'password'
  add('button', 'sign-in.go', 'Sign in', async () => {
    must(await call('signIn', { email: email.value, password: password.value }))
    await home()
  })
}

async function home(): Promise<void> {
  const circles = await call('seeCircles', {})
  if (!circles.ok) {
    signIn()
    return
  }
  page('Good evening, Arjun')
  // Two things that no backend of ours has.
  void fetch('/api/v1/moods/today')
  add('small', '', 'Three stories wait to be told').dataset.needsBackend = 'How many stories wait to be told'
  add('p', '', '')
  for (const { threadId, turnId } of must(await call('seeNews', {})).items) {
    add('button', 'home.new-answer', 'Appa has answered', () => listens(threadId, turnId))
  }
  add('button', 'home.ask', 'Ask somebody something', asks, 'calm')
}

async function asks(): Promise<void> {
  const [circle] = must(await call('seeCircles', {})).items
  const teller = circle?.members.find(({ joined }) => !joined)
  if (!circle || !teller) return
  page('Whom do you want to ask?')
  add('button', 'ask.who', 'Appa', () => {
    page('Ask Appa')
    records('ask', ({ audio, contentType }) => {
      add('button', 'ask.send', 'Send it', async () => {
        const { audioId, uploadUrl } = must(await call('startUpload', { contentType, bytes: audio.size }))
        await put(uploadUrl, audio, contentType)
        const question = { kind: 'audio', audioId } as const
        const sent = { circleId: circle.id, tellerId: teller.id, question, withoutJoining: true }
        const { linkUrl } = must(await call('ask', sent))
        page('Send this to Appa')
        add('p', 'ask.link', linkUrl, undefined, 'words')
      })
    })
  })
}

async function answers(): Promise<void> {
  const { askedBy, originalUrl } = must(await call('seeQuestion', {}))
  page(`${askedBy} asks you something`)
  add(
    'button',
    'answer.open',
    'Hear it',
    () => {
      page(`${askedBy} asks`)
      if (originalUrl) plays(originalUrl)
      add('p', 'answer.question', 'You hear the question now', undefined, 'words')
      records('answer', ({ audio, contentType }) => {
        add('p', '', 'May Anvaya write this down and translate it?')
        add(
          'button',
          'answer.ai-yes',
          'Yes, it may',
          () => {
            add('button', 'answer.send', 'Send my story', async () => {
              const { audioId, uploadUrl } = must(await call('startAnswerUpload', { contentType, bytes: audio.size }))
              await put(uploadUrl, audio, contentType)
              must(await call('answer', { audioId, aiAllowed: true }))
              page('Thank you. Your story is on its way')
              add('p', 'answer.thanks', 'You can close this page', undefined, 'words')
            })
          },
          'calm',
        )
      })
    },
    'big',
  )
}

async function listens(threadId: Turn['id'] | string, turnId: string): Promise<void> {
  const thread = must(await call('seeThread', { threadId: threadId }))
  const story = thread.turns.find(({ id }) => id === turnId)
  page('Appa’s story')
  add('button', 'listen.play', 'Listen', async () => {
    plays(must(await call('play', { turnId: turnId })).url)
    const words = story?.understanding?.transcript?.words.map(({ text }) => text).join(' ')
    add('p', 'listen.words', words ?? 'There are no words yet', undefined, 'words')
    add('small', '', 'Written down by AI')
    const yes = add('button', 'listen.yes-its-them', 'Yes, that’s Appa', async () => {
      must(await call('confirmSpeaker', { turnId: turnId }))
      yes.remove()
      add('button', 'listen.ask-next', 'Ask Appa something more', asks, 'calm')
    })
  })
}

if (location.pathname === '/answer') void answers()
else void home()
