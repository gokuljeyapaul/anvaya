import { GROUPS } from '../groups'
import type { Check } from '../support/check'
import { likely, noteOn } from '../support/group-report'
import { nameOf } from '../support/languages'
import { percent } from '../support/score'
import type { Trace } from '../support/trace'
import { compareRuns } from './compare'
import type { Change } from './compare'
import type { CaseSeen, Run } from './run'
import { changed } from './summary'

/** What an AI wrote is only ever text here. */
export const safe = (text: string) => text.replace(/[&<>"']/gu, (sign) => `&#${String(sign.codePointAt(0))};`)

const STYLE = `
:root { color-scheme: light dark; font: 16px/1.5 system-ui, sans-serif }
body { max-width: 60rem; margin: auto; padding: 1rem }
table { border-collapse: collapse; width: 100% }
th, td { text-align: left; padding: .3rem .6rem; border-bottom: 1px solid #8886; vertical-align: top }
pre { white-space: pre-wrap; overflow-wrap: anywhere; background: #8882; padding: .5rem }
details { margin: .3rem 0 } details details { margin-left: 1rem }
.scroll { overflow-x: auto }`

/** One file that opens without a network: this run, and what changed since another. */
export function pageOf(run: Run, before: Run | null): string {
  const title = `Evals, ${run.at.slice(0, 16).replace('T', ' ')} UTC`
  const parts = [...new Set(run.cases.map(({ part }) => part))]
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<title>${safe(title)}</title><style>${STYLE}</style><h1>${safe(title)}</h1>
${run.isPart ? '<p>Only a part of the cases.</p>' : ''}
<h2>What a family would feel</h2>${groups(run, before)}
<h2>What changed</h2>${before ? changes(before, run) : '<p>There is no other run to compare with.</p>'}
${parts
  .map(
    (part) =>
      `<h2>${safe(part)}</h2>${run.cases
        .filter((one) => one.part === part)
        .map(caseSeen)
        .join('')}`,
  )
  .join('')}
<h2>The judges' exam</h2>${exam(run)}</html>
`
}

const table = (heads: string[], rows: string[][]) =>
  `<div class="scroll"><table><tr>${heads.map((head) => `<th>${safe(head)}</th>`).join('')}</tr>${rows
    .map((cells) => `<tr>${cells.map((cell) => `<td>${safe(cell)}</td>`).join('')}</tr>`)
    .join('')}</table></div>`

function groups({ groups: all }: Run, before: Run | null): string {
  const rows = all.map(({ group, of, scored }) => {
    if (!scored) return [GROUPS[group], '-', '-', '-', `0 of ${String(of)}`, '-', '']
    const was = before?.groups.find((one) => one.group === group)?.scored?.score
    const { score, range, cases, weakest } = scored
    return [
      ...[GROUPS[group], percent(score), likely(range), before ? changed(was, score) : '-'],
      ...[`${String(cases)} of ${String(of)}`, weakest ? nameOf(weakest.language) : '-', noteOn(scored)],
    ]
  })
  return table(['', 'Score', 'Likely', 'Change', 'Cases', 'Weakest language', ''], rows)
}

function changes(before: Run, run: Run): string {
  const { better, worse, added, gone } = compareRuns(before, run)
  const share = (score: number | null) => (score === null ? '-' : percent(score))
  const list = (title: string, all: Change[]) =>
    `<h3>${title}: ${String(all.length)}</h3>${
      all.length === 0
        ? ''
        : table(
            ['Case', 'Before', 'Now', 'What'],
            all.map((one) => [
              `${one.part}: ${one.job}, ${one.id}`,
              share(one.before),
              share(one.after),
              one.what.join('; '),
            ]),
          )
    }`
  return `<p>Since ${safe(before.at)}. New cases: ${String(added.length)}. Gone: ${String(gone.length)}.</p>
${list('Worse', worse)}${list('Better', better)}`
}

function resultOf({ dispute, score }: Check): string {
  if (dispute) return 'For people'
  return score === 1 ? 'Right' : percent(score)
}

function caseSeen({ job, id, language, checks, traces, missing }: CaseSeen): string {
  const short = checks.filter(({ score, dispute }) => dispute ?? score < 1).length
  const state =
    missing ?? (short === 0 ? 'all right' : `${String(short)} of ${String(checks.length)} fall short or wait`)
  const rows = checks.map((one) => [one.what, resultOf(one), one.answer, disputed(one)])
  return `<details><summary>${safe(`${job}, ${id} (${language ? nameOf(language) : 'every language'}): ${state}`)}</summary>
${rows.length > 0 ? table(['Wanted', 'Result', 'Got', 'The judges'], rows) : ''}${traces.map(trace).join('')}</details>`
}

const disputed = ({ dispute }: Check) =>
  (dispute?.opinions ?? [])
    .map(({ judge, yes, why, words }) => `${judge}: ${yes ? 'yes' : 'no'}, ${why} ("${words}")`)
    .join(' / ')

function trace({ call, input, answer }: Trace): string {
  const facts = [
    ...[call.job, `${call.provider} ${call.model}`, `instructions ${call.instructions ?? '-'}`, call.outcome],
    call.reused ? 'reused' : `new, ${String(call.ms)} ms`,
    `${String(call.tokensIn ?? '-')} tokens in, ${String(call.tokensOut ?? '-')} out`,
    call.paise === null ? 'price unknown' : `${call.paise.toFixed(3)} paise`,
  ]
  const words = (what: unknown) => `<pre>${safe(typeof what === 'string' ? what : JSON.stringify(what, null, 2))}</pre>`
  return `<details><summary>${safe(facts.join(' · '))}</summary>${words(input)}${words(answer)}</details>`
}

function exam({ exam: { graded } }: Run): string {
  const wrong = graded.filter(({ one, accepted }) => accepted !== (one.wrong === null))
  return `<p>${String(graded.length - wrong.length)} of ${String(graded.length)} verdicts were right.</p>${table(
    ['Judge', 'Case', 'What was wrong with it', 'The judge', 'Its reason'],
    wrong.map(({ judge, one, accepted, why }) => [
      ...[
        judge,
        `${nameOf(one.language)}, ${one.id}`,
        one.wrong ?? 'nothing',
        accepted ? 'let it by' : 'blamed it',
        why,
      ],
    ]),
  )}`
}
