# SIKOREKSI Local AI/FAQ Assistant Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a 100% offline, zero-dependency, zero-API-key Indonesian local AI/FAQ chat assistant (`js/assistant.js`) with a 30-topic SIKOREKSI knowledge base, hybrid synonym/TF-IDF/typo-tolerant matching, 8 live active-exam context resolvers, and an adaptive floating/mobile-header chat drawer integrated with Light/Dark mode and keyboard-shortcut isolation.

**Architecture:** Add a self-contained classic IIFE/UMD module `js/assistant.js` (`window.SIKOREKSI.assistant`) loaded via `<script defer>` after `js/store.js` and precached by `sw.js` (`sikoreksi-v3.4`). The engine returns pure structured data objects (zero raw HTML); `js/app.js` renders all bubbles, steps, action buttons, and contextual tab chips via `reports.escapeHtml()` while keeping Fast Review keyboard shortcuts isolated when the assistant panel has focus.

**Tech Stack:** Vanilla JavaScript (classic `<script defer>`), HTML5, CSS3 (Light + `[data-theme="dark"]` + mobile-first + `@media print`), Service Worker (`sw.js`), Node.js built-in `node:test` runner.

**Spec:** `docs/superpowers/specs/2026-11-27-sikoreksi-local-assistant-design.md`

## Global Constraints

- 100% Vanilla JavaScript, zero external frameworks, zero npm runtime dependencies, zero CDN links, zero API keys, zero accounts, zero WASM/ML models.
- Must run directly via `file://` (`<script defer src="./js/assistant.js">`, never `type="module"`) and as an offline PWA (`sw.js`, `CACHE_NAME = 'sikoreksi-v3.4'`, precaching `./js/assistant.js`).
- `js/assistant.js` must return pure structured data (zero raw HTML strings); `js/app.js` must escape every user message, reply string, exam/student name, and chip via `reports.escapeHtml()`.
- Keep `SCHEMA_VERSION = 3` untouched (chat history stays session-local in memory).
- Desktop (`>= 768px`): floating FAB `#btn-assistant-fab` + sidebar button `#btn-assistant-sidebar` opening floating panel `#assistant-panel`; Mobile (`< 768px`): `.assistant-fab` hidden so `.bottom-nav` is never obscured, triggered via `#btn-assistant-mobile` in header or `#btn-assistant-sidebar` in drawer opening full-screen panel with `>= 44px` touch targets.
- Support `[data-theme="dark"]`, `@media (prefers-reduced-motion: reduce)`, and hide completely under `@media print` (`.no-print`).
- Workspace is not a git repository (skip `git commit` steps; verify with `node --check` on all 11 JS files, `node --test tests/*.test.mjs`, and 16-asset local HTTP smoke test).

## Review Focus

1. **Procedural vs Live-Context routing ambiguity:** Questions like `"bagaimana cara melihat siswa remedial?"` or `"apa itu daya pembeda?"` must route to the **FAQ guide** (`kind: 'faq'`), while status/data queries like `"siapa siswa remedial sekarang?"` or `"berapa lembar belum diverifikasi?"` must route to **Live Context** (`kind: 'live-context'`) without misrouting or crashing when `context.exam` / `context.roster` / `sheets` are empty or missing (`Task 1`).
2. **Typo & Indonesian slang resilience vs false positives:** Minor typos (`"kalbirasi"`, `"exel"`, `"remedila"`, `"erapor"`) must still hit the right FAQ topic, while unrelated queries (`"resep nasi goreng spesial"`, `"cuaca hari ini"`) must NOT match a random FAQ — they must return `kind: 'fallback'` with 3 clickable nearest suggestions (`Task 1`).
3. **XSS & raw-text safety across chat rendering:** Malicious user queries (`<img src=x onerror=alert(1)>`) and exam/student names containing `<script>` must never produce unescaped HTML anywhere inside `#assistant-messages` or `#assistant-quick-chips` (`Task 1`, `Task 3`).
4. **Fast Review keyboard shortcut & modal isolation:** Typing `A`–`H`, `B`, `S`, `F`, `N`, `Enter`, or `Ctrl+Enter` inside `#assistant-panel` / `#assistant-input` must NEVER trigger Fast Review answer changes or verify-next on `#tab-pemeriksaan`; pressing `Escape` closes `#assistant-panel` cleanly (`Task 3`).
5. **Mobile bottom-nav clearance, Dark Mode contrast & `@media print` suppression:** On `< 768px`, `.assistant-fab` must be `display: none` so `.bottom-nav` stays completely uncovered; `#assistant-panel` must maintain crisp contrast in `[data-theme="dark"]` and never appear in print (`Task 2`).

