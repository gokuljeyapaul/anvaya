import { callAddress, CONTACTS, helplinesFor, HOME_COUNTRY } from '@anvaya/shared'
import type { Circle, Member, Turn } from '@anvaya/shared'
import { createClient } from '../../../web/src/api/client'
import type { Result } from '../../../web/src/api/client'
import { startRecording } from '../../../web/src/recording/microphone'
import type { Recording } from '../../../web/src/recording/microphone'
import { createPutFile } from '../../../web/src/recording/put-file'

// Every step that the player knows, on a page nobody has designed. The real designs stand on web/src/flows instead.

const secret = location.hash.slice(1)
const from = location.pathname === '/join' ? { invitationToken: secret } : { linkToken: secret }
const call = createClient({ baseUrl: '/api', ...from })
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

function field(step: string, text: string): HTMLInputElement {
  const made = add('input', step, text) as HTMLInputElement
  if (text === 'Password') made.type = 'password'
  return made
}

function signIn(): void {
  page('Welcome back')
  const email = field('sign-in.email', 'Email')
  const password = field('sign-in.password', 'Password')
  add('button', 'sign-in.go', 'Sign in', async () => {
    must(await call('signIn', { email: email.value, password: password.value }))
    await home()
  })
}

function signUp(): void {
  page('Welcome')
  const name = field('sign-up.name', 'Your name')
  const email = field('sign-up.email', 'Email')
  const password = field('sign-up.password', 'Password')
  add('button', 'sign-up.go', 'Begin', async () => {
    const you = { name: name.value, email: email.value, password: password.value, language: 'en-IN' } as const
    must(await call('signUp', you))
    await home()
  })
}

function startsCircle(): void {
  page('Who is your family?')
  const name = field('circle.name', 'What you call it')
  add('button', 'circle.start', 'Start it', async () => {
    must(await call('startCircle', { name: name.value }))
    await home()
  })
}

function invites(circleId: string): void {
  page('Whom would you like to invite?')
  const name = field('invite.name', 'Their name')
  add('button', 'invite.go', 'Invite', async () => {
    const who = { kind: 'new', name: name.value, callName: name.value, language: 'en-IN' } as const
    const { linkUrl } = must(await call('invite', { circleId, who }))
    page('Send this to them')
    add('p', 'invite.link', linkUrl ?? '', undefined, 'words')
  })
}

async function joins(): Promise<void> {
  const { circleName, needsEmail } = must(await call('seeInvitation', {}))
  page(`Welcome to ${circleName}`)
  const email = needsEmail ? field('join.email', 'Email') : null
  const password = field('join.password', 'Password')
  add('button', 'join.go', 'Join', async () => {
    must(await call('join', { password: password.value, ...(email && { email: email.value }) }))
    await home()
  })
}

async function home(): Promise<void> {
  const circles = await call('seeCircles', {})
  if (!circles.ok) {
    signIn()
    add('button', 'sign-up.open', 'I am new here', signUp, 'calm')
    return
  }
  const [circle] = circles.data.items
  if (!circle) {
    startsCircle()
    return
  }
  page('Good evening')
  // Two things that no backend of ours has.
  void fetch('/api/v1/moods/today')
  add('small', '', 'Three stories wait to be told').dataset.needsBackend = 'How many stories wait to be told'
  add('p', '', '')
  for (const { threadId, turnId } of must(await call('seeNews', {})).items) {
    add('button', 'home.new-answer', 'Appa has answered', () => listens(threadId, turnId))
  }
  add('button', 'home.ask', 'Ask somebody something', asks, 'calm')
  add(
    'button',
    'invite.open',
    'Invite somebody',
    () => {
      invites(circle.id)
    },
    'calm',
  )
}

function writes(circleId: Circle['id'], tellerId: Member['id']): void {
  page('Ask Appa')
  const question = field('ask.question', 'What would you like to know?')
  add('button', 'ask.send', 'Send it', async () => {
    const sent = { kind: 'text', text: question.value } as const
    const { thread } = must(await call('ask', { circleId, tellerId, question: sent, withoutJoining: true }))
    page('Your question is on its way')
    if (!thread.turns[0]?.check?.help) return
    const help = add('p', 'check.help', 'You are not alone. ')
    const opens = (text: string, href: string) => {
      help.append(Object.assign(document.createElement('a'), { textContent: text, href, rel: 'noreferrer' }), ' ')
    }
    for (const { phones } of helplinesFor(HOME_COUNTRY, false)) {
      for (const phone of phones) opens(phone, callAddress(phone))
    }
    opens('Not in India?', CONTACTS.helplineDirectory)
  })
}

async function asks(): Promise<void> {
  const [circle] = must(await call('seeCircles', {})).items
  const teller = circle?.members.find(({ joined }) => !joined)
  if (!circle || !teller) return
  page('Whom do you want to ask?')
  add('button', 'ask.who', 'Appa', () => {
    page('Ask Appa')
    add('button', 'ask.write', 'Write it', () => {
      writes(circle.id, teller.id)
    })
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
else if (location.pathname === '/join') void joins()
else void home()
