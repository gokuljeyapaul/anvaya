import { spawn } from 'node:child_process'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { afterAll, vi } from 'vitest'
import { temporaryFolders } from '../../support/temporary'

interface Answer {
  id?: number
  /** Of what Chrome tells without being asked. */
  method?: string
  result?: Record<string, unknown>
  error?: { message: string }
}
export type Ask = (method: string, params?: object) => Promise<Record<string, unknown>>

export interface Tab {
  open: (url: string) => Promise<void>
  /** Runs this in the page as if somebody had just pressed something, and gives back what it comes to. */
  run: (code: string) => Promise<unknown>
  /** A phone inside this browser that keeps passkeys. `checks` is whether it knows who is holding it. */
  addPhone: (options?: { checks: boolean }) => Promise<{ kept: () => Promise<number> }>
  removePhones: () => Promise<void>
  /** Anything else that Chrome can be asked for, by the name in its DevTools protocol. */
  ask: Ask
}

/** Starts the Chrome of this machine without a window, and closes it after the tests. */
export function startsChrome(): (...flags: string[]) => Promise<Tab> {
  const newFolder = temporaryFolders()
  const closing: (() => Promise<void>)[] = []
  afterAll(() => Promise.all(closing.map((close) => close())))

  return async (...flags) => {
    const folder = await newFolder()
    const chrome = spawn(
      process.env.CHROME ?? 'google-chrome',
      [
        '--headless=new',
        '--remote-debugging-port=0',
        `--user-data-dir=${folder}`,
        '--no-first-run',
        '--disable-background-networking',
        '--disable-component-update',
        ...flags,
        'about:blank',
      ],
      { stdio: 'ignore' },
    )
    const ended = new Promise<void>((resolve) => {
      chrome.once('exit', resolve).once('error', () => {
        resolve()
      })
    })
    closing.push(async () => {
      chrome.kill()
      await ended
    })
    const port = await vi.waitFor(
      async () => (await readFile(join(folder, 'DevToolsActivePort'), 'utf8')).split('\n')[0],
      {
        timeout: 30_000,
        interval: 100,
      },
    )
    const pages = (await (await fetch(`http://127.0.0.1:${String(port)}/json/list`)).json()) as {
      type: string
      webSocketDebuggerUrl: string
    }[]
    const page = pages.find(({ type }) => type === 'page')
    if (!page) throw new Error('Chrome opened no page')
    return tabFor(await connect(page.webSocketDebuggerUrl))
  }
}

async function connect(url: string): Promise<Ask> {
  const socket = new WebSocket(url)
  await new Promise((resolve, reject) => {
    socket.onopen = resolve
    socket.onerror = () => {
      reject(new Error('Chrome does not answer'))
    }
  })
  const waiting = new Map<number, (answer: Answer) => void>()
  let gone: Answer | null = null
  /** Without this, a test would wait to its end for a page that is no more, and then say something misleading. */
  const died = (message: string) => {
    gone ??= { error: { message } }
    for (const answer of waiting.values()) answer(gone)
  }
  socket.onmessage = ({ data }) => {
    const answer = JSON.parse(String(data)) as Answer
    if (answer.id !== undefined) waiting.get(answer.id)?.(answer)
    if (answer.method === 'Inspector.targetCrashed') died('The page crashed. Perhaps this machine ran out of memory.')
  }
  socket.onclose = () => {
    died('Chrome has ended. Perhaps this machine ran out of memory.')
  }
  let last = 0
  return async (method, params = {}) => {
    const id = (last += 1)
    const { result = {}, error } = await new Promise<Answer>((resolve) => {
      if (gone) {
        resolve(gone)
        return
      }
      waiting.set(id, resolve)
      socket.send(JSON.stringify({ id, method, params }))
    })
    waiting.delete(id)
    if (error) throw new Error(`${method}: ${error.message}`)
    return result
  }
}

async function tabFor(ask: Ask): Promise<Tab> {
  await ask('WebAuthn.enable')
  await ask('Inspector.enable')
  const phones: string[] = []
  const run: Tab['run'] = async (expression) => {
    const { result, exceptionDetails } = (await ask('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true,
      userGesture: true,
    })) as { result: { value?: unknown }; exceptionDetails?: { exception?: { description?: string } } }
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? 'The page threw something')
    return result.value
  }
  return {
    ask,
    run,
    async open(url) {
      await ask('Page.navigate', { url })
      await vi.waitFor(
        async () => {
          if ((await run('location.href + document.readyState')) !== `${url}complete`) throw new Error('Not there yet')
        },
        { timeout: 15_000, interval: 50 },
      )
    },
    async addPhone({ checks } = { checks: true }) {
      const { authenticatorId } = (await ask('WebAuthn.addVirtualAuthenticator', {
        options: {
          protocol: 'ctap2',
          transport: 'internal',
          hasResidentKey: true,
          hasUserVerification: true,
          isUserVerified: checks,
          automaticPresenceSimulation: true,
        },
      })) as { authenticatorId: string }
      phones.push(authenticatorId)
      const kept = async () =>
        ((await ask('WebAuthn.getCredentials', { authenticatorId })) as { credentials: unknown[] }).credentials.length
      return { kept }
    },
    async removePhones() {
      for (const authenticatorId of phones.splice(0)) {
        await ask('WebAuthn.removeVirtualAuthenticator', { authenticatorId })
      }
    },
  }
}