---

### Task 1: Local NLP Engine, 30-Topic FAQ Knowledge Base & 8 Live-Context Resolvers (`js/assistant.js`)

**Files:**
- Create: `js/assistant.js`
- Test: `tests/assistant.test.mjs`

**Interfaces:**
- Consumes (optionally via `window.SIKOREKSI` or `require` in Node): `scoring.computeClassStats`, `scoring.computeItemAnalysis`, `store.computeMissingRosterStudents`, `store.computeAttachmentStats`.
- Produces on `window.SIKOREKSI.assistant` and `module.exports`:
  - `KNOWLEDGE_BASE` (30 entries covering all SIKOREKSI v1–v3 features)
  - `normalizeText(text: string) -> string`
  - `tokenize(text: string) -> string[]`
  - `editDistanceBounded(a: string, b: string, maxDist: number) -> number`
  - `getWelcomeMessage(activeTab: string, context?: AssistantContext) -> AssistantReply`
  - `getSuggestedQuestions(activeTab: string, context?: AssistantContext) -> string[]`
  - `answerQuestion(query: string, context?: AssistantContext) -> AssistantReply`

- [ ] **Step 1: Write failing unit tests in `tests/assistant.test.mjs`**

Tests asserting:
1. `KNOWLEDGE_BASE` has `>= 30` unique topics, each with non-empty `id`, `category`, `title`, `summary`, `keywords`, `phrases`, `steps`, `followUps`, and zero raw HTML tags in content fields.
2. `normalizeText`, `tokenize`, and `editDistanceBounded` map teacher synonyms (`e-rapor`→`erapor`, `exel`→`excel`, `remidi`→`remedial`), strip stopwords while preserving short domain codes (`pg`, `ljk`, `omr`, `csv`, `pdf`, `kktp`), and compute bounded Damerau-Levenshtein distance accurately (`editDistanceBounded('kalbirasi', 'kalibrasi', 2) === 1`).
3. Natural Indonesian FAQ queries & typos match their exact intended topics:
   - `"cara cetak ljk batch paket a dan b"` → `print-ljk-batch` or `multi-packet-ab`
   - `"kalbirasi omr foto miring"` → `omr-calibration` or `omr-troubleshooting`
   - `"salin nilai ke erapor desimal koma"` → `copy-erapor`
   - `"unduh exel 3 sheet"` → `export-xlsx`
   - `"hapus foto biar memori lega tapi nilai aman"` → `storage-saver`
   - `"bagikan soal ke guru mgmp"` → `mgmp-sharing`
   - `"apakah butuh api key atau internet"` → `offline-backup-privacy`
   - `"pintasan keyboard koreksi cepat"` → `keyboard-shortcuts`
   - Procedural guard: `"bagaimana cara melihat siswa remedial?"` → `kind === 'faq'` (NOT hijacked by live-context).
4. All 8 live-context intents return `kind === 'live-context'` on `store.createSampleState()` (Biology active exam with 5 verified sheets, 2 remedial students with weak TPs, 1 missing roster student `#06 Fajar Nugroho`, TP/KD tags) AND handle empty/unverified exams gracefully without throwing or `NaN`:
   - `"status ujian saya sekarang"` (`live-status`)
   - `"berapa lembar yang belum diverifikasi?"` (`live-unverified`)
   - `"siapa saja siswa remedial sekarang?"` (`live-remedial` — names `Candra Wijaya` & `Eko Prasetyo` + weak TPs)
   - `"siapa yang belum mengumpulkan?"` (`live-missing` — names `Fajar Nugroho`)
   - `"berapa rata-rata nilai kelas sekarang?"` (`live-grades` — includes `69.0` & `60%`)
   - `"soal mana yang paling sulit dan perlu revisi sekarang?"` (`live-hard-revision` — cites `PG #4` & revision items)
   - `"bagaimana ketuntasan TP/KD kelas sekarang?"` (`live-tp-mastery` — cites `TP 1` & `TP 2`)
   - `"berapa ukuran foto memori tersimpan sekarang?"` (`live-storage`)
5. Out-of-scope query (`"resep nasi goreng spesial untuk makan siang"`) returns `kind === 'fallback'` with 3 clickable `followUps`; greeting (`"halo"`) returns `kind === 'greeting'`; XSS input (`"<img src=x onerror=alert(1)>"`) does not throw and returns clean fallback/greeting; `getSuggestedQuestions` returns distinct tab-specific lists for `dashboard`, `kunci-jawaban`, `scan-jawaban`, `pemeriksaan`, `analisis-soal`, `laporan`, `pengaturan`.

