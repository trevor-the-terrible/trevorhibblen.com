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
      window.glyphDisplacement = 0;
      window.glyphPositions = [];
      const clearRect = CanvasRenderingContext2D.prototype.clearRect;
      CanvasRenderingContext2D.prototype.clearRect = function (...args) {
        if (this.canvas.isConnected) { window.glyphDisplacement = 0; window.glyphPositions = []; }
        return clearRect.apply(this, args);
      };
      const fillText = CanvasRenderingContext2D.prototype.fillText;
      CanvasRenderingContext2D.prototype.fillText = function (text, ...args) {
        window.renderedGlyphs.add(text);
        const [x, y] = args;
        const previous = window.glyphPositions.at(-1);
        if (!previous || previous.x !== x || previous.y !== y) window.glyphPositions.push({ x, y });
        const offsetX = Math.abs(x - (Math.round((x - 4.5) / 9) * 9 + 4.5));
        const offsetY = Math.abs(y - (Math.round((y - 7) / 14) * 14 + 7));
        window.glyphDisplacement = Math.max(window.glyphDisplacement, offsetX + offsetY);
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
        await page.evaluate(() => document.fonts.ready);
        assert(await page.locator('link[rel="icon"]').evaluate(async link => {
          const icon = new Image();
          icon.src = link.href;
          await icon.decode();
          return icon.naturalWidth === 16 && icon.naturalHeight === 16;
        }), 'favicon loads as a valid 16px image');
        await page.waitForFunction(() => window.renderedGlyphs.size > 2);
        await page.waitForTimeout(400);
        const state = await page.evaluate(() => {
          const canvas = document.querySelector('canvas');
          const pixels = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
          return {
            glyphs: [...window.renderedGlyphs],
            painted: pixels.some((v, i) => i % 4 === 3 && v > 0),
            foreground: document.querySelectorAll('svg, img').length,
            fontLoaded: [...document.fonts].some(font => font.family === 'Sk-Modernist' && font.status === 'loaded'),
            heading: document.querySelector('h1').textContent,
            introduction: [...document.querySelectorAll('p span')].map(span => span.textContent),
            aligned: [...document.querySelectorAll('p')].every(p => document.querySelector('h1').getBoundingClientRect().left === p.getBoundingClientRect().left) && getComputedStyle(document.querySelector('main')).textAlign === 'left',
            overflow: document.documentElement.scrollWidth > innerWidth || document.documentElement.scrollHeight > innerHeight,
            width: canvas.width,
            before: canvas.toDataURL(),
          };
        });
        assert(state.painted, 'characters are visible');
        assert(state.glyphs.every(glyph => /^[ .,:;=+*%{}]$/.test(glyph)), 'only common JavaScript punctuation');
        assert.equal(state.foreground, 0, 'no old images or SVGs');
        assert(state.fontLoaded, 'Sk-Modernist loads from the bundled font');
        assert.equal(state.heading, 'howdy.');
        assert.deepEqual(state.introduction, ["i'm trevor.", 'this is where i park my name.']);
        assert(state.aligned, 'greeting and introduction share a left edge');
        assert(!state.overflow, 'no viewport overflow');
        assert.equal(state.width, viewport.width * 2, 'crisp high-DPI canvas');
        await page.waitForTimeout(300);
        assert(await page.locator('canvas').evaluate(canvas => canvas.toDataURL()) !== state.before, 'ASCII backdrop animates');
        await page.mouse.move(25, viewport.height / 2);
        await page.mouse.move(viewport.width * 0.8, viewport.height / 2, { steps: 12 });
        await page.waitForFunction(() => window.glyphDisplacement > 1);
        assert(await page.evaluate(() => [...window.renderedGlyphs].every(glyph => /^[ .,:;=+*%{}]$/.test(glyph))), 'interaction keeps the punctuation palette');
        await page.screenshot({ path: `/tmp/ascii-backdrop-${colorScheme}-${viewport.width}.png` });
        for (const nextTheme of [colorScheme === 'light' ? 'dark' : 'light', colorScheme]) {
          await page.emulateMedia({ colorScheme: nextTheme });
          await page.waitForFunction(() => sources[Number(darkMQ.matches)].image?.naturalWidth, null, { timeout: 3000 });
          const frame = await page.locator('canvas').evaluate(canvas => canvas.toDataURL());
          await page.waitForFunction(previous => document.querySelector('canvas').toDataURL() !== previous, frame, { timeout: 3000 });
          assert.deepEqual(errors, [], 'theme switching never draws an unloaded image');
        }
        console.log(`${colorScheme} ${viewport.width}px: first and repeat theme switches keep animating: pass`);
        console.log(`${colorScheme} ${viewport.width}px: punctuation only, animation, mouse reaction, high DPI, no overflow: pass`);
      }
    }
    await page.waitForFunction(() => window.glyphDisplacement < 0.15, null, { timeout: 8000 });
    console.log('Mouse wake settles back to the character grid: pass');
    const spacing = await page.evaluate(() => {
      cancelAnimationFrame(rafId);
      let minX = Infinity;
      let minY = Infinity;
      const columns = Math.ceil(innerWidth / 9);
      const time = performance.now();
      for (let step = 0; step < 96; step++) {
        const angle = step / 24 * Math.PI * 2 * (step < 48 ? 1 : -1);
        window.dispatchEvent(new PointerEvent('pointermove', { clientX: 195 + Math.cos(angle) * 120, clientY: 420 + Math.sin(angle) * 120, pointerType: 'mouse' }));
        draw(time + step * 40);
        cancelAnimationFrame(rafId);
        const positions = window.glyphPositions;
        for (let i = 0; i < positions.length; i++) {
          if (i % columns) minX = Math.min(minX, positions[i].x - positions[i - 1].x);
          if (i >= columns) minY = Math.min(minY, positions[i].y - positions[i - columns].y);
        }
      }
      return { minX, minY };
    });
    await page.screenshot({ path: '/tmp/ascii-circles-dark.png' });
    await page.evaluate(() => sync());
    console.log('Repeated circles: minimum character spacing', spacing);
    assert(spacing.minX >= 7 && spacing.minY >= 12, 'intersecting strokes keep neighboring glyphs apart');
    await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
    await page.waitForFunction(() => rafId === 0);
    const still = await page.locator('canvas').evaluate(canvas => canvas.toDataURL());
    await page.mouse.move(40, 100);
    await page.mouse.move(300, 500, { steps: 10 });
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
    const profile = 'https://www.linkedin.com/in/trevor-hibblen-53b9b3a';
    await page.context().route(profile, route => route.fulfill({ body: 'LinkedIn destination' }));
    for (const selector of ['h1', 'p span:first-child', 'p span:last-child']) {
      const [popup] = await Promise.all([page.waitForEvent('popup'), page.locator(selector).click()]);
      await popup.waitForLoadState();
      assert.equal(popup.url(), profile, 'each text segment opens the LinkedIn profile');
      await popup.close();
    }
    await page.reload();
    await page.keyboard.press('Tab');
    assert(await page.locator('.greeting').evaluate(link => link === document.activeElement && getComputedStyle(link).outlineStyle !== 'none'), 'link has visible keyboard focus');
    const [popup] = await Promise.all([page.waitForEvent('popup'), page.keyboard.press('Enter')]);
    await popup.waitForLoadState();
    assert.equal(popup.url(), profile, 'keyboard activation opens LinkedIn');
    await popup.close();
    console.log('All greeting text links to LinkedIn; keyboard focus and activation: pass');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
