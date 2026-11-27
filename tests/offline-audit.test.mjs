import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');

const PROD_FILES = [
  'index.html',
  'manifest.webmanifest',
  'sw.js',
  'css/styles.css',
  'assets/icon.svg',
  'js/icons.js',
  'js/scoring.js',
  'js/omr.js',
  'js/pdf-extract.js',
  'js/reports.js',
  'js/store.js',
  'js/chart.js',
  'js/app.js'
];

test('all production files exist and contain zero external CDN/API URLs', () => {
  // SVG namespace http://www.w3.org/2000/svg is a standard XML namespace identifier, not a network request
  const forbiddenPatterns = [
    /https?:\/\/(?!www\.w3\.org\/2000\/svg)/i,
    /cdn\.tailwindcss/i,
    /cdnjs\.cloudflare/i,
    /cdn\.jsdelivr/i,
    /fonts\.googleapis/i,
    /generativelanguage\.googleapis/i,
    /font-awesome/i
  ];

  for (const rel of PROD_FILES) {
    const full = path.join(ROOT, rel);
    assert.ok(fs.existsSync(full), `Missing production file: ${rel}`);
    const content = fs.readFileSync(full, 'utf8');
    for (const pat of forbiddenPatterns) {
      assert.equal(pat.test(content), false, `Forbidden external reference ${pat} found in ${rel}`);
    }
  }
});

test('index.html loads only classic local scripts (file:// compatible) and every script exists', () => {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.equal(/type\s*=\s*["']module["']/i.test(html), false, 'index.html must not use type="module" so file:// works');

  const scriptMatches = [...html.matchAll(/<script[^>]+src=["']([^"']+)["']/gi)];
  assert.ok(scriptMatches.length >= 8, 'Expected all 8 modular scripts in index.html');
  for (const m of scriptMatches) {
    const src = m[1];
    assert.ok(src.startsWith('./'), `Expected relative local path, got: ${src}`);
    assert.ok(fs.existsSync(path.join(ROOT, src)), `Missing script referenced by index.html: ${src}`);
  }
});

test('sw.js precaches all local assets and every precached file exists', () => {
  const swText = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  const assetMatches = [...swText.matchAll(/'(\.\/[^']+)'/g)];
  assert.ok(assetMatches.length >= 10);
  for (const m of assetMatches) {
    const rel = m[1];
    if (rel === './') continue;
    assert.ok(fs.existsSync(path.join(ROOT, rel)), `Missing file precached in sw.js: ${rel}`);
  }
});

test('branding is consistently SIKOREKSI with zero leftover SIPERIKSA references', () => {
  for (const rel of PROD_FILES) {
    const content = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    assert.equal(/SIPERIKSA/i.test(content), false, `Leftover SIPERIKSA branding found in ${rel}`);
  }
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.ok(html.includes('SIKOREKSI'));
});

test('all JavaScript files and manifest pass syntax/JSON validation', () => {
  const jsFiles = PROD_FILES.filter(f => f.endsWith('.js'));
  for (const rel of jsFiles) {
    execFileSync(process.execPath, ['--check', path.join(ROOT, rel)], { stdio: 'pipe' });
  }
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'manifest.webmanifest'), 'utf8'));
  assert.equal(manifest.short_name, 'SIKOREKSI');
});

test('security, mobile PDF fallback, print A4 LJK, and touch target invariants hold', () => {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const css = fs.readFileSync(path.join(ROOT, 'css/styles.css'), 'utf8');
  const storeJs = fs.readFileSync(path.join(ROOT, 'js/store.js'), 'utf8');
  const appJs = fs.readFileSync(path.join(ROOT, 'js/app.js'), 'utf8');

  assert.ok(html.includes('id="btn-open-pdf-tab"'), 'Missing mobile PDF open-in-new-tab fallback link');
  assert.ok(css.includes('@page'), 'Missing @page A4 print sizing rule');
  assert.ok(css.includes('break-inside: avoid'), 'Missing break-inside: avoid for printable LJK');
  assert.ok(storeJs.includes('tx.onabort'), 'Missing IndexedDB tx.onabort handler in store.js');
  assert.ok(appJs.includes('!s.verified'), 'processAllQueuedSheets must exclude already-verified sheets');
  assert.ok(appJs.includes('setTimeout(() => URL.revokeObjectURL'), 'Must defer revokeObjectURL for Safari/iOS compatibility');
});

test('SIKOREKSI v2 features (Detail/Edit draft, 6 question types, Live LJK preview, pre-save validation, SW v2) are wired', () => {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const swText = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  const appJs = fs.readFileSync(path.join(ROOT, 'js/app.js'), 'utf8');

  assert.ok(swText.includes("CACHE_NAME = 'sikoreksi-v2'"), 'Expected Service Worker cache bumped to sikoreksi-v2');
  for (const requiredId of [
    'exam-list-view',
    'exam-detail-view',
    'btn-detail-edit',
    'live-ljk-preview',
    'key-validation-summary',
    'cfg-ljk-shape',
    'cfg-essay-default-height',
    'rev-pgk-grid',
    'rev-bs-grid',
    'rev-jodoh-grid',
    'rev-isian-list'
  ]) {
    assert.ok(html.includes(`id="${requiredId}"`), `Missing v2 DOM ID in index.html: ${requiredId}`);
  }
  assert.ok(appJs.includes('validateExamDraft'), 'app.js must run validateExamDraft before saving');
  assert.ok(appJs.includes('isExamEditable'), 'app.js must enforce isExamEditable on Detail Edit flow');

  // v2 review regression invariants
  const css = fs.readFileSync(path.join(ROOT, 'css/styles.css'), 'utf8');
  assert.match(css, /\.ljk-svg-wrap,\s*\.ljk-isian-item,\s*\.ljk-essay-item\s*\{\s*break-inside:\s*avoid;/, 'Print break-inside: avoid must target .ljk-svg-wrap, .ljk-isian-item, and .ljk-essay-item rather than clipping whole .report-ljk');
  assert.equal(/\.report-ljk\s*\{\s*break-inside:\s*avoid/.test(css), false, 'Whole .report-ljk must not lock multi-page LJKs with break-inside: avoid');
});