- [ ] **Step 2: Run test to verify failure**

Run: `node --test tests/assistant.test.mjs`
Expected: FAIL (`Cannot find module '../js/assistant.js'`).

- [ ] **Step 3: Implement `js/assistant.js`**

Implement UMD/IIFE module matching Sections 2 & 3 of the spec:
- `SYNONYM_MAP`, `STOPWORDS`, `normalizeText`, `stemIndonesianToken`, `tokenize`, `editDistanceBounded` (Damerau-Levenshtein with transposition = 1).
- Complete 30-entry `KNOWLEDGE_BASE` with authentic Indonesian teacher guidance, concrete step lists, practical tips, navigation `actions`, and `followUps`.
- Precomputed IDF table & hybrid scoring (phrase bonus + weighted TF-IDF exact match + bounded fuzzy match + `activeTab` tie-breaker + coverage threshold `>= 2.0`).
- 8 read-only live-context resolvers cleanly separated from procedural `"bagaimana cara"` / `"apa itu"` queries.
- `getWelcomeMessage`, `getSuggestedQuestions`, and `answerQuestion` returning pure structured data objects.

- [ ] **Step 4: Run test to verify pass**

Run: `node --check js/assistant.js; node --test tests/assistant.test.mjs`
Expected: PASS.

---

### Task 2: Icons, PWA `sikoreksi-v3.4` Precache, Chat Widget HTML & CSS (`js/icons.js`, `sw.js`, `index.html`, `css/styles.css`)

**Files:**
- Modify: `js/icons.js` (add `bot` and `send` inline SVG paths)
- Modify: `sw.js` (`CACHE_NAME = 'sikoreksi-v3.4'`, add `'./js/assistant.js'` to `PRECACHE_ASSETS`)
- Modify: `index.html` (add `<script defer src="./js/assistant.js"></script>` after `store.js`, add `#btn-assistant-mobile`, `#btn-assistant-sidebar`, `#btn-assistant-fab`, and `#assistant-panel` chat drawer markup)
- Modify: `css/styles.css` (add `.assistant-fab`, `.assistant-panel`, `.chat-msg-user`, `.chat-msg-bot`, `.chat-steps`, `.chat-tip`, `.chat-action-btn`, `.chat-chip`, `.chat-typing`, mobile full-screen sheet with `.assistant-fab { display: none; }` on `< 768px`, full `[data-theme="dark"]` overrides, `@media (prefers-reduced-motion: reduce)` handling, and `.no-print` print suppression)
- Test: `tests/offline-audit.test.mjs`

**Interfaces:**
- Consumes: `js/assistant.js` (Task 1).
- Produces exact DOM IDs consumed by Task 3 (`js/app.js`):
  - Triggers: `btn-assistant-fab`, `btn-assistant-sidebar`, `btn-assistant-mobile`
  - Panel & Controls: `assistant-panel`, `assistant-messages`, `assistant-quick-chips`, `assistant-form`, `assistant-input`, `btn-assistant-send`, `btn-assistant-reset`, `btn-assistant-close`

- [ ] **Step 1: Add Local Assistant assertions to `tests/offline-audit.test.mjs`**

Update `PROD_FILES` to include `'js/assistant.js'`, update SW cache assertion to `'sikoreksi-v3.4'`, assert `./js/assistant.js` is precached in `sw.js` & loaded via `<script defer>` in `index.html`, assert all 11 assistant DOM IDs exist in `index.html`, assert `.assistant-fab` is hidden on mobile (`display: none` default, shown at `@media (min-width: 768px)`), assert `[data-theme="dark"] .assistant-panel` exists in `css/styles.css`, and assert `js/app.js` wires `openAssistantPanel`, `handleAssistantSubmit`, `refreshAssistantSuggestions`, and guards `handleReviewKeydown` against `#assistant-panel`.

- [ ] **Step 2: Run offline-audit test to verify failure**

Run: `node --test tests/offline-audit.test.mjs`
Expected: FAIL on `sikoreksi-v3.4` and new assistant checks.

- [ ] **Step 3: Implement updates in `js/icons.js`, `sw.js`, `index.html`, and `css/styles.css`**

- `js/icons.js`: add `bot` and `send` SVG paths.
- `sw.js`: bump `CACHE_NAME = 'sikoreksi-v3.4'` and precache `'./js/assistant.js'`.
- `index.html`: load `<script defer src="./js/assistant.js"></script>` right after `./js/store.js`, add `#btn-assistant-mobile` in `.mobile-header-actions`, `#btn-assistant-sidebar` in `.sidebar-footer`, `#btn-assistant-fab` and `#assistant-panel` before script tags (all marked `no-print`).
- `css/styles.css`: style `.assistant-fab` (hidden `< 768px`, fixed bottom-right `>= 768px`), `.assistant-panel` (full-screen sheet `< 768px`, `400px` floating drawer `>= 768px`), message bubbles, steps, tips, action buttons, quick chips, typing dots, `>= 44px` touch targets, and full `[data-theme="dark"]` palette.

