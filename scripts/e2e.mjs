#!/usr/bin/env node
// Real-browser run of the PingAir Airlines web UI against the real server, which serves the UI itself (server/src/index.js).
//
//   npm run build          (once; the server serves web/dist)
//   npm run e2e            starts three lab instances on E2E_PORT, +1, +2 (default 7860, any port in 7800-7997), drives them in Chromium, stops them
//   E2E_SHOTS=/some/dir    where screenshots go (default .data/e2e-screenshots, git-ignored)
//
// Rewritten for PingAir Airlines (2026-11-27): the script this replaced was inherited from the customer lab (its use-case ids, its Run/Result controls, its
// pages) and had never passed here. This one drives the chat-first UI as it is: the Chat page, the Agent detail page with the collapsed-by-default setup
// sidebar (the shared Rail) and the evidence column (Sequence and Movie reel), run history, the diagram, the talk track, the hosted build, and full Real
// against the fakes (sign-in through the modal, a Real run, a gateway DENY, back to Mock).
//
// Uses the Chromium the installed Playwright resolves (`npx playwright install chromium` if it is missing). No real tenant, no SE and no outbound request:
// every instance is on loopback, the fakes are on loopback, and any request to another origin fails the run. Exit 0 only when every check passes.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

// Mirror TopologyView's disclosed short Console captions without importing JSX into this plain Node driver.
const captionOf = (hop) => ({ prompt: 'Ask', 'poppy-discovery': 'Discover', par: 'Push', 'redirect-sign-in': 'Sign in', 'code-exchange': 'Token', 'poppy-session-call': 'Signed call', 'agent-reply': 'Answer' }[hop.kind] || hop.title);
import { AGENT_CLIENT_SECRET, CLIENT_SECRET, DEMO_PASSWORD, DEMO_USERNAME, FAKE_TOKEN, USER_CLIENT_SECRET, fullSettingsFor, settingsFor, startFakePingOne } from '../server/test/fakePingone.js';
import { REAL_KEYS } from '../server/src/settings.js';
import { startFakeGateway } from '../server/test/fakeGateway.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const shots = process.env.E2E_SHOTS || path.join(root, '.data', 'e2e-screenshots');
const sleep = (ms) => new Promise((r) => { setTimeout(r, ms); });
let failures = 0; let checks = 0;
const check = (ok, what) => { checks += 1; console.log(`${ok ? 'PASS' : 'FAIL'}  ${what}`); if (!ok) failures += 1; };

const port = Number(process.env.E2E_PORT) || 7860;
if (port < 7800 || port + 2 > 7999) { console.error('E2E_PORT must leave room for three ports inside 7800-7999 (the lab port range)'); process.exit(2); }
const base = `http://127.0.0.1:${port}`;
const hostedBase = `http://127.0.0.1:${port + 1}`;
const fullBase = `http://127.0.0.1:${port + 2}`;
if (!fs.existsSync(path.join(root, 'web', 'dist', 'index.html'))) { console.error('Run `npm run build` first.'); process.exit(2); }

// A port already held (a leftover server, another checkout's e2e) would answer the health checks and the run would test the wrong lab: refuse it.
const portFree = (p) => new Promise((resolve) => {
  const s = net.createServer(); s.once('error', () => resolve(false)); s.once('listening', () => s.close(() => resolve(true))); s.listen(p, '127.0.0.1');
});
for (let i = 0; i < 3; i++) if (!(await portFree(port + i))) { console.error(`Port ${port + i} is already in use. Find it with: lsof -nP -iTCP:${port + i} -sTCP:LISTEN . Stop it, or pick another E2E_PORT.`); process.exit(2); }

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ma-e2e-'));
const noEnvFile = path.join(tmp, 'none.env'); fs.writeFileSync(noEnvFile, '', { mode: 0o600 });   // no PingOne settings: Real is disabled by the missing settings alone
const servers = [];
async function startLab(p, env) {
  const child = spawn(process.execPath, ['server/src/index.js'], { cwd: root, env, stdio: 'inherit' });
  servers.push(child);
  for (let i = 0; i < 160; i++) { try { if ((await fetch(`http://127.0.0.1:${p}/api/health`)).ok) return child; } catch { await sleep(250); } }
  throw new Error(`the lab on ${p} did not start`);
}
const cleanEnv = (extra) => { const e = { ...process.env, ALLOW_MOCK_SIGNIN: '1', ...extra }; for (const k of ['CALAB_BIND', 'MA_ALLOW_LIVE', 'MA_LAB_MODE', 'IDP', 'MA_LIVE_FROM_ENV', 'MA_LIVE_TEST_BASE', 'MA_BRAIN_URL', ...REAL_KEYS]) if (!(k in extra)) delete e[k]; return e; };

