import { aiChoice, needed } from './choices'
import type { AiName, AiSetting, Settings } from './choices'
import { isVoiceConsent } from './core/consent'
import { createFakeAi } from './integrations/fake'
import { createOllamaStory, ollamaPrices } from './integrations/ollama'
import { AiFailed } from './integrations/ports'
import type { AiPorts, CloneVoicePort, PagesPort } from './integrations/ports'
import { createSarvam, sarvamPrices } from './integrations/sarvam'

type Provider = Partial<AiPorts>

interface Chosen<Job extends keyof AiPorts> {
  port: AiPorts[Job]
  prices: AiPorts['prices']
}

const PROVIDERS = {
  sarvam: (settings, send) => ({
    ...createSarvam({
      apiKey: needed(settings, 'SARVAM_API_KEY'),
      callbackToken: needed(settings, 'SARVAM_CALLBACK_TOKEN'),
      callbackUrl: needed(settings, 'SARVAM_CALLBACK_URL'),
      send,
    }),
    prices: sarvamPrices,
  }),
  ollama: (settings, send) => ({
    story: createOllamaStory({
      apiKey: needed(settings, 'OLLAMA_API_KEY'),
      model: needed(settings, 'OLLAMA_MODEL'),
      send,
    }),
    prices: { ...sarvamPrices, ...ollamaPrices },
  }),
} satisfies Partial<Record<AiName, (settings: Settings, send: typeof fetch) => Provider>>

/**
 * Which provider does which job. Changing one is a setting, never a code change.
 * `AI` chooses for every job. The settings named below each override it for one.
 * `rehearsal` makes up its answers, with no network and no cost.
 */
export function chooseAi(settings: Settings, send: typeof fetch = fetch, rehearsal: AiPorts = createFakeAi()): AiPorts {
  const providers = new Map<string, Provider>()

  function choose<Job extends Exclude<keyof AiPorts, 'prices'>>(job: Job, setting: AiSetting): Chosen<Job> {
    const name = aiChoice(settings, setting)
    const provider = providers.get(name) ?? providerCalled(name)
    providers.set(name, provider)
    const { prices } = provider
    const port: AiPorts[Job] | undefined = provider[job]
    if (port === undefined || !prices) throw new Error(`${name} cannot do this job: ${setting}`)
    return { port, prices }
  }

  function providerCalled(name: ReturnType<typeof aiChoice>): Provider {
    if (name === 'rehearsal') return rehearsal
    return name === 'off' ? { pages: PAGES_OFF, helper: null, prices: sarvamPrices } : PROVIDERS[name](settings, send)
  }

  const speech = choose('speech', 'AI_SPEECH')
  const voice = choose('voice', 'AI_VOICE')
  const spelling = choose('spelling', 'AI_SPELLING')
  const story = choose('story', 'AI_STORY')
  const judge = choose('judge', 'AI_JUDGE')
  const dictation = choose('dictation', 'AI_DICTATION')
  const pages = choose('pages', 'AI_PAGES')
  const translation = choose('translation', 'AI_TRANSLATION')
  const cloneVoice = choose('cloneVoice', 'AI_CLONE_VOICE')
  const helper = choose('helper', 'HELPER')
  return {
    speech: speech.port,
    voice: voice.port,
    spelling: spelling.port,
    story: story.port,
    judge: judge.port,
    dictation: dictation.port,
    pages: pages.port,
    translation: translation.port,
    cloneVoice: onlyWithConsent(cloneVoice.port),
    helper: helper.port,
    prices: {
      transcribePerMinute: speech.prices.transcribePerMinute,
      readAloudPerThousandCharacters: voice.prices.readAloudPerThousandCharacters,
      transliteratePerThousandCharacters: spelling.prices.transliteratePerThousandCharacters,
      translatePerLine: story.prices.translatePerLine,
      readStory: story.prices.readStory,
      judgeStory: judge.prices.judgeStory,
      judgeSide: judge.prices.judgeSide,
      dictatePerMinute: dictation.prices.dictatePerMinute,
      readPage: pages.prices.readPage,
      translatePerThousandCharacters: translation.prices.translatePerThousandCharacters,
      cloneVoicePerThousandCharacters: cloneVoice.prices.cloneVoicePerThousandCharacters,
      hearClip: helper.prices.hearClip,
      understand: helper.prices.understand,
    },
  }
}

const pagesAreOff = () => Promise.reject(new AiFailed('PagesAreOff', { charged: false, next: 'give_up' }))
const PAGES_OFF: PagesPort = { startReading: pagesAreOff, fetchReading: pagesAreOff }

/** Whoever does it, rehearsal too. TypeScript already asks for proof, but a cast gets past TypeScript. */
function onlyWithConsent(port: CloneVoicePort): CloneVoicePort {
  return {
    async readAloud(input) {
      if (!isVoiceConsent(input.consent)) throw new AiFailed('NoVoiceConsent', { charged: false, next: 'give_up' })
      return port.readAloud(input)
    },
  }
}