- [ ] **Step 4: Run syntax check on updated JS files**

Run: `node --check sw.js; node --check js/icons.js`
Expected: exit 0.

---

### Task 3: Chat Widget Controller, Context Hooks & Keyboard Isolation (`js/app.js`)

**Files:**
- Modify: `js/app.js`
- Test: `tests/offline-audit.test.mjs` + full suite + 16-asset HTTP smoke test

**Interfaces:**
- Consumes: `window.SIKOREKSI.assistant` (Task 1), `reports.escapeHtml`, `store.computeAttachmentStats`, and all 11 assistant DOM IDs (Task 2).
- Produces: interactive chat session controller (`openAssistantPanel`, `closeAssistantPanel`, `toggleAssistantPanel`, `resetAssistantConversation`, `buildAssistantContext`, `refreshAssistantSuggestions`, `handleAssistantSubmit`, `executeAssistantAction`), tab-sync inside `switchTab`, and Fast Review keyboard guard (`target.closest('#assistant-panel')` + `Escape` close handler).

- [ ] **Step 1: Implement assistant controller in `js/app.js`**

1. Destructure `assistant` safely from `NS` (`const { icons, scoring, omr, pdfExtract, reports, xlsx, store, chart, assistant } = NS;`).
2. Implement `buildAssistantContext()` assembling read-only snapshot `{ activeTab, state: appState, exam, roster, attachmentStats }` (calling `store.computeAttachmentStats(appState)`).
3. Implement `renderAssistantReplyHtml(reply)` escaping EVERY field (`category`, `title`, `summary`, `steps`, `tip`, `actions[].label`, `followUps[]`) through `reports.escapeHtml()`.
4. Implement `openAssistantPanel()`, `closeAssistantPanel()`, `toggleAssistantPanel()`, `resetAssistantConversation()`, `refreshAssistantSuggestions()`, and `submitAssistantQuery(rawText)`:
   - Renders welcome message on first open or reset.
   - Appends escaped user message, displays brief typing indicator (`220ms`, or `0ms` if `prefers-reduced-motion: reduce`), then replaces indicator with `assistant.answerQuestion(text, buildAssistantContext())` and scrolls `#assistant-messages` smoothly to bottom.
   - Event delegation on `#assistant-messages` and `#assistant-quick-chips` handles `[data-assistant-ask]` (clicking a suggestion/follow-up sends it immediately) and `[data-assistant-action]` (`switch-tab`, `open-sample`, `toggle-theme`; auto-closes panel on `< 768px` after navigation).
5. Wire `#btn-assistant-fab`, `#btn-assistant-sidebar`, `#btn-assistant-mobile`, `#btn-assistant-close`, `#btn-assistant-reset`, `#assistant-form` in `bindEvents()`, call `refreshAssistantSuggestions()` inside `switchTab()`, close panel on `Escape` when open, and guard `handleReviewKeydown()` so any event originating inside `#assistant-panel` returns immediately.

- [ ] **Step 2: Run full verification (11 JS syntax + full 8-suite test run + 16-asset HTTP smoke test)**

Run:
1. `node --check` on all 11 JS files (`sw.js`, `js/icons.js`, `js/scoring.js`, `js/omr.js`, `js/pdf-extract.js`, `js/reports.js`, `js/xlsx.js`, `js/store.js`, `js/assistant.js`, `js/chart.js`, `js/app.js`) → Expected: 11/11 exit 0.
2. `node --test tests/*.test.mjs` → Expected: ALL tests PASS (0 fail).
3. Local Python HTTP smoke test across all 16 production assets (including `/js/assistant.js`) → Expected: 16/16 HTTP 200 OK.

---

### Post-Review Wrap-Up (After Independent Final Code Review + TDD Fix Pass)

- Dispatch independent code reviewer (`research`, `pro`) against spec, plan, and Review Focus; run ONE TDD fix pass for any Critical/Important findings.
- Update `capture_screenshots.mjs` to capture `19-asisten-lokal.png` (showing the Assistant panel open over Dashboard with a real live-context / FAQ conversation + action buttons), verify visually, and update `README.md` with the new Local AI/FAQ Assistant feature, `js/assistant.js`, `sikoreksi-v3.4`, 19 screenshots (`Missing: 0`), and final test count.