// Full Real runs against a fake PingOne (pi.flow, flows API, code, client credentials, token exchange with act) and a fake Agent Gateway (MCP), both on loopback.
const fullP1 = await startFakePingOne();
const fullGw = await startFakeGateway({ isDelegated: (tok) => fullP1.issued.delegated.has(tok) });
const fullFile = path.join(tmp, 'full.env');
fs.writeFileSync(fullFile, `${Object.entries({ ...settingsFor(), ...fullSettingsFor(fullGw.url) }).map(([k, v]) => `${k}=${v}`).join('\n')}\n`, { mode: 0o600 });

let browser;
try {
  await startLab(port, cleanEnv({ PORT: String(port), MA_ENV_FILE: noEnvFile }));
  await startLab(port + 1, cleanEnv({ PORT: String(port + 1), MA_DEPLOY_MODE: 'hosted', MA_LAB_MODE: 'mock', IDP: 'mock' }));
  await startLab(port + 2, cleanEnv({ PORT: String(port + 2), MA_ENV_FILE: fullFile, MA_LIVE_TEST_BASE: fullP1.base }));
  fs.mkdirSync(shots, { recursive: true });
  const runtimeOf = async (b) => (await (await fetch(`${b}/api/health`)).json()).runtime;
  check((await runtimeOf(base)) === 'offline', 'health: the mock instance reports runtime offline');

  browser = await chromium.launch({ executablePath: process.env.E2E_CHROMIUM || undefined });
  const VIEWPORTS = [[1600, 900, 'desktop'], [375, 800, 'phone']];

  // A page with the watchers every block needs: requests to another origin, page errors, console errors (the deliberate 403/409/501 refusals excepted).
  // The Real-or-mock modal covers the page on a fresh session, so a context starts with it dismissed for both modes unless the block tests the modal itself.
  async function open(origin, { width, height, scheme, predismiss = true }) {
    const ctx = await browser.newContext({ viewport: { width, height }, colorScheme: scheme });
    if (predismiss) await ctx.addInitScript(() => { try { sessionStorage.setItem('ma-mode-seen-mock', '1'); sessionStorage.setItem('ma-mode-seen-real', '1'); } catch { /* blocked */ } });
    const page = await ctx.newPage();
    const seen = { external: [], errors: [] };
    page.on('request', (r) => { if (!r.url().startsWith(origin) && !/^(data|blob):/.test(r.url())) seen.external.push(r.url()); });
    page.on('pageerror', (e) => seen.errors.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error' && !/status of (403|409|501)/.test(m.text())) seen.errors.push(m.text()); });
    await page.goto(`${origin}/`);
    await page.getByTestId('mode-real').waitFor({ state: 'attached' });
    return { ctx, page, seen, t: (id) => page.getByTestId(id), overflow: () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth) };
  }
  // The chat's "what to type" prompt picker runs one scene; its answer lands in the conversation as a new turn (counted, so a reload or an earlier run cannot confuse it).
  const say = async (t, page, id) => {
    const before = await page.getByTestId('turn-answer').count();
    const answer = page.waitForResponse((r) => r.url() === `${new URL(page.url()).origin}/api/run/${id}` && r.request().method() === 'POST', { timeout: 30000 });
    await t('wtt-select').selectOption(id);
    const body = await (await answer).json();
    await page.waitForFunction((n) => document.querySelectorAll('[data-testid="turn-answer"]').length > n, before, { timeout: 30000 });
    return body;
  };
  const lastAnswer = (page) => page.getByTestId('turn-answer').last().innerText();
  const topologyOf = (page) => page.locator('[data-testid="console-diagram-canvas"] .react-flow__edge');
  const passportsOf = (passport) => passport.locator('[data-testid="dk-passport-sent"], [data-testid="dk-passport-received"]');
  const inspectRunTopology = async (page, tag, body, label) => {
    const run = body?.run;
    check(Array.isArray(run?.hops), `${tag}: ${label} captured the actual run record`);
    if (!Array.isArray(run?.hops)) return;
    await page.waitForFunction(() => ['complete', 'refused', 'held'].includes(document.querySelector('[data-testid="console-progress-status"]')?.getAttribute('data-state')), null, { timeout: 30000 });
    const hops = run.hops.filter((h) => h.verdict !== 'skip' && h.from && h.to && h.from !== h.to);
    const edges = topologyOf(page);
    await page.waitForFunction((n) => document.querySelectorAll('[data-testid="console-diagram-canvas"] .react-flow__edge[data-id^="h"]').length === n, hops.length);
    const pairs = await edges.evaluateAll((all) => all.map((edge) => {
      const [, source, target] = /^Edge from (.*?) to (.*?)$/.exec(edge.getAttribute('aria-label'));
      return { id: edge.getAttribute('data-id'), source, target };
    }));
    const expectedPairs = hops.map((h) => ({ id: `h${h.n}`, source: h.from, target: h.to }));
    check(JSON.stringify(pairs) === JSON.stringify(expectedPairs), `${tag}: ${label} draws one numbered edge per non-skipped hop, in run order`);
    const expectedCaptions = hops.map((h) => ({ id: `h${h.n}`, text: captionOf(h) }));
    await page.waitForFunction((expected) => {
      const actual = [...document.querySelectorAll('[data-testid="console-diagram-canvas"] [data-testid^="dk-label-h"]')].map((label) => ({ id: label.dataset.testid.slice(9), text: label.textContent }));
      return JSON.stringify(actual) === JSON.stringify(expected);
    }, expectedCaptions, { timeout: 10000 }).catch(() => {});
    const routes = await page.locator('[data-testid="console-diagram-canvas"] [data-testid^="dk-label-h"]').evaluateAll((all) => all.map((label) => ({ id: label.dataset.testid.slice(9), text: label.textContent })));
    check(JSON.stringify(routes) === JSON.stringify(expectedCaptions), `${tag}: ${label} shows only the actual run's numbered route captions${JSON.stringify(routes) === JSON.stringify(expectedCaptions) ? '' : ` (expected ${JSON.stringify(expectedCaptions)}; got ${JSON.stringify(routes)})`}`);
    const ids = await page.locator('[data-testid="console-diagram-canvas"] [data-testid^="tp-node-"]').evaluateAll((all) => all.map((n) => n.getAttribute('data-testid').slice(8)));
    const reached = [...new Set(hops.flatMap((h) => [h.from, h.to]))];
    check(reached.every((id) => ids.includes(id)), `${tag}: ${label} includes every actual hop actor (${reached.join(', ')})`);
    const states = await page.locator(`[data-testid="tp-node-${reached[0]}"]`).getAttribute('data-state');
    check(states !== 'idle', `${tag}: ${label} marks an actor the run actually reached`);
    const refusal = hops.find((h) => h.verdict === 'deny' || h.verdict === 'error');
    if (refusal) {
      const refusedAt = refusal.from === refusal.to ? refusal.from : refusal.to;
      check((await page.getByTestId(`tp-node-${refusedAt}`).getAttribute('data-state')) === 'deny', `${tag}: ${label} marks the actual refused actor ${refusedAt} at hop ${refusal.n}`);
    }
    if (reached.includes('mcp') && !reached.includes('authorize')) check((await page.getByTestId('tp-node-authorize').getAttribute('data-state')) === 'idle', `${tag}: ${label} leaves the neutral, unreached Authorize actor idle`);
    const proof = hops.find((h) => h.to === 'mcp') || hops.find((h) => h.kind === 'api-call') || hops.find((h) => h.kind === 'token-exchange') || hops[0];
    if (proof) {
      const destination = page.getByTestId(`tp-node-${proof.to}`);
      await destination.locator('button').click();
      const passport = page.getByTestId(`dk-passport-${proof.to}`);
      await passport.waitFor();
      const calls = passportsOf(passport).locator('button');
      check((await calls.allTextContents()).some((text) => text.includes(proof.title)), `${tag}: ${label} opens passport evidence for actual hop ${proof.n} (${proof.kind}) at ${proof.to}`);
      await page.getByTestId('dk-passport-close').click();
    }
    await page.getByTestId('console-diagram-canvas').screenshot({ path: path.join(shots, `${tag}-${label}-run-topology.png`) });
  };
  const openMenu = async (t) => { await t('menu-button').click(); await t('menu-sheet').waitFor(); };
  // The shared shell bar shows the nav links on a desktop and moves them into the Menu sheet on a phone.
  const go = async (t, id) => { const link = t(`nav-${id}`); if (await link.isVisible()) { await link.click(); } else { await openMenu(t); await t(`sheet-nav-${id}`).click(); } };
  const visibleControl = async (t, id) => {
    if (await t(id).isVisible()) return t(id);
    await openMenu(t);
    return t(`sheet-${id}`);
  };
  const chooseMode = async (t, page, value) => {
    const button = await visibleControl(t, `mode-${value}`);
    await button.click();
    await page.waitForFunction((mode) => document.querySelector('[data-testid="mode"]').textContent.includes(`Mode: ${mode}`), value === 'real' ? 'live' : value);
  };

  // ---- The mock instance: Chat, Agent detail (collapsed sidebar, evidence tabs), run history, diagram, talk track --------------------------------------------
  for (const [width, height, name] of VIEWPORTS) {
    for (const scheme of ['light', 'dark']) {
      const tag = `mock-${name}-${scheme}`;
      const { ctx, page, seen, t, overflow } = await open(base, { width, height, scheme, predismiss: false });
      await t('wtt-select').waitFor();
      // the modal covers a fresh session: MOCK with the Mock line (not the "server has not said" line), no banner; Got it closes it and a reload in the same session does not bring it back
      await page.waitForFunction(() => document.querySelector('[data-testid="mode-modal"]')?.textContent.includes('mock engine produces every token'), null, { timeout: 60000 }).catch(() => {});
      check((await t('mode-modal').getAttribute('data-mode')) === 'mock' && (await t('mode-modal').innerText()).includes('MOCK') && (await t('banner').count()) === 0, `${tag}: the page opens on the MOCK modal and has no banner`);
      check(await page.evaluate(() => { const r = document.querySelector('[data-testid="mode-modal"]').getBoundingClientRect(); return Math.abs(r.left + r.width / 2 - innerWidth / 2) < 2 && r.left >= 0 && r.right <= innerWidth; }), `${tag}: the modal is centred and fits the ${width}px viewport`);
      await t('mode-modal-ok').click();
      check((await t('mode-modal').count()) === 0, `${tag}: Got it closes the modal`);
      await page.reload(); await t('wtt-select').waitFor();
      check((await t('mode-modal').count()) === 0 && (await t('banner').count()) === 0, `${tag}: a reload in the same session shows neither the modal nor a banner`);
      check((await t('mode').innerText()).includes('Mode: mock'), `${tag}: the header shows Mode: mock`);
      check(/^Workspace: w-[0-9a-f]{16}$/.test(await t('workspace').innerText()), `${tag}: the header shows the workspace id`);
      check((await page.evaluate(() => document.documentElement.getAttribute('data-theme'))) === null, `${tag}: Auto theme sets no data-theme`);
      check((await t('mode-real').getAttribute('aria-disabled')) === 'true', `${tag}: Real is disabled (no PingOne settings): the missing settings alone say so`);
      check(await t('composer-input').isVisible(), `${tag}: the lab opens on the shared Console composer`);
      await page.getByText('Identity provider (mock)', { exact: true }).waitFor();
      check((await page.locator('[data-testid="console-diagram-canvas"] .react-flow__node').count()) === 6, `${tag}: the named delegation graph supplies six neutral actors before a run`);
      check((await t('console-empty-run').count()) === 1 && (await t('tokens-empty').count()) === 1 && (await page.locator('[data-testid^="console-trace-"]').count()) === 0, `${tag}: the zero-hop graph comes with the empty-run note and no invented trace or token`);
      check((await page.getByText('Personal agent', { exact: true }).count()) === 0 && (await page.getByText('Company API', { exact: true }).count()) === 0, `${tag}: PingAir does not opt into the Poppy-only actor layout`);
      await page.screenshot({ path: path.join(shots, `${tag}-console.png`), fullPage: false });
      await t('console-diagram-canvas').screenshot({ path: path.join(shots, `${tag}-diagram.png`) });
      check((await overflow()) <= 0, `${tag}: the Chat page does not scroll sideways (${await overflow()} px)`);

      // Run MA1: the answer and its actual API record land together; the neutral cast is joined to every real hop and passport.
      const permitBody = await say(t, page, 'MA1');
      check((await lastAnswer(page)).includes('PERMIT'), `${tag}: MA1 answers PERMIT in the chat`);
      check((await t('turn-evidence').count()) >= 1, `${tag}: the answer links to its evidence`);
      await inspectRunTopology(page, tag, permitBody, 'permit');
      const refusedBody = await say(t, page, 'MA3');
      check((await lastAnswer(page)).includes('DENY'), `${tag}: MA3 (the nightly batch) is denied by the rate limit`);
      await inspectRunTopology(page, tag, refusedBody, 'refusal');

      // Agent detail: the setup sidebar (the shared Rail) opens COLLAPSED, expands on a click, and the choice is remembered.
      await go(t, 'agent'); await t('evidence-count').waitFor();
      check((await t('evidence-count').innerText()).startsWith('MA3 · 12 hops'), `${tag}: the evidence column names the latest run (${(await t('evidence-count').innerText()).slice(0, 40)})`);
      check((await page.locator('.rail-wrap--left [data-testid="rail-toggle"]').getAttribute('aria-expanded')) === 'false', `${tag}: the setup sidebar is collapsed by default`);
      check((await t('uc-MA1').count()) === 1 && !(await t('uc-MA1').isVisible()), `${tag}: collapsed, its picker is not on screen`);
      check((await t('sidebar-toggle').count()) === 0, `${tag}: the old sidebar button is gone`);
      await page.locator('.rail-wrap--left [data-testid="rail-toggle"]').click();
      check((await page.locator('.rail-wrap--left [data-testid="rail-toggle"]').getAttribute('aria-expanded')) === 'true' && await t('uc-MA1').isVisible(), `${tag}: a click expands it and the scenes are listed`);
      check((await page.evaluate(() => localStorage.getItem('ma.setup'))) === '0', `${tag}: the choice is remembered (ma.setup = 0)`);
      await page.reload(); await t('mode-real').waitFor(); await go(t, 'agent'); await page.locator('.rail-wrap--left [data-testid="rail-toggle"]').waitFor();
      check((await page.locator('.rail-wrap--left [data-testid="rail-toggle"]').getAttribute('aria-expanded')) === 'true', `${tag}: an explicit expand survives a reload`);
      await page.locator('.rail-wrap--left [data-testid="rail-toggle"]').click();
      check((await page.locator('.rail-wrap--left [data-testid="rail-toggle"]').getAttribute('aria-expanded')) === 'false' && (await page.evaluate(() => localStorage.getItem('ma.setup'))) === '1', `${tag}: and collapsing is remembered too`);
      const cpToggle = page.locator('.rail-wrap--right [data-testid="rail-toggle"]');
      await cpToggle.click();
      check((await cpToggle.getAttribute('aria-expanded')) === 'false' && !(await t('cp-rail').isVisible()), `${tag}: the control-plane column collapses`);
      await cpToggle.click();
      check(await t('cp-rail').isVisible(), `${tag}: and opens again`);
      check((await overflow()) <= 0, `${tag}: Agent detail does not scroll sideways (${await overflow()} px)`);

      // The retained Details view supplies the current shared Sequence and Movie reel (actor details, frame -> step detail).
      if (!(await t('evidence-count').innerText()).startsWith('MA1')) await say(t, page, 'MA1');   // the reload cleared the workspace's view
      await t('evtab-sequence').click(); await t('sequence-view').waitFor();
      check(await page.locator('.sq-actors').isVisible() && await page.locator('.sq-prog').isVisible(), `${tag}: the retained Details Sequence shows its actor tiles and progress`);
      await t('actor-gateway').click();
      check(await t('actor-card').isVisible(), `${tag}: the Gateway box on the diagram opens its actor card`);
      await page.keyboard.press('Escape');
      await t('evtab-reel').click(); await t('movie-reel').waitFor();
      check((await page.locator('[data-testid^="frame-"]').count()) >= 5, `${tag}: the Movie reel shows one frame per hop`);
      await t('frame-3').click(); await t('step-detail').waitFor();
      check((await t('sdp-narrative').innerText()).trim().length > 10, `${tag}: a frame opens its step detail with what happened`);
      if (await t('sdp-notice').count()) check((await t('sdp-notice').textContent()).trim().startsWith('Look at'), `${tag}: the step detail points at the key fact ("Look at ...")`);

      // The other pages, after the two Console runs and their evidence were already checked.
      await go(t, 'runs'); await t('history').waitFor();
      check((await t('history-row').count()) >= 2, `${tag}: run history lists the runs (${await t('history-row').count()})`);
      await go(t, 'diagram'); await page.locator('.react-flow__node').first().waitFor();
      check((await overflow()) <= 0, `${tag}: the diagram page does not scroll sideways`);
      if (await t('talk-track-toggle').isVisible()) { // the toggle sits in the Menu sheet on a phone
        await t('talk-track-toggle').click(); await t('talk-track').waitFor();
        check((await overflow()) <= 0, `${tag}: the talk track dialog does not scroll sideways`);
        await page.keyboard.press('Escape'); await t('talk-track').waitFor({ state: 'hidden' });
      }
      if (tag === 'mock-desktop-light' || tag === 'mock-phone-dark') { await go(t, 'agent'); await page.screenshot({ path: path.join(shots, `${tag}.png`), fullPage: false }); }
      check(seen.external.length === 0, `${tag}: the browser made no request to another origin (${seen.external.length})`);
      check(seen.errors.length === 0, `${tag}: no console error (${seen.errors.slice(0, 2).join(' | ')})`);
      await ctx.close();
    }
  }

  // ---- The hosted build: Real is disabled with a note (keyboard activation makes no /api/mode request, no error, the page stays Mock) --------------------
  for (const [width, height, name] of VIEWPORTS) {
    for (const scheme of ['light', 'dark']) {
      const tag = `hosted-${name}-${scheme}`;
      const { ctx, page, seen, t, overflow } = await open(hostedBase, { width, height, scheme, predismiss: false });
      const modeCalls = []; let watch = false;
      page.on('request', (r) => { if (watch && new URL(r.url()).pathname === '/api/mode') modeCalls.push(`${r.method()} ${r.url()}`); });
      await t('wtt-select').waitFor();
      await page.waitForFunction(() => document.querySelector('[data-testid="mode-real"]')?.getAttribute('aria-disabled') === 'true');
      await page.waitForFunction(() => document.querySelector('[data-testid="mode-modal"]')?.textContent.includes('Hosted and simulated'), null, { timeout: 60000 }).catch(() => {});
      check((await t('mode-modal').getAttribute('data-mode')) === 'mock' && (await t('mode-modal').innerText()).includes('Hosted and simulated') && (await t('banner').count()) === 0, `${tag}: the modal says MOCK, hosted and simulated, and the page has no banner`);
      await t('mode-modal-ok').click();
      check(await t('real-hosted-note').isVisible() && (await t('real-hosted-note').innerText()) === 'Mock only on the hosted copy. Run the lab locally for Real.', `${tag}: the note beside Real is shown`);
      watch = true;
      await t('mode-real').focus(); await page.keyboard.press('Enter');
      check((await t('mode-mock').getAttribute('aria-pressed')) === 'true' && (await t('mode-real').getAttribute('aria-pressed')) === 'false', `${tag}: the disabled Real button refuses keyboard activation and Mock stays selected`);
      check(modeCalls.length === 0, `${tag}: keyboard activation of disabled Real made no /api/mode request (${modeCalls.join(' | ')})`);
      check((await t('mode-msg').count()) === 0 && (await t('mode').innerText()).includes('Mode: mock'), `${tag}: no error shown and the page stays Mock`);
      check((await overflow()) <= 0, `${tag}: the shell bar with the note fits the ${width}px viewport`);
      check(seen.external.length === 0, `${tag}: the browser made no request to another origin (${seen.external.length})`);
      check(seen.errors.length === 0, `${tag}: no console error (${seen.errors.slice(0, 2).join(' | ')})`);
      await ctx.close();
    }
  }

  // ---- Full Real against the fakes: sign in through the modal (pi.flow), a Real run, a gateway DENY, then Mock ------------------------------------------------
  for (const [width, height, name] of VIEWPORTS) for (const scheme of ['light', 'dark']) {
    const tag = `full-${name}-${scheme}`;
    fullGw.seen.length = 0; fullP1.seen.length = 0; fullGw.state.behaviour = 'ok';
    const { ctx, page, seen, t, overflow } = await open(fullBase, { width, height, scheme });
    await page.waitForFunction(() => document.querySelector('[data-testid="mode-real"]')?.getAttribute('aria-disabled') !== 'true');
    await chooseMode(t, page, 'real');
    await page.waitForFunction(() => document.querySelector('[data-testid="mode"]').textContent.includes('real: sign-in, token exchange, Agent Gateway'));
    const signIn = await visibleControl(t, 'sign-in');
    check(await signIn.isVisible(), `${tag}: Real shows the Sign in button (the phone Menu when the row is compact)`);
    await signIn.click(); await t('signin-dialog').waitFor();
    check((await t('signin-username').inputValue()) === DEMO_USERNAME && (await t('signin-username').getAttribute('readonly')) !== null, `${tag}: the Sign in modal has the username filled in, read-only`);
    check((await t('signin-password').getAttribute('type')) === 'password', `${tag}: the password field is a password field`);
    await t('signin-password').fill(DEMO_PASSWORD); await t('signin-submit').click();
    await page.getByText('Signed in', { exact: false }).first().waitFor({ timeout: 30000 });
    await t('signin-dialog').waitFor({ state: 'detached' });
    await t('who').waitFor({ state: 'attached' });
    let identity = t('who');
    if (!(await identity.isVisible())) { await openMenu(t); identity = t('sheet-sign-out'); }
    await identity.waitFor({ state: 'visible' });
    check(await identity.isVisible(), `${tag}: the signed-in identity has a visible account action (${await identity.innerText()})`);
    // Measure the actual account action, never a hidden desktop control's empty rectangle.
    const overlap = await identity.evaluate((identity) => {
      const slot = identity.getBoundingClientRect();
      const nav = [...document.querySelectorAll('[data-testid^="nav-"], [data-testid^="sheet-nav-"]')].filter((b) => b.getBoundingClientRect().width && b.offsetWidth);
      return nav.filter((b) => { const r = b.getBoundingClientRect(); return r.left < slot.right && r.right > slot.left && r.top < slot.bottom && r.bottom > slot.top; }).map((b) => b.textContent.trim());
    });
    check(overlap.length === 0, `${tag}: the signed-in identity does not sit on top of the navigation (${overlap.join(', ') || 'none'})`);
    await page.screenshot({ path: path.join(shots, `${tag}-header.png`), clip: { x: 0, y: 0, width, height: Math.min(260, height) } });
    check(fullP1.seen.some((c) => /authorize|flows/.test(c.url)) && fullP1.seen.some((c) => c.url.endsWith('/as/token')), `${tag}: the fake PingOne saw the pi.flow sign-in and the token call`);

    const realBody = await say(t, page, 'MA2');
    check(/REAL/.test(await lastAnswer(page)), `${tag}: MA2 answers from a Real run (the verdict says REAL)`);
    await inspectRunTopology(page, tag, realBody, 'real-permit');
    check(fullGw.seen.some((c) => c.rpc?.method === 'initialize') && fullGw.seen.some((c) => c.rpc?.method === 'tools/call'), `${tag}: the fake gateway saw initialize and tools/call`);
    await go(t, 'agent'); await t('evidence-count').waitFor();
    const count = await t('evidence-count').innerText();
    check(/^MA2 · 9 hops · REAL$/.test(count), `${tag}: the evidence column says "${count}" (nine hops, all Real)`);
    await t('hops-toggle').click();
    const labels = await page.locator('[data-testid="hop"] summary .hop__label').allTextContents();
    check(labels.length === 9 && !labels.some((l) => /\[REAL\]/.test(l)) && /Sign-in/.test(labels[0]), `${tag}: nine hops, none labelled [REAL] (a real hop is the normal case)`);
    check(!labels.some((l) => /\[masked/.test(l)), `${tag}: no hop label is blanked by the redaction filter`);
    const text = await page.locator('body').innerText();
    // (the decoded-token view shows a token's signature by design; the secrets, the password and the whole raw token must never appear)
    const leaked = Object.entries({ CLIENT_SECRET, USER_CLIENT_SECRET, AGENT_CLIENT_SECRET, DEMO_PASSWORD, FAKE_TOKEN }).filter(([, v]) => text.includes(v)).map(([k]) => k);
    check(leaked.length === 0, `${tag}: the page (all hops open) holds no secret, no password and no raw token (${leaked.join(', ') || 'none'})`);
    check((await overflow()) <= 0, `${tag}: the Real evidence does not scroll sideways (${await overflow()} px)`);
    if (tag === 'full-desktop-light') await page.screenshot({ path: path.join(shots, `${tag}.png`), fullPage: false });

    // The gateway DENIES the tool call: the chat says so and the evidence shows the refusal.
    if (await t('extra-view-switch').isVisible()) await t('extra-view-switch').click();
    else { await openMenu(t); await t('extra-view-switch-sheet').click(); }
    fullGw.state.behaviour = 'deny';
    const realRefusal = await say(t, page, 'MA2');
    check(/DENY|denied/i.test(await lastAnswer(page)), `${tag}: a gateway DENY is shown in the chat`);
    await inspectRunTopology(page, tag, realRefusal, 'real-refusal');

    // Back to Mock without a restart.
    await chooseMode(t, page, 'mock');
    const gwBefore = fullGw.seen.length;
    await go(t, 'chat'); await say(t, page, 'MA1');
    check((await t('mode').innerText()).includes('Mode: mock') && (await t('banner').count()) === 0 && fullGw.seen.length === gwBefore, `${tag}: back in Mock without a restart: a run makes no call to the gateway`);
    check(seen.external.length === 0, `${tag}: the browser made no request to another origin (${seen.external.length})`);
    check(seen.errors.length === 0, `${tag}: no console error (${seen.errors.slice(0, 2).join(' | ')})`);
    await ctx.close();
  }
} finally {
  if (browser) await browser.close();
  for (const s of servers) s.kill();
  await fullP1.close(); await fullGw.close();
  fs.rmSync(tmp, { recursive: true, force: true });
}
console.log(`\n${checks - failures} of ${checks} checks passed`);
process.exit(failures ? 1 : 0);
