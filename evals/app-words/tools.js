// For comparing translators by hand. Nothing of it runs in CI.
//   node evals/app-words/tools.js list ta-IN web-grey items.json        every sentence, for a translator that isn't here
//   node evals/app-words/tools.js first ta-IN web-grey answers.json     the first answers of the free chat model
//   node evals/app-words/tools.js exam ta-IN <model>                    whether a free model can be the second reader
//   node --env-file-if-exists=api/.dev.vars evals/app-words/tools.js judge ta-IN web-grey a.json b.json verdicts.json [100]
// Only "judge" costs money. It says the price first, and needs a typed "yes".
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { performance } from 'node:perf_hooks'
import process from 'node:process'
import { read } from '../../scripts/app-words/designs.js'
import { ask, say } from '../../scripts/app-words/terminal.js'

const SEED = 20261226
const [what, language, ...rest] = process.argv.slice(2)
const json = (/** @type {string} */ path) => JSON.parse(readFileSync(path, 'utf8'))
const write = (/** @type {string} */ path, /** @type {unknown} */ all) =>
  writeFileSync(path, `${JSON.stringify(all, null, 1)}\n`)
const exam = json(`${import.meta.dirname}/exam.json`)

async function itemsOf(/** @type {string} */ design) {
  const { en, about = {} } = await read(`${design}/src/copy/en.ts`)
  const compare = await read('evals/app-words/compare.ts')
  return { ...compare, items: compare.itemsOf(en, about, language) }
}

async function free(/** @type {string} */ model, /** @type {'none' | undefined} */ effort) {
  if (process.env.CI) throw new Error('Only a person runs this.')
  const { createOllamaAppWords } = await read('api/src/integrations/ollama/index.ts')
  return createOllamaAppWords({ apiKey: process.env.OLLAMA_API_KEY ?? '', model, effort, send: globalThis.fetch })
}

const TASKS = {
  async list([design, to]) {
    const { items } = await itemsOf(design)
    write(to, items)
    say(`${items.length} sentences.`)
  },

  async first([design, to]) {
    const { items } = await itemsOf(design)
    const ai = await free('gemma4:31b')
    const all = existsSync(to) ? json(to) : {}
    const left = items.filter(({ key }) => all[key] === undefined)
    for (let n = 0; n < left.length; n += 40) {
      const batch = left.slice(n, n + 40)
      const sentences = batch.map(({ english, place, count }, at) => ({ id: `${at}`, english, place, count }))
      const began = performance.now()
      const about = Object.assign({}, ...batch.map((one) => one.about))
      const { texts } = await ai.translate({ to: language, about, sentences })
      batch.forEach(({ key }, at) => (all[key] = texts.get(`${at}`)))
      write(to, all)
      say(`${n + batch.length} of ${left.length}, ${Math.round(performance.now() - began)} ms`)
    }
  },

  async exam([model]) {
    const ai = await free(model, 'none')
    // Right and wrong ones mixed: first the right one, then the wrong one, and the other way round.
    const all = exam.flatMap((one, at) => {
      const two = [
        { ...one, text: one.right, isWrong: false },
        { ...one, text: one.wrong, isWrong: true },
      ]
      return at % 2 === 0 ? two : two.toReversed()
    })
    const mixed = [...all.filter((_, at) => at % 3 === 0), ...all.filter((_, at) => at % 3 !== 0)]
    const sentences = mixed.map(({ english, place, text }, at) => ({ id: `${at}`, english, place, text }))
    const began = performance.now()
    const { doubts } = await ai.read({ to: language, about: {}, sentences })
    const doubted = mixed.map((one, at) => ({ ...one, doubt: doubts.get(`${at}`) }))
    const found = doubted.filter(({ isWrong, doubt }) => isWrong && doubt)
    const wrongly = doubted.filter(({ isWrong, doubt }) => !isWrong && doubt)
    const hasPassed = found.length >= 10 && wrongly.length <= 2
    say(
      `${model}: found ${found.length} of 12, doubted ${wrongly.length} right ones: ${hasPassed ? 'passed' : 'failed'}`,
    )
    for (const one of doubted.filter(({ isWrong, doubt }) => isWrong !== Boolean(doubt)))
      say(`  ${one.isWrong ? 'missed' : 'doubted'} ${one.text}: ${one.doubt?.why ?? ''} ${one.doubt?.better ?? ''}`)
    say(`  ${Math.round(performance.now() - began)} ms`)
  },

  async judge([design, a, b, to, sample]) {
    const { items, compareApp } = await itemsOf(design)
    const before = existsSync(to) ? json(to) : []
    process.exitCode = await compareApp({
      ...{ language, items, exam, a: json(a), b: json(b), seed: SEED, before, say, ask },
      ...(sample && { sample: Number(sample) }),
      ...{ settings: process.env, send: globalThis.fetch, keep: (judged) => write(to, judged) },
    })
  },
}

const task = Object.hasOwn(TASKS, what ?? '') ? TASKS[/** @type {keyof typeof TASKS} */ (what)] : null
if (task) await task(rest)
else say('Say list, first, exam or judge. The first lines of this file say how.')
