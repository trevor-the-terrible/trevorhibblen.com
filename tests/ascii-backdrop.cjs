const assert = require('node:assert/strict');
const path = require('node:path');
const { chromium } = require('playwright');

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium', headless: true });
  try {
    const page = await browser.newPage({ deviceScaleFactor: 2 });
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('DOM.enable');
    await cdp.send('CSS.enable');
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
      window.sparklePeak = 0;
      const fillRect = CanvasRenderingContext2D.prototype.fillRect;
      CanvasRenderingContext2D.prototype.fillRect = function (...args) {
        if (this.canvas.isConnected) window.sparklePeak = Math.max(window.sparklePeak, this.globalAlpha);
        return fillRect.apply(this, args);
      };
      const fillText = CanvasRenderingContext2D.prototype.fillText;
      CanvasRenderingContext2D.prototype.fillText = function (text, ...args) {
        window.renderedGlyphs.add(text);
        const [x, y] = args;
        const previous = window.glyphPositions.at(-1);
        if (window.captureEveryGlyph || !previous || previous.x !== x || previous.y !== y) window.glyphPositions.push({ x, y });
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
        const { root } = await cdp.send('DOM.getDocument');
        const { nodeIds } = await cdp.send('DOM.querySelectorAll', { nodeId: root.nodeId, selector: 'h1, p span' });
        for (const nodeId of nodeIds) {
          const { fonts } = await cdp.send('CSS.getPlatformFontsForNode', { nodeId });
          assert(fonts.length && fonts.every(font => font.isCustomFont), 'regenerate the font subset to cover every greeting character');
        }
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
            fontLoaded: [...document.fonts].some(font => font.family === 'Space Grotesk' && font.status === 'loaded'),
            introLines: document.querySelector('p').offsetHeight / parseFloat(getComputedStyle(document.querySelector('p')).lineHeight),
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
        assert(state.fontLoaded, 'Space Grotesk loads from the bundled font');
        assert.equal(Math.round(state.introLines), viewport.width === 390 ? 2 : 1, 'intro fits the intended desktop and phone lines');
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
        await page.screenshot({
          path: `/tmp/ascii-backdrop-${colorScheme}-${viewport.width}.png`, animations: 'disabled', scale: 'css',
        });
        for (const nextTheme of [colorScheme === 'light' ? 'dark' : 'light', colorScheme]) {
          await page.emulateMedia({ colorScheme: nextTheme });
          await page.waitForFunction(() => rafId !== 0, null, { timeout: 3000 });
          const frame = await page.locator('canvas').evaluate(canvas => canvas.toDataURL());
          await page.waitForFunction(previous => document.querySelector('canvas').toDataURL() !== previous, frame, { timeout: 3000 });
          assert.deepEqual(errors, [], 'theme switching never draws an unloaded image');
        }
        console.log(`${colorScheme} ${viewport.width}px: first and repeat theme switches keep animating: pass`);
        console.log(`${colorScheme} ${viewport.width}px: punctuation, animation, high DPI, no overflow: pass`);
      }
    }
    await page.setViewportSize({ width: 1440, height: 900 });
    const field = await page.evaluate(() => {
      window.captureEveryGlyph = true;
      sync();
      cancelAnimationFrame(rafId);
      const before = window.glyphPositions;
      const rates = [];
      let now = performance.now();
      const edges = new Set();
      let minOuter = 1;
      let maxCenter = 0;
      for (let frame = 0; frame < 1500; frame++) {
        window.dispatchEvent(new PointerEvent('pointermove', {
          clientX: frame % innerWidth, clientY: frame % innerHeight, pointerType: 'mouse',
        }));
        draw(now += 40);
        cancelAnimationFrame(rafId);
        if (frame === 24) {
          window.glyphPositions.forEach(({ x, y }, i) => {
            const dx = before[i].x - innerWidth / 2;
            const dy = before[i].y - innerHeight / 2;
            const radius = Math.hypot(dx, dy);
            const mx = before[i].x - x;
            const my = before[i].y - y;
            if (radius > 150 && Math.abs(mx * dy - my * dx) < 2 * radius) {
              rates.push((mx * dx + my * dy) / (radius * radius));
            }
          });
        }
        for (const point of window.glyphPositions) {
          if (point.x === 0) edges.add('left');
          if (point.x === innerWidth) edges.add('right');
          if (point.y === 0) edges.add('top');
          if (point.y === innerHeight) edges.add('bottom');
        }
        if (frame % 250 === 249) {
          const points = window.glyphPositions;
          const outer = points.filter(p => p.x < innerWidth * 0.2 || p.x > innerWidth * 0.8
            || p.y < innerHeight * 0.2 || p.y > innerHeight * 0.8).length / points.length;
          const center = points.filter(p => Math.abs(p.x / innerWidth - 0.5) < 0.1
            && Math.abs(p.y / innerHeight - 0.5) < 0.1).length / points.length;
          minOuter = Math.min(minOuter, outer);
          maxCenter = Math.max(maxCenter, center);
        }
      }
      window.captureEveryGlyph = false;
      rates.sort((a, b) => a - b);
      return { edges: edges.size, minOuter, maxCenter,
        radial: rates.length / before.length, median: rates[Math.floor(rates.length / 2)] };
    });
    assert(field.radial > 0.8 && field.median > 0.007 && field.median < 0.015,
      'stars recede radially at the reference clip’s typical pace of about 1% per second');
    assert.equal(field.edges, 4, 'stars continually enter from all four viewport edges');
    assert(field.minOuter > 0.5 && field.maxCenter < 0.09, 'the field stays spread out after a minute without a central pileup');
    assert(await page.evaluate(() => window.sparklePeak > 0.2), 'stars produce visible sparkle flashes');
    await page.screenshot({ path: '/tmp/ascii-galaxy-one-minute.png' });
    console.log('Galaxy edge entry and sustained radial motion during mouse movement: pass', field);
    const glow = await page.evaluate(() => {
      // Isolate one dot that doesn't produce ambient rays.
      stars = [{ ...createStar(), x: 0, y: 0, glyph: '.', remaining: 10 }];
      window.dispatchEvent(new Event('blur'));
      const move = (x, pointerType = 'mouse') => window.dispatchEvent(new PointerEvent('pointermove', {
        clientX: x, clientY: innerHeight / 2, pointerType,
      }));
      const frame = () => {
        window.sparklePeak = 0;
        draw(lastDraw + 40);
        cancelAnimationFrame(rafId);
        return window.sparklePeak;
      };
      move(innerWidth / 2, 'touch');
      const touch = frame();
      move(innerWidth / 2);
      const hover = frame();
      document.documentElement.dispatchEvent(new PointerEvent('pointerleave'));
      for (let i = 0; i < 26; i++) frame();
      const trail = frame();
      for (let i = 0; i < 12; i++) frame();
      move(0);
      const far = frame();
      move(innerWidth);
      frame();
      return { touch, hover, trail, far, sweep: frame() };
    });
    assert.equal(glow.touch, 0, 'touch leaves the starfield alone');
    assert(glow.hover > 0.45 && glow.trail > 0 && glow.trail < 0.1 && glow.far === 0,
      'a faint sparkle lingers past one second and clears by 1.6 seconds');
    assert(glow.sweep > 0.45, 'a fast sweep lights stars between pointer events');
    console.log('Local star hover, fading wake, fast sweep and touch: pass');
    await page.setViewportSize({ width: 390, height: 844 });
    await page.emulateMedia({ colorScheme: 'light' });
    await page.mouse.move(25, 420);
    await page.mouse.move(300, 420, { steps: 12 });
    await page.waitForFunction(() => window.glyphDisplacement > 1);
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
    await page.screenshot({ path: '/tmp/ascii-circles-light.png' });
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
