// Does the built game actually work? Drives the production build (`vite preview` over dist/)
// in headless Chromium and plays it:
//
//   1. desktop 1280×720 with the keyboard — title, hops, menus by keyboard, a run to its nap;
//   2. phone 390×844 with touch — taps and swipes, the arrow pad;
//   3. inside an iframe carrying the site's exact /play/[id] sandbox;
//   4. with every string blanked (?blank=1), proving the wordless claim (§11).
//
// Fails on any console error or page error (SHIP-CHECKLIST §2), and on a canvas that is one
// flat colour. Every wait is a deadline with polling, never a fixed sleep. Screenshots land in
// shots/ (gitignored).
//
//   npm run build && npm run smoke
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';

const root = new URL('..', import.meta.url).pathname;
const port = 4700 + (process.pid % 200);
const base = `http://localhost:${port}/`;
const shots = `${root}shots/`;
mkdirSync(shots, { recursive: true });

const failures = [];
const fail = (m) => {
  failures.push(m);
  console.error(`FAIL: ${m}`);
};
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

/** Poll `fn` until it returns truthy or the deadline passes. */
async function until(fn, ms, label) {
  const end = Date.now() + ms;
  let last;
  while (Date.now() < end) {
    try {
      last = await fn();
      if (last) return last;
    } catch (e) {
      last = e;
    }
    await pause(50);
  }
  throw new Error(`timed out waiting for ${label} (last: ${last})`);
}

const server = spawn(process.execPath, [`${root}node_modules/vite/bin/vite.js`, 'preview', '--port', String(port), '--strictPort'], {
  cwd: root,
  stdio: ['ignore', 'pipe', 'pipe'],
});
const browser = await chromium.launch({
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'],
});
const cleanup = async () => {
  try { await browser.close(); } catch {}
  try { server.kill('SIGKILL'); } catch {}
};

