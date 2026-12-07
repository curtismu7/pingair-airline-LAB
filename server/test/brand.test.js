// The airline's display brand comes from the shared file. The repo is pingair-airline-LAB; schema ids, the PingOne app names
// ("Meridian Air LAB Sign-in" / "... Agent") and the SIEM marker prefix keep "meridian-air" on purpose (the list is in scripts/repo.test.mjs).
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { AIRLINE, airlineEmail, findRetiredNames, flightNumber } from '../src/brand/airlineBrand.js';
import { DEFAULT_CAST, VERTICALS } from '../src/cast.js';
import { SITUATIONS } from '../src/situations.js';
import { get, post, W, withServer } from './helpers.js';

const root = join(import.meta.dirname, '..', '..');
// A viewer must never see a retired brand. The only Meridian exceptions are genuinely historical tenant objects;
// the SIEM marker (`meridian-air-<12 hex>`) is a search key for evidence already written, not an airline name.
const MERIDIAN = /Meridian Air(?! LAB (Sign-in|Agent))/i;
const readable = (v, replacer) => JSON.stringify(v, replacer ? (_key, value) => replacer(value, _key) : undefined).replace(/meridian-air-[0-9a-f]{12}/g, '');
const historicalNames = (text) => text
  .replace(/Meridian Air LAB (Sign-in|Agent)/g, '')
  .replace(/it was `airguard-LAB`, and (?:before 2026-11-28 )?`meridian-air-LAB`/g, '')
  .replace(/it was airguard-LAB, and meridian-air-LAB before 2026-11-28/g, '')
  .replace(/docker compose -p airguard-lab down/g, '');
function retired(text) {
  return [...findRetiredNames(text), ...(MERIDIAN.test(text) ? ['Meridian Air'] : []), ...(text.includes('airguard.example') ? ['airguard host'] : [])];
}

// Every copied byte and its pin must match the shared source. This works in air-test's copy, which has no .git.
test('brand: all six copied files and both pins match the shared source', () => {
  for (const dir of ['server/src/brand', 'web/src/brand']) for (const file of ['airlineBrand.js', 'airlineBrand.test.mjs']) {
    const exact = join(root, dir, file);
    const hash = createHash('sha256').update(readFileSync(exact)).digest('hex');
    for (const dir of ['server/src/brand', 'web/src/brand']) {
      const pin = readFileSync(join(root, dir, 'brand.sha256'), 'utf8');
      assert.match(pin, new RegExp(`^${hash}  ${file}$`, 'm'));
    }
  }
  assert.deepEqual(Object.keys(VERTICALS[AIRLINE.vertical]).filter((k) => k === 'castBrand' || k === 'castHost'), ['castBrand', 'castHost']);
});

// Regression: every rendered pack must take its airline brand and host from AIRLINE without changing the other verticals.
test('brand: the default airline cast, money wording and email hosts derive from the shared file', () => {
  assert.equal(DEFAULT_CAST.castBrand, AIRLINE.name);
  assert.equal(DEFAULT_CAST.castHost, AIRLINE.host);
  assert.equal(DEFAULT_CAST.castEmailDomain, AIRLINE.emailDomain);
  assert.equal(DEFAULT_CAST.castMoney, `${AIRLINE.loyaltyProgram} account`);
  assert.equal(airlineEmail(DEFAULT_CAST.castUser), `${DEFAULT_CAST.castUser}@${AIRLINE.emailDomain}`);
  assert.equal(flightNumber(114), SITUATIONS.MA1.args.flight);
  for (const [id, c] of Object.entries(VERTICALS)) {
    const displayText = Object.entries(c).filter(([key]) => key !== 'host').map(([, value]) => value).join(' ');
    assert.deepEqual(retired(displayText), [], id);
    if (id !== 'airlines') assert.equal(c.host, undefined, `${id} keeps its original fields`);
  }
});

// Regression: scan actual responses and all eleven rendered runs, not just source templates.
test('brand: health, story, captions, use cases, prompts and every rendered run have only the shared airline brand', async () => {
  await withServer(async (url) => {
    const seen = {};
    for (const p of ['/api/health', '/api/info', '/api/story', '/api/captions', '/api/usecases', '/api/prompts']) {
      const r = await get(url, p); assert.equal(r.status, 200, p); seen[p] = await r.json();
    }
    assert.equal(seen['/api/health'].demo.name, `${AIRLINE.name} — Privilege in One Demo`);
    assert.equal(seen['/api/story'].cast.castBrand, AIRLINE.name);
    assert.equal(seen['/api/captions'].opening?.header ?? seen['/api/captions'].captions?.opening?.header, `${AIRLINE.name}: agents on a trust plane`);
    for (let i = 1; i <= 11; i += 1) {
      const r = await post(url, `/api/run/MA${i}`, {}, W(`brand-${i}`)); assert.equal(r.status, 200, `MA${i}`);
      seen[`MA${i}`] = await r.json();
    }
    // WHY.id and its matching talk-track id stay `why-airguard` to preserve external links; they are data, not airline names.
    const displayText = (value, key) => (key === 'id' ? undefined : value);
    for (const [surface, body] of Object.entries(seen)) assert.deepEqual(retired(readable(body, displayText)), [], surface);
    assert.match(readable(seen.MA1), new RegExp(AIRLINE.host));
    assert.match(readable(seen.MA1), new RegExp(AIRLINE.emailDomain));
  });
});

