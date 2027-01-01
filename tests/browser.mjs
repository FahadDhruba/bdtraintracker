// Try the built site on phone and desktop sizes. Outside services are blocked,
// so this also checks that the map works without them.
// Run npm run build, then npm run test:browser. Set TEST_SIZE to phone or
// desktop to run one of them.
import assert from 'node:assert/strict'
import { mkdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { chromium } from 'playwright'
import { preview } from 'vite'
import { passportChecks } from './passport.mjs'

const server = await preview({ preview: { host: '127.0.0.1', port: 0, open: false } })
const origin = new URL(server.resolvedUrls.local[0]).origin
const shots = process.env.TEST_SHOTS
if (shots) mkdirSync(shots, { recursive: true })
const phoneSize = { width: 390, height: 844 }

async function exercise(browser, phone) {
  const tag = phone ? 'phone' : 'desktop'
  const page = await browser.newPage({
    viewport: phone ? phoneSize : { width: 1420, height: 920 },
    isMobile: phone,
    hasTouch: phone,
    reducedMotion: 'reduce',
    colorScheme: phone ? 'dark' : 'light',
    // Times must follow Bangladesh, not the device.
    timezoneId: 'America/New_York',
  })
  page.setDefaultTimeout(15000)
  // Read QR codes on a separate page, so the app keeps its own script rules.
  const scanner = await browser.newPage()
  await scanner.addScriptTag({ path: resolve('node_modules/jsqr/dist/jsQR.js') })
  const failures = []
  page.on('pageerror', (e) => failures.push(e.message))
  page.on('response', (r) => {
    if (r.url().startsWith(origin + '/') && r.status() >= 400)
      failures.push(r.status() + ' ' + r.url())
  })
  const outside = new Set()
  await page.route(
    (url) => url.origin !== origin && url.protocol.startsWith('http'),
    (r) => {
      outside.add(new URL(r.request().url()).hostname)
      return r.fulfill({
        status: 503,
        body: 'Blocked in tests',
        headers: { 'access-control-allow-origin': '*' },
      })
    },
  )
  await page.clock.setFixedTime(new Date('2026-12-16T13:00:00+06:00'))
  const loc = (s) => page.locator(s).first()
  const click = (s) => loc(s).click()
  const visible = (s) => loc(s).waitFor({ state: 'visible' })
  const absent = (s) => loc(s).waitFor({ state: 'hidden' })
  const open = (path = '') => page.goto(origin + '/' + path, { waitUntil: 'domcontentloaded' })
  const snap = async (name) => {
    if (shots) await page.screenshot({ path: resolve(shots, tag + '-' + name + '.png') })
  }
  const ready = async () => {
    await visible('.panel')
    await absent('.data-stage')
    await absent('.pocket-progress')
  }
  const step = (name) => console.log(tag, name, 'OK')
  async function scan(selector, expected) {
    await visible(selector)
    const png = await loc(selector).evaluate(async (img) => {
      await img.decode()
      const c = document.createElement('canvas')
      c.width = Math.min(1200, img.naturalWidth)
      c.height = Math.round((c.width * img.naturalHeight) / img.naturalWidth)
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height)
      return c.toDataURL()
    })
    const url = await scanner.evaluate(async (src) => {
      const img = new Image()
      img.src = src
      await img.decode()
      const c = document.createElement('canvas')
      c.width = img.width
      c.height = img.height
      const ctx = c.getContext('2d')
      ctx.drawImage(img, 0, 0)
      return window.jsQR(ctx.getImageData(0, 0, c.width, c.height).data, c.width, c.height)?.data
    }, png)
    assert.equal(url, expected)
  }
  async function card(expected) {
    await scan('.card-preview img', origin + '/' + expected)
    await snap('card')
    await click('dialog [aria-label="Close menu"]')
    await absent('dialog')
  }
  try {
    // Hold the data to see the opening screen.
    let release
    const waiting = new Promise((done) => (release = done))
    await page.route('**/data/snapshot.json', async (r) => {
      await waiting
      await r.continue()
    })
    await open()
    await visible('.boarding')
    await snap('opening')
    release()
    await ready()
    await absent('.boarding')
    assert.equal(await page.title().then((t) => t.includes('BD Rail Map')), true)
    await snap('home')
    step('opening')

    const text = async () => page.locator('body').innerText()
    assert.doesNotMatch(await text(), /Mystery|Stations with delays|Window seat|Check reports/i)
    if (phone) await click('.mini-brand')
    else await click('button:text-is("Credits")')
    await visible('.dialog.about')
    assert.match(await loc('.dialog.about').innerText(), /not an official Bangladesh Railway/i)
    assert.match(await loc('.dialog.about').innerText(), /OpenStreetMap/)
    await snap('about')
    await page.keyboard.press('Escape')
    await absent('dialog')
    step('about')

    await click('.search-btn')
    const input = loc('input[aria-label="Search trains or stations"]')
    await input.fill('চট্টগ্রাম')
    await visible('.search-results :text("Chattogram")')
    await input.fill('Which trains are in Dhaka Division right now?')
    await visible('.answer-detail')
    assert.match(await loc('.answer-detail').innerText(), /Dhaka Division/)
    await snap('question')
    await input.fill('Where is train 717?')
    await visible('.search-results .train-row:has-text("717")')
    await page.keyboard.press('Enter')
    await visible('.train-title')
    step('search')

    // 13:00 in Dhaka: 717 left at 11:15 and is due at Brahmanbaria at 13:11.
    const title = await loc('.panel').innerText()
    assert.match(title, /Joyontika/)
    assert.match(title, /13:1[15]/)
    assert.doesNotMatch(await loc('.dashboard-stats').innerText(), /on time|report/i)
    await visible('.partners b')
    assert.match(await loc('.partners').innerText(), /late on average[^]*TrainKothay/)
    assert.equal(
      await loc('.partners a:has-text("TrainKothai")').getAttribute('href'),
      'https://trainkothai.com/track/717',
    )
    await snap('train')
    // It has only now left its first station. Everything after that moves.
    const stops = loc('.seen select')
    const before = await loc('.next-stop').innerText()
    const names = await stops.locator('option').allInnerTexts()
    await stops.selectOption({ index: 0 })
    assert(await loc('.seen button:has-text("It just arrived")').isDisabled())
    await click('.seen button:has-text("It just left")')
    await visible('.seen p:has-text("You saw it leave")')
    assert.match(await loc('.seen p').innerText(), /at 13:00 · \+105m/)
    assert.notEqual(await loc('.next-stop').innerText(), before)
    assert(names.length > 3)
    await visible('.report:has-text("Estimated from your report")')
    await visible('.runtime.confirmed')
    await snap('seen')
    await open('?train=717&date=2026-12-16')
    await ready()
    await visible('.seen p:has-text("You saw it leave")')
    await click('.seen button:has-text("Undo")')
    await absent('.seen p')
    assert.equal(await loc('.next-stop').innerText(), before)
    step('report a train')
    await click('[aria-label="Save"]')
    await visible('[aria-label="Remove from Saved"]')
    await click('[aria-label="Share"]')
    await card('?train=717&date=2026-12-16')
    step('train and share card')

    await open('?station=DHA')
    await ready()
    await visible('.station-head')
    assert.match(await loc('.enamel').innerText(), /ঢাকা/)
    await click('.board-types button:has-text("Departures")')
    await visible('.departure')
    await snap('station')
    await click('.departure')
    await visible('.train-title')
    await open()
    await ready()
    await click('.main-tabs button:has-text("Saved")')
    await visible('.train-row:has-text("717")')
    step('station and saved trains')

    // A shared link must work before the full timetable arrives.
    let national
    const slow = new Promise((done) => (national = done))
    await page.route('**/data/map/**', async (r) => {
      await slow
      await r.continue()
    })
    await open('?train=793')
    await visible('.train-title')
    assert.match(await loc('.panel').innerText(), /Panchagarh/)
    national()
    await ready()
    await page.unroute('**/data/map/**')
    step('shared link')

    await passportChecks({
      page,
      open,
      click,
      loc,
      visible,
      snap,
      phone,
      origin,
      async checkTicket(image, link, name, url) {
        await scan(image, url)
        const [download] = await Promise.all([page.waitForEvent('download'), click(link)])
        assert.equal(download.suggestedFilename(), name)
        const bytes = readFileSync(await download.path())
        assert.equal(bytes.toString('latin1', 1, 4), 'PNG')
      },
    })
    step('Rail Passport')

    await open('404.html')
    await visible('h1')
    await snap('lost')
    step('404')
    assert.deepEqual(failures, [])
    for (const host of outside)
      assert(['tiles.openfreemap.org', 's3.amazonaws.com'].includes(host), 'request to ' + host)
  } catch (error) {
    await snap('failure')
    console.error(tag, failures, (await page.locator('body').innerText()).slice(0, 500))
    throw error
  } finally {
    await scanner.close()
    await page.close()
  }
}

const path = process.env.CHROME_PATH
const browser = await chromium.launch({
  ...(path ? { executablePath: path } : { channel: process.env.CHROME_CHANNEL || 'chrome' }),
  args: ['--enable-unsafe-swiftshader'],
})
try {
  for (const size of ['phone', 'desktop'])
    if ((process.env.TEST_SIZE || size) === size) await exercise(browser, size === 'phone')
} finally {
  await browser.close()
  await server.close()
}
