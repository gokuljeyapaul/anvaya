import { aiChoice, WrongSetting } from './choices'
import type { AiName, AiSetting, Settings } from './choices'
import { createFakeAi } from './integrations/fake'
import { createOllamaStory, ollamaPrices } from './integrations/ollama'
import type { AiPorts } from './integrations/ports'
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
 * `AI` chooses for every job. `AI_SPEECH`, `AI_VOICE`, `AI_SPELLING`, `AI_STORY` and `AI_JUDGE` each override it.
 * `rehearsal` makes up its answers, with no network and no cost.
 */
export function chooseAi(settings: Settings, send: typeof fetch = fetch, rehearsal: AiPorts = createFakeAi()): AiPorts {
  const providers = new Map<string, Provider>()

  function choose<Job extends 'speech' | 'voice' | 'spelling' | 'story' | 'judge'>(
    job: Job,
    setting: AiSetting,
  ): Chosen<Job> {
    const name = aiChoice(settings, setting)
    const provider: Provider =
      name === 'rehearsal' ? rehearsal : (providers.get(name) ?? PROVIDERS[name](settings, send))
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
  const judge = choose('judge', 'AI_JUDGE')
  return {
    speech: speech.port,
    voice: voice.port,
    spelling: spelling.port,
    story: story.port,
    judge: judge.port,
    prices: {
      transcribePerMinute: speech.prices.transcribePerMinute,
      readAloudPerThousandCharacters: voice.prices.readAloudPerThousandCharacters,
      transliteratePerThousandCharacters: spelling.prices.transliteratePerThousandCharacters,
      translatePerLine: story.prices.translatePerLine,
      readStory: story.prices.readStory,
      judgeStory: judge.prices.judgeStory,
    },
  }
}

function needed(settings: Settings, name: string): string {
  const value = settings[name]
  if (!value) throw new WrongSetting(name, '', 'is missing.', `Missing setting: ${name}`)
  return value
}
