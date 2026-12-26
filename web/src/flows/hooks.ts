import type { CircleId, ThreadId } from '@anvaya/shared'
import { useEffect, useState, useSyncExternalStore } from 'react'
import { createClient } from '../api/client'
import { startRecording } from '../recording/microphone'
import { createPhoneDrafts } from '../recording/phone-drafts'
import { createPutFile } from '../recording/put-file'
import { createAnswer } from './answer'
import { createAsk } from './ask'
import type { AskNeeds } from './ask'
import type { Flow } from './held'
import { loadCircle, loadHome } from './home'
import { createListen } from './listen'
import { createPage } from './page'
import type { Sound } from './player'
import { takeSecret } from './private-link'
import { createSignIn } from './sign-in'

const BASE_URL = '/api'
/** An answer from Appa shows by itself, without a notification. */
const NEWS_EVERY_MS = 10_000

const call = createClient({ baseUrl: BASE_URL })
const phone = {
  put: createPutFile(),
  listen: startRecording,
  sound: (): Sound => new Audio(),
}

type Screen<S> = Flow<S> & { open?: () => Promise<void>; close?: () => void }

/**
 * Makes a flow once, opens it with the screen, and closes it with the screen. What it was made with never changes, so
 * give the screen a `key` when it shows another thread, circle or link.
 */
function useFlow<S, F extends Screen<S>>(make: () => F & Flow<S>): [S, F] {
  const [flow] = useState(make)
  const state = useSyncExternalStore(flow.watch, flow.now)
  useEffect(() => {
    void flow.open?.()
    return () => flow.close?.()
  }, [flow])
  return [state, flow]
}

export const useSignIn = () => useFlow(() => createSignIn(call))
export const useHome = () => useFlow(() => createPage(() => loadHome(call), NEWS_EVERY_MS))
export const useCircle = (circleId: CircleId) =>
  useFlow(() => createPage(() => loadCircle(call, circleId), NEWS_EVERY_MS))
export const useAsk = (start?: AskNeeds['start']) =>
  useFlow(() => createAsk({ call, ...phone, ...(start && { start }) }))
export const useListen = (threadId: ThreadId) => useFlow(() => createListen({ call, threadId, sound: phone.sound }))

/** The secret of the private link that opened this page. Null without one. */
export function useSecret(): string | null {
  const [secret, setSecret] = useState(() => takeSecret(window))
  useEffect(() => {
    // Another link, opened in the same tab.
    const look = () => {
      setSecret(takeSecret(window))
    }
    window.addEventListener('hashchange', look)
    return () => {
      window.removeEventListener('hashchange', look)
    }
  }, [])
  return secret
}

export const useAnswer = (secret: string) =>
  useFlow(() =>
    createAnswer({
      call: createClient({ baseUrl: BASE_URL, linkToken: secret }),
      secret,
      drafts: createPhoneDrafts(),
      ...phone,
    }),
  )
