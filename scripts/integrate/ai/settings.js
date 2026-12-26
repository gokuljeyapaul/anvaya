/** Everything there is to choose about integrating with a model. The plan at Ollama is shared, so be frugal. */
export const settings = {
  /** The label an owner puts on a pull request. */
  label: 'integrate-it',
  /** Who is asked: 'tokenFactory' or 'ollama'. Without a key for Token Factory it is always Ollama. */
  provider: 'tokenFactory',
  ollama: {
    address: 'https://ollama.com/api/chat',
    /** Chosen by measuring: docs/INTEGRATE_WITH_AI.md. */
    model: 'deepseek-v4.1-flash',
    /** Asked once when the first gives nothing that may be used. */
    second: 'glm-5.4',
    /** What a model may write in one call, its thinking included. */
    answerTokens: 64_000,
    /** With more, a model wrote everything twice while thinking, and had no room left for its answer. */
    think: 'low',
  },
  /** Sarvam's place for open models. Each call is paid, in rupees. */
  tokenFactory: {
    address: 'https://api.sarvam.ai/v2/chat/completions',
    /** What there is, and what it costs. Anybody may read it, without a key. */
    list: 'https://api.sarvam.ai/v2/models',
    /** The nearest there to those that were measured at Ollama. They were not measured here. */
    model: 'deepseekv4.1-flash-1214',
    second: 'glm5.3-flash',
    /** The longest answer that was measured had 27,263. */
    answerTokens: 40_000,
    think: 'low',
    /** From the list above, for a million tokens and without tax. Nobody is asked while the list says more. */
    pricesRead: '2026-12-26',
    prices: {
      // An introduction, only until the end of 2026.
      'deepseekv4.1-flash-1214': { input: 14, cached: 0.25, output: 55 },
      'glm5.3-flash': { input: 13.5, cached: 2.5, output: 45 },
    },
    /** No call is made that could pass one of these, in rupees. */
    most: { run: 10, day: 30 },
  },
  rounds: 3,
  /** Both models together, over all rounds. */
  callsInARun: 5,
  /** How many jobs may ask a model in a day, over all pull requests, remarks and tries included. Each asks twice at most. */
  turnsInADay: 12,
  minutesForACall: 8,
  size: {
    /** Everything we send: about 4 letters for a token. */
    promptLetters: 260_000,
    /** Where we stop reading. */
    answerLetters: 200_000,
    fileLetters: 40_000,
    allLetters: 150_000,
    files: 16,
    /** What went wrong in the round before. */
    troubleLetters: 8_000,
  },
  /** By the names in ../designs.js. The model may write in these folders of its design only. */
  designs: { grey: ['web-grey/src/'], app: ['web/src/screens/', 'web/src/components/'] },
  /** What a model says about the backend part of the same pull request. It is asked once, and only advises. */
  remarks: {
    tokens: 16_000,
    letters: 120_000,
    folders: ['api/', 'db/', 'shared/'],
    rules: [
      { path: 'AGENTS.md' },
      { path: 'docs/DOMAIN.md', part: '## 4.' },
      { path: 'docs/ARCHITECTURE.md' },
      { path: 'docs/DECISIONS.md' },
      { path: 'docs/SAFETY.md' },
    ],
  },
  /** What a model reads besides the design, from the same commit, because that is what its work has to fit. */
  reads: {
    documents: ['web/AGENTS.md', 'docs/FRONTEND.md'],
    code: [
      'web/src/flows/',
      'web/src/api/client.ts',
      'web/src/navigation/',
      'web/src/copy/en.ts',
      'shared/src/models.ts',
      'shared/src/safety.ts',
    ],
    /** Only the requests that the code and the design name. */
    contract: 'shared/src/contract/',
  },
}
