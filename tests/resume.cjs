const assert = require('node:assert/strict');
const path = require('node:path');
const { chromium } = require('playwright');

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium', headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
    await page.clock.setFixedTime(new Date('2027-01-15T12:00:00Z'));
    const errors = [];
    const requests = [];
    const portraits = () => requests.filter(name => name.startsWith('portrait-'));
    page.on('pageerror', error => errors.push(error.message));
    await page.route('http://resume.test/**', route => {
      const filename = path.basename(new URL(route.request().url()).pathname) || 'index.html';
      requests.push(filename);
      return route.fulfill({ path: path.join(__dirname, '..', 'site', filename) });
    });
    await page.goto('http://resume.test/');
    assert(!requests.includes('resume.html') && !portraits().length, 'home does not fetch the résumé or portrait');
    await page.getByRole('link', { name: 'resume' }).click();
    assert.equal(page.url(), 'http://resume.test/resume.html');
    const scene = page.locator('header pre:visible');
    const portrait = page.locator('.portrait');
    assert(await page.locator('.ramen').isVisible());
    assert.deepEqual(portraits(), [], 'mobile skips the desktop artwork');
    await page.setViewportSize({ width: 1366, height: 768 });
    for (const [step, colorScheme] of ['light', 'dark', 'light'].entries()) {
      await page.emulateMedia({ colorScheme });
      await portrait.locator(`#portrait-${colorScheme}`).filter({ hasText: /\S/ }).waitFor();
      if (step === 0) assert.deepEqual(portraits(), ['portrait-light.gz'], 'only the current theme loads');
      const colors = await page.evaluate(() => [
        getComputedStyle(document.querySelector('.path b')).color,
        getComputedStyle(document.querySelector('h1'), '::after').backgroundColor,
        getComputedStyle(document.querySelector('.menu h2')).color,
      ]);
      assert(colors.every(color => color === colors[2]), 'prompt and cursor match section headings');
      const drawing = await portrait.innerText();
      const lines = drawing.split('\n');
      assert.equal(lines.length, 63);
      assert.equal(Math.max(...lines.map(line => line.length)), 190);
      assert.match(drawing, /^[\x20-\x7e\n]+$/, 'the portrait uses printable ASCII');
    }
    assert.deepEqual(portraits(), ['portrait-light.gz', 'portrait-dark.gz'], 'each theme loads once');
    assert.equal(await page.locator('header :is(svg, img, canvas)').count(), 0);
    assert.equal(await page.evaluate(() => document.getAnimations().length), 0, 'reduced motion keeps the header still');

    const company = page.getByRole('article').locator('h2');
    const employers = ['Firmapp', 'Titus', 'KPA', 'US Fleet Tracking', 'MTM Recognition'];
    for (const name of employers) {
      assert.equal(await company.textContent(), name);
      await page.keyboard.press('ArrowDown');
    }
    const rows = page.getByRole('row').filter({ has: page.getByRole('cell') });
    const skill = name => rows.filter({ has: page.getByRole('cell', { name, exact: true }) });
    const duration = name => skill(name).getByRole('cell').last().innerText();
    for (const name of ['Claude Code', 'Codex', 'Feature flags']) {
      assert.deepEqual(await skill(name).getByRole('button').allTextContents(), ['Firmapp', 'Titus']);
      assert.equal(await duration(name), '1 yr 1 mo');
    }
    assert.equal(await duration('Lexical'), '8 mos');
    assert.equal(await duration('Playwright'), '5 mos');
    assert.equal(await duration('Code review'), '8 yrs');
    assert.equal(await duration('Node.js'), '18 yrs 11 mos', 'count shared employment months once and exclude gaps');
    const allSkills = await rows.count();
    let count = 0;
    for (const category of ['Technologies', 'Techniques']) {
      await page.keyboard.press('ArrowDown');
      assert(await page.getByRole('heading', { name: category, exact: true }).isVisible());
      assert(await rows.count() > 0);
      count += await rows.count();
    }
    assert.equal(count, allSkills, 'each skill appears in one category');

    await page.keyboard.press('1');
    assert.equal(await company.textContent(), 'MTM Recognition');
    await page.getByRole('button', { name: 'Node.js', exact: true }).click();
    const node = skill('Node.js');
    assert.deepEqual(await node.getByRole('button').allTextContents(), employers);
    await node.getByRole('button', { name: 'Titus' }).click();
    assert.equal(await company.textContent(), 'Titus');
    await page.keyboard.press('/');
    const search = page.getByRole('searchbox');
    assert(await search.evaluate(field => field === document.activeElement));
    await page.keyboard.type('  leXiCal ');
    assert.equal(await rows.count(), 1);
    await page.keyboard.press('ArrowDown');
    assert.equal(await page.locator(':focus').textContent(), 'Titus');
    await page.keyboard.press('Enter');
    assert.equal(await company.textContent(), 'Titus');
    await page.keyboard.press('2');
    await search.fill('firmapp');
    assert.equal(await rows.filter({ hasNotText: 'Firmapp' }).count(), 0);
    assert(await rows.count() > 0);
    await search.fill('missing-skill');
    assert(await page.getByText('No matches.', { exact: false }).isVisible());
    await page.keyboard.press('Escape');
    assert.equal(await rows.count(), allSkills);
    await page.keyboard.press('Escape');
    assert.equal(await company.textContent(), 'Titus');
    console.log('Separate page, role navigation, skill durations, links, filters and shortcuts: pass');

    await page.emulateMedia({ colorScheme: 'dark' });
    await page.setViewportSize({ width: 320, height: 568 });
    assert(await portrait.isHidden(), 'mobile hides the portrait');
    assert(await page.locator('.ramen').isVisible(), 'mobile shows the ramen bowl');
    assert.match(await scene.textContent(), /^[\x20-\x7e\n]+$/, 'the bowl uses printable ASCII');
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    assert(await scene.evaluate(art => art.getAnimations({ subtree: true }).length > 0), 'steam rises on mobile');
    await page.getByRole('button', { name: 'Change data capture' }).click();
    assert(await page.getByRole('table').evaluate(table => table.scrollWidth <= table.parentElement.clientWidth),
      'skill, employer and duration columns fit on a phone');
    await page.getByRole('row', { name: /Change data capture/ }).getByRole('button').click();
    assert.equal(await company.textContent(), 'Titus');
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.emulateMedia({ media: 'print' });
    assert.equal(await scene.count(), 0);
    assert.deepEqual(await company.allTextContents(), employers);
    await page.emulateMedia({ media: 'screen' });
    await page.getByRole('link', { name: 'home' }).click();
    assert.equal(page.url(), 'http://resume.test/');
    assert(await page.getByRole('heading', { name: 'howdy.' }).isVisible());
    await page.route('**/portrait-*.gz', route => route.fulfill({ status: 404 }));
    await page.setViewportSize({ width: 1366, height: 768 });
    await page.getByRole('link', { name: 'resume' }).click();
    await page.locator('.ramen').waitFor();
    assert(await portrait.isHidden(), 'the bowl replaces a missing desktop portrait');
    assert.equal(await company.textContent(), 'Firmapp');
    assert.deepEqual(errors, []);
    console.log('Narrow screen, dark theme, print view and return home: pass');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
