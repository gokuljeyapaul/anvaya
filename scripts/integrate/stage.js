/* global document */
import { Buffer } from 'node:buffer'
import { writeFile } from 'node:fs/promises'
import { inPage } from './browser.js'
/** @import { Tab } from './browser.js' */

/** The whole picture. The phone stands in it, and the words are below the phone, so they never cover a button. */
export const STAGE = { width: 720, height: 1600, phone: { x: 67, y: 64, width: 585, height: 1266 } }
const { width, height, phone } = STAGE

const PAGE = `<!doctype html><meta charset="utf-8"><style>
  * { margin: 0; box-sizing: border-box }
  body { width: ${width}px; height: ${height}px; overflow: hidden; color: #2d2a26; background: transparent;
    /* One clear line at the end, so that every picture has the same kind of colours. ffmpeg stumbles over a change. */
    clip-path: inset(0 0 1px 0);
    font-family: Inter, 'Noto Sans', 'Noto Sans Tamil', system-ui, sans-serif }
  .phone { position: absolute; left: ${phone.x}px; top: ${phone.y}px; width: ${phone.width}px; height: ${phone.height}px;
    border-radius: 44px; box-shadow: 0 0 0 5px #3a3733, 0 0 0 2000px #f3efe8 }
  .words { position: absolute; left: ${phone.x}px; right: ${phone.x}px; top: ${phone.y + phone.height + 34}px; display: flex; gap: 20px;
    align-items: flex-start }
  .n { flex: none; min-width: 52px; height: 52px; padding: 0 12px; border-radius: 26px; background: #c8643c; color: #fff;
    font-size: 28px; font-weight: 600; line-height: 52px; text-align: center }
  .says { font-size: 34px; line-height: 1.32; font-weight: 500; padding-top: 3px; max-height: 138px; overflow: hidden }
  .missing { display: block; font-size: 25px; font-weight: 400; color: #8a5a44; margin-top: 6px }
  .small { position: absolute; left: 0; right: 0; bottom: 22px; text-align: center; font-size: 20px; color: #8b8479 }
  .card { position: absolute; inset: 0; background: #f3efe8; display: flex; flex-direction: column; justify-content: center;
    padding: 0 72px; gap: 22px }
  .card p { font-size: 26px; color: #8b8479 }
  .card h1 { font-size: 66px; line-height: 1.12; font-weight: 600; letter-spacing: -0.02em }
  .card #note { color: #8a5a44; font-size: 30px; line-height: 1.35 }
  .card i { width: 72px; height: 5px; border-radius: 3px; background: #c8643c }
</style>
<div class="phone"></div>
<div class="words"><span class="n"></span><span class="says"><b style="font-weight:inherit"></b><em class="missing" style="font-style:normal">This isn’t there yet</em></span></div>
<div class="small">Made-up family, rehearsed AI</div>
<div class="card"><p id="design"></p><h1></h1><i></i><p id="on"></p><p id="note"></p></div>`

/**
 * One picture of the stage. `card` and `words` say how much of each can be seen, from 0 to 1.
 *
 * @typedef {{ n: number, says: string, missing: boolean, words: number, card: number }} Scene
 */

/** @param {Tab} tab @param {{ design: string, title: string, on: string, note: string }} about */
export async function openStage(tab, about) {
  await tab.ask('Page.enable')
  await tab.ask('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false })
  await tab.ask('Emulation.setDefaultBackgroundColorOverride', { color: { r: 0, g: 0, b: 0, a: 0 } })
  const { frameTree } = await tab.ask('Page.getFrameTree')
  await tab.ask('Page.setDocumentContent', { frameId: frameTree.frame.id, html: PAGE })
  // As words, never as HTML: a subtitle could hold anything.
  await inPage(
    tab,
    (/** @type {any} */ { design, title, on, note }) => {
      const set = (/** @type {string} */ where, /** @type {string} */ what) => {
        const found = document.querySelector(where)
        if (found) found.textContent = what
      }
      set('#design', design)
      set('h1', title)
      set('#on', on)
      set('#note', note)
      return document.fonts.ready.then(() => true)
    },
    about,
  )
  /** @param {Scene} scene @param {string} file */
  return async (scene, file) => {
    await inPage(tab, draw, scene)
    const { data } = await tab.ask('Page.captureScreenshot', { format: 'png', optimizeForSpeed: true })
    await writeFile(file, Buffer.from(data, 'base64'))
  }
}

/** Runs in the page. @param {Scene} scene */
function draw({ n, says, missing, words, card }) {
  const at = (/** @type {string} */ where) => /** @type {any} */ (document.querySelector(where))
  at('.n').textContent = String(n)
  at('.says b').textContent = says
  at('.missing').hidden = !missing
  at('.missing').style.display = missing ? 'block' : 'none'
  at('.words').style.opacity = String(words)
  at('.card').style.opacity = String(card)
}
