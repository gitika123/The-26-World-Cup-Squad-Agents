/**
 * Browser-level E2E for The 26 (RUNS-FOR-REAL agent).
 * Drives http://localhost:5173 in real Chromium via Playwright:
 *   1. landing screenshot
 *   2. #/committee/USA?replay=1 — squad slots fill (>=20), mid-debate + verdict shots
 *   3. judges panel toggle shot
 *   4. #/scout — type a query, run, wait for cards + dossier, shot
 *   5. #/explorer — pick USA, open a player drawer, shot
 * Asserts ZERO page errors (console 'error' + pageerror). Screenshots → e2e/shots/.
 * Exit 0 = all steps passed, 1 = failure (details printed).
 */
import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const SHOTS = join(HERE, 'shots')
mkdirSync(SHOTS, { recursive: true })

const BASE = 'http://localhost:5173'
const results = []
const pageErrors = [] // { where, kind, text }
let currentStep = 'setup'

function record(name, ok, detail = '') {
  results.push({ name, ok, detail })
  console.log(`  -> ${ok ? 'PASS' : 'FAIL'}: ${name}  ${detail}`)
}

async function step(name, fn) {
  currentStep = name
  console.log(`[step] ${name} ...`)
  const t0 = Date.now()
  try {
    const detail = (await fn()) || ''
    record(name, true, `${detail} (${((Date.now() - t0) / 1000).toFixed(1)}s)`)
  } catch (err) {
    record(name, false, `${err.message} (${((Date.now() - t0) / 1000).toFixed(1)}s)`)
  }
}

const browser = await chromium.launch({ headless: true })
const page = await browser.newPage({ viewport: { width: 1600, height: 950 } })

page.on('console', (msg) => {
  if (msg.type() === 'error') {
    pageErrors.push({ where: currentStep, kind: 'console.error', text: msg.text().slice(0, 500) })
  }
})
page.on('pageerror', (err) => {
  pageErrors.push({ where: currentStep, kind: 'pageerror', text: String(err).slice(0, 500) })
})

const shot = async (name) => {
  await page.screenshot({ path: join(SHOTS, name), fullPage: false })
  console.log(`  [shot] ${name}`)
}

// ---------------------------------------------------------------- 1. landing
await step('landing page renders', async () => {
  await page.goto(BASE, { waitUntil: 'networkidle', timeout: 60_000 })
  await page.waitForTimeout(2500) // let hero videos/motion settle
  const title = await page.title()
  await shot('01-landing.png')
  return `title="${title}"`
})

// ------------------------------------------------- 2. committee replay (USA)
await step('committee room fills >=20 squad slots (replay)', async () => {
  await page.goto(`${BASE}/#/committee/USA?replay=1`, { timeout: 60_000 })
  const filled = page.locator('[data-demo="squad-slot-filled"]')
  // mid-debate shot once ~12 slots are in
  await page.waitForFunction(
    () => document.querySelectorAll('[data-demo="squad-slot-filled"]').length >= 12,
    null,
    { timeout: 120_000 },
  )
  await shot('02-committee-mid-debate.png')
  await page.waitForFunction(
    () => document.querySelectorAll('[data-demo="squad-slot-filled"]').length >= 20,
    null,
    { timeout: 120_000 },
  )
  const n = await filled.count()
  if (n < 20) throw new Error(`only ${n} filled slots`)
  return `${n} slots filled at mid-check`
})

await step('verdict sheet appears after replay completes', async () => {
  await page.waitForSelector('.verdict-print', { timeout: 180_000 })
  await page.waitForTimeout(4000) // minutes type on
  const n = await page.locator('[data-demo="squad-slot-filled"]').count()
  await shot('03-committee-verdict.png')
  return `verdict visible, ${n} slots filled`
})

// -------------------------------------------------------- 3. judges panel
await step('judges panel toggles open', async () => {
  await page.click('[data-demo="judges-toggle"]', { timeout: 15_000 })
  await page.waitForTimeout(1200)
  const pressed = await page.getAttribute('[data-demo="judges-toggle"]', 'aria-pressed')
  if (pressed !== 'true') throw new Error(`aria-pressed=${pressed} after click`)
  await shot('04-judges-panel.png')
  return 'aria-pressed=true'
})

// --------------------------------------------------------------- 4. scout
await step('scout query returns player cards + dossier', async () => {
  await page.goto(`${BASE}/#/scout`, { timeout: 60_000 })
  const input = page.locator('[aria-label="Describe the player you need"]')
  await input.waitFor({ timeout: 30_000 })
  await input.fill('young american pressing midfielder under 23')
  await input.press('Enter')
  // cards deal in, then the analyst dossier types on
  await page.waitForSelector('.perspective-deck > *', { timeout: 120_000 })
  await page.waitForSelector('text=Analyst dossier', { timeout: 120_000 })
  await page.waitForTimeout(3000) // dossier types on
  const cards = await page.locator('.perspective-deck > *').count()
  if (cards < 1) throw new Error('no player cards')
  await shot('05-scout.png')
  return `${cards} player cards + dossier`
})

// ------------------------------------------------------------- 5. explorer
await step('explorer shows USA pool and opens a player drawer', async () => {
  await page.goto(`${BASE}/#/explorer`, { timeout: 60_000 })
  // facets load; USA is auto-selected — but click it explicitly per mission
  const usaBtn = page.locator('button', { hasText: /^(🇺🇸\s*)?USA/ }).first()
  try {
    await usaBtn.click({ timeout: 15_000 })
  } catch {
    /* USA may already be auto-selected; continue */
  }
  await page.waitForSelector('.pool-card', { timeout: 60_000 })
  const cards = await page.locator('.pool-card').count()
  await page.locator('.pool-card').first().click()
  await page.waitForSelector('[aria-label="Player dossier"]', { timeout: 30_000 })
  await page.waitForTimeout(1500) // drawer slide + trend chart
  await shot('06-explorer-drawer.png')
  return `${cards} pool cards, drawer open`
})

// -------------------------------------------------------- 6. zero page errors
currentStep = 'final assertions'
{
  // some ambient noise is tolerable to report but the mission says assert zero
  const ok = pageErrors.length === 0
  record(
    'zero page errors (console error + pageerror)',
    ok,
    ok ? 'none' : `${pageErrors.length} error(s) — see list below`,
  )
  if (!ok) {
    console.log('\n--- PAGE ERRORS CAPTURED ---')
    for (const e of pageErrors) console.log(`[${e.where}] ${e.kind}: ${e.text}`)
  }
}

await browser.close()

console.log('\n===================== BROWSER PASS/FAIL =====================')
let fails = 0
for (const r of results) {
  if (!r.ok) fails++
  console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.name}  ${r.detail}`)
}
console.log('==============================================================')
console.log(`TOTAL: ${results.length - fails}/${results.length} passed`)
process.exit(fails ? 1 : 0)