// Regression: generated content and the visible docs/captions carry the new brand, while historical records stay untouched.
test('brand: viewer-facing text and generated files have no retired airline name or host', () => {
  const files = ['web/index.html', 'web/src/App.jsx', 'server/src/data.js', 'data/usecases.json', 'data/replies.json', 'data/handoff.json', 'content-pack.json', 'docs/talk-track.md', 'docs/shelf-entry.json', 'docs/use-case-routing.md', 'video/captions.md', 'video/SCRIPT.md', 'README.md', 'CLAUDE.md', 'package.json', 'web/package.json'];
  const protectedRecords = (name) => name === 'video/SCRIPT.md' || (name.startsWith('video/') && name !== 'video/captions.md') || name.startsWith('releases/');
  const scanned = files.filter((name) => !protectedRecords(name));
  for (const required of ['README.md', 'CLAUDE.md', 'video/captions.md']) assert.ok(scanned.includes(required), `${required} reaches the retired-name scan`);
  for (const f of scanned) {
    const text = historicalNames(readFileSync(join(root, f), 'utf8'));
    assert.deepEqual(retired(text), [], f);
    assert.deepEqual(retired(`${text}\nAirGuard Airlines`), ['AirGuard Airlines'], `${f} scan catches a reintroduced display brand`);
  }
  const pageTitle = readFileSync(join(root, 'web/index.html'), 'utf8').match(/<title>(.*)<\/title>/)?.[1];
  const vite = readFileSync(join(root, 'web/vite.config.js'), 'utf8');
  assert.equal(pageTitle, '%AIRLINE_NAME% — Privilege in One Demo', 'source HTML contains a Vite placeholder, never a duplicated airline literal');
  assert.match(vite, /import \{ AIRLINE \} from "\.\/src\/brand\/airlineBrand\.js"/);
  assert.match(vite, /html\.replace\("<title>%AIRLINE_NAME% — Privilege in One Demo<\/title>", `<title>\$\{AIRLINE\.name\} — Privilege in One Demo<\/title>`\)/);
});

test('brand: non-airline packs preserve their original literals', () => {
  assert.deepEqual(Object.fromEntries(Object.entries(VERTICALS).map(([key, pack]) => [key, [pack.castBrand, pack.castHost]])), {
    airlines: ['PingAir Airlines', 'pingair'], banking: ['Fabrikam Bank', 'fabrikam'],
    healthcare: ['Contoso Health', 'contoso'], retail: ['Northwind Retail', 'northwind'],
  });
});

test('brand: serialization preserves the replacer and omits protected records', () => {
  const displayText = (value, key) => key === 'id' ? undefined : value;
  assert.equal(readable({ id: 'why-airguard', missing: undefined, nested: { id: 'nested-secret', keep: 'shown' } }, displayText), '{"nested":{"keep":"shown"}}');
  assert.equal(readable({ outer: { id: 'nested-secret', keep: 'shown' } }, displayText), '{"outer":{"keep":"shown"}}');
  assert.equal(readable({ proof: 7 }, (value, key) => typeof value === 'number' ? value * 2 : value), '{"proof":14}');
  const historicalNote = {
    'README.md': 'it was `airguard-LAB`, and before 2026-11-28 `meridian-air-LAB`',
    'CLAUDE.md': 'it was airguard-LAB, and meridian-air-LAB before 2026-11-28',
  };
  for (const file of ['README.md', 'CLAUDE.md']) {
    const source = readFileSync(join(root, file), 'utf8');
    assert.equal(source.split(historicalNote[file]).length - 1, 1, `${file} preserves its exact dated rename note once`);
    const text = historicalNames(source);
    assert.ok(!text.includes('airguard-LAB'), `${file} permits only its exact historical rename note`);
    assert.ok(!text.includes('meridian-air-LAB'), `${file} permits only its exact historical rename note`);
  }
  assert.match(readFileSync(join(root, 'README.md'), 'utf8'), /docker compose -p airguard-lab down/);
});

// Regression: flight codes move with AIRLINE.flightPrefix; neither retired code can survive in content or a run.
test('brand: all flight numbers use the shared prefix, including generated replies and rendered runs', async () => {
  const OLD_FLIGHTS = /\b(?:MER|AGA)[ -]?\d{2,4}\b/;
  for (const f of ['data/replies.json', 'server/src/situations.js', 'data/usecases.json', 'video/captions.md', 'docs/talk-track.md']) {
    assert.ok(!OLD_FLIGHTS.test(readFileSync(join(root, f), 'utf8')), `${f} still has a retired flight code`);
  }
  assert.equal(SITUATIONS.MA1.args.flight, flightNumber(114));
  await withServer(async (url) => {
    const r = await post(url, '/api/run/MA1', {}, W('brand-flight')); assert.equal(r.status, 200);
    const text = readable(await r.json());
    assert.ok(!OLD_FLIGHTS.test(text), 'the MA1 run still shows a retired flight code');
    assert.ok(text.includes(`Seat 12A on ${flightNumber(114)} is confirmed`));
    const c = await (await get(url, '/api/captions')).json(); assert.ok(!OLD_FLIGHTS.test(readable(c)));
    const u = await (await get(url, '/api/usecases')).json(); assert.ok(!OLD_FLIGHTS.test(readable(u)));
  });
});