try {
  await until(async () => (await fetch(base)).ok, 20000, 'vite preview');

  function watch(page, tag) {
    page.on('console', (m) => {
      if (m.type() === 'error') fail(`[${tag}] console error: ${m.text()}`);
    });
    page.on('pageerror', (e) => fail(`[${tag}] page error: ${e.message}`));
    page.on('requestfailed', (r) => fail(`[${tag}] request failed: ${r.url()}`));
    page.on('request', (r) => {
      if (!r.url().startsWith(base) && !r.url().startsWith('data:') && !r.url().startsWith('blob:')) {
        fail(`[${tag}] external request: ${r.url()}`);
      }
    });
  }

  /** Standard deviation of a screenshot's luminance — 0 means one flat colour. */
  async function spread(page, buf) {
    const url = `data:image/png;base64,${buf.toString('base64')}`;
    return page.evaluate(async (src) => {
      const img = new Image();
      img.src = src;
      await img.decode();
      const c = document.createElement('canvas');
      c.width = 160;
      c.height = 90;
      const g = c.getContext('2d');
      g.drawImage(img, 0, 0, 160, 90);
      const d = g.getImageData(0, 0, 160, 90).data;
      let s = 0, s2 = 0, n = 0;
      for (let i = 0; i < d.length; i += 4) {
        const l = 0.3 * d[i] + 0.59 * d[i + 1] + 0.11 * d[i + 2];
        s += l; s2 += l * l; n++;
      }
      return Math.sqrt(s2 / n - (s / n) ** 2);
    }, url);
  }

  /** Wait for CSS entrance animations to finish so a screenshot shows the settled card. */
  async function settled(page, sel) {
    await until(() => page.locator(sel).isVisible(), 3000, sel);
    await until(() => page.evaluate((q) => document.querySelector(q).getAnimations({ subtree: true }).filter((a) => a.playState === 'running' && a.effect?.getTiming().iterations !== Infinity).length === 0, sel), 3000, `${sel} settled`);
  }

  const state = (frame) => frame.evaluate(() => {
    const s = window.__hedgehop;
    return s ? { phase: s.phase, row: s.row, furthest: s.furthest, mode: s.mode, curls: s.curls, moves: s.moves } : null;
  });

  async function painted(page, frame, tag) {
    await until(() => state(frame), 15000, `${tag}: game state`);
    const v = await until(async () => {
      const sd = await spread(page, await page.screenshot());
      return sd > 12 ? sd : 0;
    }, 15000, `${tag}: a painted canvas`);
    console.log(`[${tag}] canvas painted, luminance spread ${v.toFixed(1)}`);
  }

  // ---- 1. desktop, keyboard ----------------------------------------------------------
  {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const page = await ctx.newPage();
    watch(page, 'desktop');
    await page.goto(`${base}?seed=4242`);
    await painted(page, page, 'desktop');
    await page.screenshot({ path: `${shots}desktop-title.png` });

    for (let i = 0; i < 4; i++) {
      await page.keyboard.press('ArrowUp');
      await until(async () => {
        const st = await state(page);
        return st.furthest === i + 1 && st.mode === 'idle';
      }, 3000, `keyboard hop ${i + 1}`);
    }
    let s = await state(page);
    if (s.phase !== 'play' || s.furthest < 4) fail(`desktop: 4 hops should reach row 4 in play, got ${JSON.stringify(s)}`);
    else console.log(`[desktop] keyboard hops reached row ${s.furthest}`);
    await page.keyboard.press('ArrowLeft');
    await until(async () => (await state(page)).mode === 'hop', 3000, 'side hop starts');
    await until(async () => (await state(page)).mode === 'idle', 3000, 'side hop lands');
    await page.screenshot({ path: `${shots}desktop-play.png` });

    // Menus by keyboard: P opens pause, arrows move focus, Enter opens Settings, Esc backs out.
    await page.keyboard.press('KeyP');
    await until(() => page.locator('.card-pause').isVisible(), 3000, 'pause card');
    await settled(page, '.card-pause');
    await page.screenshot({ path: `${shots}desktop-pause.png` });
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await until(() => page.locator('.card-settings').isVisible(), 3000, 'settings card');
    await page.keyboard.press('Enter'); // toggles the focused switch (sound)
    await settled(page, '.card-settings');
    await page.screenshot({ path: `${shots}desktop-settings.png` });
    await page.keyboard.press('Enter'); // and back on
    await page.keyboard.press('Escape');
    await until(() => page.locator('.card-pause').isVisible(), 3000, 'back to pause');
    await page.keyboard.press('Escape');
    await until(async () => (await state(page)).phase === 'play', 3000, 'resume');
    console.log('[desktop] pause → settings → back → resume by keyboard');

    // Play on with the keyboard until the run ends in a nap (straight up, no waiting).
    await until(async () => {
      const st = await state(page);
      if (st.phase === 'over') return true;
      await page.keyboard.press('ArrowUp');
      return false;
    }, 120000, 'a run to end');
    await until(() => page.locator('.card-end').isVisible(), 5000, 'end card');
    s = await state(page);
    console.log(`[desktop] run ended in a nap at row ${s.furthest}`);
    await settled(page, '.card-end');
    await page.screenshot({ path: `${shots}desktop-end.png` });
    const focused = await page.evaluate(() => document.activeElement?.className ?? '');
    if (!focused.includes('primary')) fail(`desktop: Again should have focus on the end card, had "${focused}"`);
    await page.keyboard.press('Enter');
    await until(async () => {
      const st = await state(page);
      return st.phase === 'play' && st.furthest === 0;
    }, 1000, 'Again restarts at row 0 in under a second');
    console.log('[desktop] Again restarted at row 0');

    // Looks menu from the title (via Home).
    await page.keyboard.press('KeyP');
    await until(() => page.locator('.card-pause').isVisible(), 3000, 'pause card');
    await page.locator('.card-pause button').nth(3).click();
    await until(async () => (await state(page)).phase === 'title', 3000, 'home');
    await page.locator('.title .tl').click();
    await until(() => page.locator('.card-looks').isVisible(), 3000, 'looks card');
    await settled(page, '.card-looks');
    await page.screenshot({ path: `${shots}desktop-looks.png` });
    await page.keyboard.press('Escape');
    await ctx.close();
  }

  // ---- 2. phone, touch ---------------------------------------------------------------
  {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
    const page = await ctx.newPage();
    watch(page, 'phone');
    await page.goto(`${base}?seed=777`);
    await painted(page, page, 'phone');
    await page.screenshot({ path: `${shots}phone-title.png` });
    for (let i = 0; i < 3; i++) {
      await page.touchscreen.tap(195, 600);
      await until(async () => (await state(page)).furthest === i + 1 && (await state(page)).mode === 'idle', 3000, `tap hop ${i + 1}`);
    }
    console.log('[phone] three taps, three rows');
    const cdp = await ctx.newCDPSession(page);
    const swipe = async (dx, dy) => {
      const p0 = { x: 195, y: 560 };
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [p0] });
      for (let k = 1; k <= 5; k++) {
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: p0.x + (dx * k) / 5, y: p0.y + (dy * k) / 5 }] });
      }
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    };
    const before = await state(page);
    await swipe(-60, 0);
    await until(async () => (await state(page)).mode === 'idle', 3000, 'swipe left');
    await swipe(0, -60);
    await until(async () => (await state(page)).furthest === before.furthest + 1, 3000, 'swipe up hops forward');
    console.log('[phone] swipes left and up both hop');
    await until(async () => (await state(page)).mode === 'idle', 3000, 'settle');
    await page.screenshot({ path: `${shots}phone-play.png` });

    // Pause button (a corner, not a hop), then the arrow pad on.
    const f0 = (await state(page)).furthest;
    await page.locator('.hud-right .round').nth(1).tap();
    await until(() => page.locator('.card-pause').isVisible(), 3000, 'pause by tap');
    if ((await state(page)).furthest !== f0) fail('phone: tapping pause must not hop');
    await page.locator('.card-pause button').nth(2).tap();
    await until(() => page.locator('.card-settings').isVisible(), 3000, 'settings');
    await page.locator('.card-settings button').nth(2).tap(); // arrow buttons on
    await settled(page, '.card-settings');
    await page.screenshot({ path: `${shots}phone-settings.png` });
    await page.locator('.card-settings .back').tap();
    await page.locator('.card-pause button').nth(0).tap();
    await until(async () => (await state(page)).phase === 'play', 3000, 'resume');
    await until(() => page.locator('.pad').isVisible(), 3000, 'arrow pad');
    await until(async () => (await state(page)).mode === 'idle', 5000, 'idle before the pad');
    const m1 = (await state(page)).moves;
    await page.locator('.padbtn.u').tap();
    // A hop or a nose-bump both prove the button reached the sim (a tree may stand ahead).
    await until(async () => (await state(page)).moves === m1 + 1, 3000, 'arrow pad hop');
    console.log('[phone] arrow pad hops');
    await until(async () => (await state(page)).mode === 'idle', 3000, 'settle');
    await page.screenshot({ path: `${shots}phone-pad.png` });
    // Turn the pad back off so the setting does not leak (contexts are fresh anyway).
    await ctx.close();
  }

  // ---- 3. inside the site's sandboxed iframe ------------------------------------------
  {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const page = await ctx.newPage();
    watch(page, 'iframe');
    await page.route('**/__host.html', (r) =>
      r.fulfill({
        contentType: 'text/html',
        body: `<!doctype html><body style="margin:0;background:#222"><iframe id="g" src="${base}?seed=99" style="border:0;width:1280px;height:720px"
          sandbox="allow-scripts allow-same-origin allow-popups allow-forms allow-modals" allow="fullscreen; autoplay; gamepad"></iframe></body>`,
      }),
    );
    await page.goto(`${base}__host.html`);
    const frame = await until(() => page.frame({ url: (u) => u.href.includes('seed=99') }), 10000, 'game frame');
    await painted(page, frame, 'iframe');
    await page.locator('#g').click({ position: { x: 640, y: 500 } });
    await until(async () => (await state(frame)).furthest >= 1, 3000, 'click hops in the frame');
    await until(async () => (await state(frame)).mode === 'idle', 3000, 'settle');
    await frame.locator('.touch').focus();
    await page.keyboard.press('ArrowUp');
    await until(async () => (await state(frame)).furthest >= 2, 3000, 'keyboard hops in the frame');
    const stored = await frame.evaluate(() => localStorage.getItem('hedgehop:save'));
    if (!stored) fail('iframe: best was not saved to localStorage');
    console.log(`[iframe] boots and plays inside the /play sandbox; save = ${stored}`);
    await page.screenshot({ path: `${shots}iframe.png` });
    await ctx.close();
  }

  // ---- 4. every string blanked ------------------------------------------------------
  {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const page = await ctx.newPage();
    watch(page, 'blank');
    await page.goto(`${base}?blank=1&seed=5`);
    await painted(page, page, 'blank');
    for (let i = 0; i < 3; i++) {
      await page.keyboard.press('Space');
      await until(async () => (await state(page)).mode === 'idle' && (await state(page)).furthest === i + 1, 3000, 'blank hop');
    }
    const words = await page.evaluate(() => document.querySelector('.hud')?.textContent?.replace(/[0-9\s]/g, '') ?? '');
    if (words) fail(`blank: the HUD should hold no words, found "${words}"`);
    console.log('[blank] plays with every string blanked; HUD has no words');
    await ctx.close();
  }
} catch (e) {
  fail(e.message);
} finally {
  await cleanup();
}

if (failures.length) {
  console.error(`\nsmoke: ${failures.length} failure(s)`);
  process.exit(1);
}
console.log(`\nsmoke: all checks passed — screenshots in ${shots}`);
