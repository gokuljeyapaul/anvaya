import { createFakeAi } from './integrations/fake'
import { createOllamaStory, ollamaPrices } from './integrations/ollama'
import type { AiPorts } from './integrations/ports'
import { createSarvam, sarvamPrices } from './integrations/sarvam'

export type AiSettings = Record<string, string | undefined>

type Provider = Partial<AiPorts>

interface Chosen<Job extends keyof AiPorts> {
  port: AiPorts[Job]
  prices: AiPorts['prices']
}

const PROVIDERS = {
  /** Made-up answers. No network and no cost. */
  rehearsal: () => createFakeAi(),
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
} satisfies Record<string, (settings: AiSettings, send: typeof fetch) => Provider>

/**
 * Which provider does which job. Changing one is a setting, never a code change.
 * `AI` chooses for every job. `AI_SPEECH`, `AI_VOICE`, `AI_SPELLING` and `AI_STORY` each override it.
 */
export function chooseAi(settings: AiSettings, send: typeof fetch = fetch): AiPorts {
  const providers = new Map<string, Provider>()

  function choose<Job extends 'speech' | 'voice' | 'spelling' | 'story'>(job: Job, setting: string): Chosen<Job> {
    const from = settings[setting] ? setting : 'AI'
    const chosen = settings[from] ?? ''
    const name = chosen === '' ? 'rehearsal' : chosen
    if (!isProvider(name)) throw new Error(`${from}=${name} is not a provider. Choose rehearsal, sarvam or ollama.`)
    const provider: Provider = providers.get(name) ?? PROVIDERS[name](settings, send)
    providers.set(name, provider)
    const { prices } = provider
    const port: AiPorts[Job] | undefined = provider[job]
    if (port === undefined || !prices) throw new Error(`${name} cannot do this job: ${setting}`)
    return { port, prices }
  }

  const speech = choose('speech', 'AI_SPEECH')
  const voice = choose('voice', 'AI_VOICE')
  const spelling = choose('spelling', 'AI_SPELLING')
  const story = choose('story', 'AI_STORY')
  return {
    speech: speech.port,
    voice: voice.port,
    spelling: spelling.port,
    story: story.port,
    prices: {
      transcribePerMinute: speech.prices.transcribePerMinute,
      readAloudPerThousandCharacters: voice.prices.readAloudPerThousandCharacters,
      transliteratePerThousandCharacters: spelling.prices.transliteratePerThousandCharacters,
      translatePerLine: story.prices.translatePerLine,
      readStory: story.prices.readStory,
    },
  }
}

const isProvider = (name: string): name is keyof typeof PROVIDERS => Object.hasOwn(PROVIDERS, name)

function needed(settings: AiSettings, name: string): string {
  const value = settings[name]
  if (!value) throw new Error(`Missing setting: ${name}`)
  return value
}
