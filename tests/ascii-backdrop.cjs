const assert = require('node:assert/strict');
const path = require('node:path');
const { chromium } = require('playwright');

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium', headless: true });
  try {
    const page = await browser.newPage({ deviceScaleFactor: 2 });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.addInitScript(() => {
      window.renderedGlyphs = new Set();
      const fillText = CanvasRenderingContext2D.prototype.fillText;
      CanvasRenderingContext2D.prototype.fillText = function (text, ...args) {
        window.renderedGlyphs.add(text);
        return fillText.call(this, text, ...args);
      };
    });
    await page.route('http://ascii.test/**', async route => {
      const filename = path.basename(new URL(route.request().url()).pathname) || 'index.html';
      await route.fulfill({ path: path.join(__dirname, '..', 'site', filename) });
    });
    for (const colorScheme of ['light', 'dark']) {
      for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
        await page.setViewportSize(viewport);
        await page.emulateMedia({ colorScheme, reducedMotion: 'no-preference' });
        await page.goto('http://ascii.test/');
        await page.waitForFunction(() => window.renderedGlyphs.size > 2);
        await page.waitForTimeout(400);
        const state = await page.evaluate(() => {
          const canvas = document.querySelector('canvas');
          const pixels = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
          return {
            glyphs: [...window.renderedGlyphs],
            painted: pixels.some((v, i) => i % 4 === 3 && v > 0),
            foreground: document.querySelectorAll('svg, h1, a, img, p').length,
            overflow: document.documentElement.scrollWidth > innerWidth || document.documentElement.scrollHeight > innerHeight,
            width: canvas.width,
            before: canvas.toDataURL(),
          };
        });
        assert(state.painted, 'characters are visible');
        assert(state.glyphs.every(glyph => /^[ .,:;=+*%{}]$/.test(glyph)), 'only common JavaScript punctuation');
        assert.equal(state.foreground, 0, 'no foreground text, images, links, or SVGs');
        assert(!state.overflow, 'no viewport overflow');
        assert.equal(state.width, viewport.width * 2, 'crisp high-DPI canvas');
        await page.waitForTimeout(300);
        assert(await page.locator('canvas').evaluate(canvas => canvas.toDataURL()) !== state.before, 'ASCII backdrop animates');
        await page.screenshot({ path: `/tmp/ascii-backdrop-${colorScheme}-${viewport.width}.png` });
        console.log(`${colorScheme} ${viewport.width}px: punctuation only, animation, high DPI, no overflow: pass`);
      }
    }
    await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
    await page.waitForFunction(() => rafId === 0);
    const still = await page.locator('canvas').evaluate(canvas => canvas.toDataURL());
    await page.waitForTimeout(300);
    assert(await page.locator('canvas').evaluate(canvas => canvas.toDataURL()) === still, 'reduced motion keeps a still ASCII frame');
    await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' });
    await page.waitForFunction(previous => document.querySelector('canvas').toDataURL() !== previous, still);
    assert(await page.locator('canvas').evaluate(canvas => canvas.toDataURL()) !== still, 'live theme switch redraws');
    await page.route('**/*.avif?*', route => route.abort());
    await page.reload();
    await page.waitForTimeout(300);
    assert.deepEqual(errors, [], 'no JavaScript errors, including a missing source image');
    assert.equal(await page.locator('body').evaluate(body => getComputedStyle(body).backgroundColor), 'rgb(240, 235, 246)', 'missing image retains theme fallback');
    console.log('Reduced motion, live theme switch, missing-image fallback: pass');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
