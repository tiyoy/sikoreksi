(function (global) {
  'use strict';

  const NS = global.SIKOREKSI || {};
  const { icons, scoring, omr, pdfExtract, reports, store, chart } = NS;

  let appState = store.createDefaultState();
  let draftAnswerKey = cloneAnswerKey(store.getActiveExam(appState).answerKey);
  let activeTab = 'dashboard';
  let activeQTypeTab = 'pg';
  let activeKeyPacket = 'A'; // 'A' | 'B'
  let examManagerTab = 'exams'; // 'exams' | 'rosters'
  let examSubView = 'list'; // 'list' | 'detail' | 'editor'
  let detailExamId = null;
  let editingRosterId = null;
  let draftRosterStudents = [];
  let activeReviewSheetId = null;
  let cameraStream = null;
  let cameraFacingMode = 'environment';
  let cameraAutoTimer = null;
  let cameraSessionToken = 0;
  let isCapturingCamera = false;
  let cameraWorkCanvas = null;
  let cameraLastCorners = null;
  let cameraStableFrames = 0;
  let cameraLastCaptureTs = 0;
  let previewZoom = 1;
  let isProcessingOmr = false;
  let activePdfBlobUrl = null;
  let debounceSaveTimer = null;
  let liveLjkTimer = null;

  let calState = {
    sheetId: null,
    img: null,
    canvasW: 0,
    canvasH: 0,
    corners: null,
    draggingKey: null
  };

  function $(id) {
    return document.getElementById(id);
  }

  function currentExam() {
    return store.getActiveExam(appState);
  }

  function getRosterById(rosterId) {
    if (!rosterId || !Array.isArray(appState.rosters)) return null;
    return appState.rosters.find(r => r && r.id === rosterId) || null;
  }

  function getExamRoster(exam) {
    const ex = exam || currentExam();
    return ex && ex.rosterId ? getRosterById(ex.rosterId) : null;
  }

  function cloneKeyArrays(src, fallbackDefHeight) {
    const k = src || {};
    return {
      pgKeys: (k.pgKeys || []).map(x => ({ num: x.num, key: x.key, weight: x.weight })),
      pgKompleksKeys: (k.pgKompleksKeys || []).map(x => ({ num: x.num, keys: [...(x.keys || [])], weight: x.weight })),
      benarSalahKeys: (k.benarSalahKeys || []).map(x => ({ num: x.num, key: x.key, weight: x.weight })),
      menjodohkanKeys: (k.menjodohkanKeys || []).map(x => ({ num: x.num, key: x.key, weight: x.weight })),
      isianSingkatKeys: (k.isianSingkatKeys || []).map(x => ({
        num: x.num, key: x.key, weight: x.weight, rubric: x.rubric || '', caseSensitive: Boolean(x.caseSensitive)
      })),
      essayKeys: (k.essayKeys || []).map(x => ({
        num: x.num, rubric: x.rubric || '', maxScore: x.maxScore, boxHeight: x.boxHeight !== undefined ? x.boxHeight : (fallbackDefHeight || 4)
      }))
    };
  }

  function cloneAnswerKey(key) {
    const k = key || store.createDefaultAnswerKey();
    const defH = k.defaultEssayBoxHeight || 4;
    const baseArrays = cloneKeyArrays(k, defH);
    const packetMode = k.packetMode === 'ab' ? 'ab' : 'single';
    return {
      kktp: k.kktp,
      markStyle: k.markStyle || 'auto',
      ljkOptionShape: k.ljkOptionShape === 'box' ? 'box' : 'circle',
      ljkIdMode: ['none', 'binary', 'bubble2'].includes(k.ljkIdMode) ? k.ljkIdMode : 'none',
      packetMode,
      packetB: packetMode === 'ab' && k.packetB ? cloneKeyArrays(k.packetB, defH) : null,
      pgKompleksScoring: k.pgKompleksScoring === 'exact' ? 'exact' : 'partial',
      optionsCount: k.optionsCount || 5,
      pgKompleksOptionsCount: k.pgKompleksOptionsCount || 5,
      menjodohkanOptionsCount: k.menjodohkanOptionsCount || 5,
      defaultEssayBoxHeight: defH,
      pgCount: baseArrays.pgKeys.length,
      pgKompleksCount: baseArrays.pgKompleksKeys.length,
      benarSalahCount: baseArrays.benarSalahKeys.length,
      menjodohkanCount: baseArrays.menjodohkanKeys.length,
      isianSingkatCount: baseArrays.isianSingkatKeys.length,
      essayCount: baseArrays.essayKeys.length,
      ...baseArrays
    };
  }

  function getActiveEditingKeySet() {
    if (draftAnswerKey.packetMode === 'ab' && activeKeyPacket === 'B') {
      if (!draftAnswerKey.packetB) scoring.syncPacketBStructure(draftAnswerKey);
      return draftAnswerKey.packetB;
    }
    return draftAnswerKey;
  }

  function getKktp(exam) {
    const ex = exam || currentExam();
    const raw = parseFloat(ex && ex.answerKey && ex.answerKey.kktp);
    return Number.isFinite(raw) ? raw : 75;
  }

  function totalQuestionCount(answerKey) {
    const k = answerKey || {};
    return (k.pgKeys ? k.pgKeys.length : 0) +
      (k.pgKompleksKeys ? k.pgKompleksKeys.length : 0) +
      (k.benarSalahKeys ? k.benarSalahKeys.length : 0) +
      (k.menjodohkanKeys ? k.menjodohkanKeys.length : 0) +
      (k.isianSingkatKeys ? k.isianSingkatKeys.length : 0) +
      (k.essayKeys ? k.essayKeys.length : 0);
  }

  function summarizeQuestionTypes(answerKey) {
    const k = answerKey || {};
    const parts = [];
    if ((k.pgKeys || []).length) parts.push(`${k.pgKeys.length} PG`);
    if ((k.pgKompleksKeys || []).length) parts.push(`${k.pgKompleksKeys.length} PGK`);
    if ((k.benarSalahKeys || []).length) parts.push(`${k.benarSalahKeys.length} B/S`);
    if ((k.menjodohkanKeys || []).length) parts.push(`${k.menjodohkanKeys.length} Jodoh`);
    if ((k.isianSingkatKeys || []).length) parts.push(`${k.isianSingkatKeys.length} Isian`);
    if ((k.essayKeys || []).length) parts.push(`${k.essayKeys.length} Essay`);
    return parts.length ? parts.join(' • ') : 'Belum ada soal';
  }

  function markBadgeHtml(mark) {
    if (mark === 'cross') return '<span class="mark-badge mark-badge-cross">Silang ×</span>';
    if (mark === 'check') return '<span class="mark-badge mark-badge-check">Centang ✓</span>';
    if (mark === 'fill') return '<span class="mark-badge">Bulatan</span>';
    return '';
  }

  function dataUrlToBlob(dataUrl, fallbackMime) {
    const parts = String(dataUrl || '').split(',');
    if (parts.length < 2) return null;
    const mimeMatch = parts[0].match(/data:([^;]+);base64/i);
    const mime = (mimeMatch && mimeMatch[1]) || fallbackMime || 'application/octet-stream';
    const binStr = atob(parts[1]);
    const bytes = new Uint8Array(binStr.length);
    for (let i = 0; i < binStr.length; i++) {
      bytes[i] = binStr.charCodeAt(i);
    }
    return new Blob([bytes], { type: mime });
  }

  // ==========================================
  // PERSISTENCE & STATUS
  // ==========================================
  async function persistState() {
    const res = await store.saveState(appState);
    if (res && res.warning) {
      showToast(res.warning, 'warning');
    }
    updateStorageStatusUI();
  }

  function schedulePersist() {
    if (debounceSaveTimer) clearTimeout(debounceSaveTimer);
    debounceSaveTimer = setTimeout(() => {
      debounceSaveTimer = null;
      persistState();
    }, 350);
  }

  function formatBytes(bytes) {
    if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  }

  async function updateStorageStatusUI() {
    const meta = await store.getStorageMeta(appState);
    const engineLabel = meta.engine === 'indexedDB'
      ? 'IndexedDB'
      : (meta.engine === 'localStorage' ? 'LocalStorage' : 'Memori Sesi');
    const sidebarEl = $('sidebar-storage-label');
    if (sidebarEl) sidebarEl.textContent = engineLabel;
    const setEngineEl = $('set-storage-engine');
    if (setEngineEl) setEngineEl.textContent = engineLabel;
    const setUsageEl = $('set-storage-usage');
    if (setUsageEl) {
      setUsageEl.textContent = meta.quotaBytes
        ? `${formatBytes(meta.estimatedBytes)} / ${formatBytes(meta.quotaBytes)}`
        : formatBytes(meta.estimatedBytes);
    }
  }

  function updateNetworkStatusUI() {
    const online = typeof navigator !== 'undefined' ? navigator.onLine : true;
    const mobilePill = $('mobile-net-pill');
    const mobileText = $('mobile-net-text');
    const sidebarNet = $('sidebar-net-label');
    const setOnline = $('set-online-status');

    if (mobilePill && mobileText) {
      mobilePill.classList.toggle('is-offline', !online);
      const iconHost = mobilePill.querySelector('[data-icon]');
      if (iconHost) iconHost.innerHTML = icons.icon(online ? 'wifi' : 'wifiOff', 'icon-sm');
      mobileText.textContent = online ? 'Lokal Siap' : 'Mode Offline';
    }
    if (sidebarNet) {
      sidebarNet.textContent = online ? '100% Lokal' : 'Offline Aktif';
      sidebarNet.style.color = online ? 'var(--emerald-400)' : 'var(--amber-400)';
    }
    if (setOnline) {
      setOnline.className = online ? 'badge badge-emerald' : 'badge badge-amber';
      setOnline.textContent = online ? 'Online (Data Tetap Lokal)' : 'Offline (Berjalan Penuh)';
    }
  }

  function registerServiceWorker() {
    const swStatusEl = $('set-sw-status');
    if (location.protocol === 'file:') {
      if (swStatusEl) {
        swStatusEl.className = 'badge badge-emerald';
        swStatusEl.textContent = 'Berkas Lokal (Offline Langsung)';
      }
      return;
    }

    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('./sw.js')
        .then(() => {
          if (swStatusEl) {
            swStatusEl.className = 'badge badge-emerald';
            swStatusEl.textContent = 'PWA Offline Aktif';
          }
        })
        .catch(() => {
          if (swStatusEl) {
            swStatusEl.className = 'badge badge-amber';
            swStatusEl.textContent = 'SW Tidak Aktif';
          }
        });
    } else if (swStatusEl) {
      swStatusEl.className = 'badge badge-slate';
      swStatusEl.textContent = 'Tidak Didukung Browser';
    }
  }

  // ==========================================
  // TOAST & MODAL UTILITIES
  // ==========================================
  function showToast(message, type) {
    const kind = type || 'success';
    const container = $('toast-container');
    if (!container) return;

    const toast = document.createElement('div');
    toast.className = `toast ${kind === 'error' ? 'toast-error' : (kind === 'warning' ? 'toast-warning' : '')}`;
    const iconName = kind === 'error' ? 'alert' : (kind === 'warning' ? 'alert' : 'checkCircle');
    toast.innerHTML = `${icons.icon(iconName)}<span>${reports.escapeHtml(message)}</span>`;
    container.appendChild(toast);

    setTimeout(() => {
      toast.classList.add('is-leaving');
      setTimeout(() => toast.remove(), 260);
    }, 3400);
  }

  function showConfirmModal(title, message, onConfirm) {
    const modal = $('custom-modal');
    $('modal-title').textContent = title;
    $('modal-message').textContent = message;
    modal.classList.remove('hidden');

    const cancelBtn = $('modal-cancel');
    const confirmBtn = $('modal-confirm');
    const cleanup = () => {
      modal.classList.add('hidden');
      cancelBtn.onclick = null;
      confirmBtn.onclick = null;
    };

    cancelBtn.onclick = cleanup;
    confirmBtn.onclick = () => {
      cleanup();
      if (typeof onConfirm === 'function') onConfirm();
    };
    confirmBtn.focus();
  }

  function closeAllModals() {
    $('custom-modal').classList.add('hidden');
    $('manual-entry-modal').classList.add('hidden');
    $('omr-calibration-modal').classList.add('hidden');
    calState.draggingKey = null;
    closeMobileDrawer();
  }

  // ==========================================
  // NAVIGATION & MOBILE DRAWER
  // ==========================================
  function openMobileDrawer() {
    $('sidebar').classList.add('is-open');
    $('drawer-backdrop').classList.remove('hidden');
    $('mobile-menu-btn').setAttribute('aria-expanded', 'true');
  }

  function closeMobileDrawer() {
    $('sidebar').classList.remove('is-open');
    $('drawer-backdrop').classList.add('hidden');
    $('mobile-menu-btn').setAttribute('aria-expanded', 'false');
  }

  function switchTab(tabId) {
    if (activeTab === 'scan-jawaban' && tabId !== 'scan-jawaban') {
      stopCamera(true);
    }
    activeTab = tabId;

    document.querySelectorAll('.tab-section').forEach(sec => sec.classList.add('hidden'));
    const target = $(`tab-${tabId}`);
    if (target) target.classList.remove('hidden');

    document.querySelectorAll('.nav-item[data-tab]').forEach(btn => {
      const isCurrent = btn.dataset.tab === tabId;
      btn.classList.toggle('is-active', isCurrent);
      if (isCurrent) btn.setAttribute('aria-current', 'page');
      else btn.removeAttribute('aria-current');
    });

    document.querySelectorAll('.bottom-nav-btn[data-tab]').forEach(btn => {
      const isCurrent = btn.dataset.tab === tabId;
      btn.classList.toggle('is-active', isCurrent);
      if (isCurrent) btn.setAttribute('aria-current', 'page');
      else btn.removeAttribute('aria-current');
    });

    closeMobileDrawer();
    window.scrollTo({ top: 0, behavior: 'auto' });

    if (tabId === 'dashboard') updateDashboard();
    if (tabId === 'data-ujian') renderExamManagerView();
    if (tabId === 'kunci-jawaban') syncAnswerKeyDraftUI();
    if (tabId === 'scan-jawaban') renderScanQueue();
    if (tabId === 'pemeriksaan') populateReviewSelector();
    if (tabId === 'hasil-nilai') renderGradesTable();
    if (tabId === 'analisis-soal') renderItemAnalysis();
    if (tabId === 'laporan') preparePrintReport(appState.currentReportType || 'daftar-nilai');
    if (tabId === 'pengaturan') updateStorageStatusUI();
  }

  // ==========================================
  // 1. MULTI-EXAM DRAFTS, DETAIL PAGE & EDIT
  // ==========================================
  function setActiveExamById(examId) {
    if (!appState.exams.some(ex => ex.id === examId)) return;
    appState.activeExamId = examId;
    activeReviewSheetId = null;
    persistState();
    updateBadges();
    updateDashboard();
    renderScanQueue();
  }

  function setExamManagerTab(tabName) {
    examManagerTab = tabName === 'rosters' ? 'rosters' : 'exams';
    $('subtab-exams').classList.toggle('is-active', examManagerTab === 'exams');
    $('subtab-exams').setAttribute('aria-selected', String(examManagerTab === 'exams'));
    $('subtab-rosters').classList.toggle('is-active', examManagerTab === 'rosters');
    $('subtab-rosters').setAttribute('aria-selected', String(examManagerTab === 'rosters'));
    renderExamManagerView();
  }

  function setExamSubView(viewName, examId) {
    examManagerTab = 'exams';
    $('subtab-exams').classList.add('is-active');
    $('subtab-exams').setAttribute('aria-selected', 'true');
    $('subtab-rosters').classList.remove('is-active');
    $('subtab-rosters').setAttribute('aria-selected', 'false');
    examSubView = viewName;
    if (examId) detailExamId = examId;
    renderExamManagerView();
  }

  function renderExamManagerView() {
    const isRosters = examManagerTab === 'rosters';
    $('roster-manager-view').classList.toggle('hidden', !isRosters);
    $('exam-list-view').classList.toggle('hidden', isRosters || examSubView !== 'list');
    $('exam-detail-view').classList.toggle('hidden', isRosters || examSubView !== 'detail');
    $('exam-editor-view').classList.toggle('hidden', isRosters || examSubView !== 'editor');

    if (isRosters) {
      renderRostersList();
      return;
    }
    if (examSubView === 'list') renderExamsList();
    else if (examSubView === 'detail') renderExamDetailPage();
    else if (examSubView === 'editor') populateExamForm();
  }

  function renderRostersList() {
    const grid = $('roster-list-grid');
    const rosters = Array.isArray(appState.rosters) ? appState.rosters : [];
    if (rosters.length === 0) {
      grid.innerHTML = '<div class="empty-state" style="grid-column: 1 / -1;"><p class="section-subtitle">Belum ada Roster Kelas. Klik <strong>Tambah Roster Kelas</strong> lalu tempel daftar nama langsung dari Excel/CSV.</p></div>';
      return;
    }

    grid.innerHTML = rosters.map(r => {
      const linkedCount = (appState.exams || []).filter(ex => ex && ex.rosterId === r.id).length;
      const previewNames = (r.students || []).slice(0, 3).map(s => `#${String(s.absen).padStart(2, '0')} ${s.name}`).join(', ');
      return `
        <article class="draft-card">
          <div class="draft-card-head">
            <div class="btn-row">
              <span class="badge badge-blue tabular">${(r.students || []).length} Siswa</span>
              ${linkedCount > 0 ? `<span class="badge badge-emerald">Tertaut ${linkedCount} ujian</span>` : ''}
            </div>
          </div>
          <div>
            <h3 class="sub-title" style="font-size: 0.98rem;">${reports.escapeHtml(r.className)}</h3>
            <p class="section-subtitle" style="margin-top: 2px;">${reports.escapeHtml(previewNames || 'Belum ada siswa')}${(r.students || []).length > 3 ? '...' : ''}</p>
          </div>
          <div class="btn-row" style="margin-top: auto; padding-top: 8px; border-top: 1px solid var(--slate-200);">
            <button type="button" class="btn btn-navy btn-sm" data-action="roster-edit" data-id="${reports.escapeHtml(r.id)}">
              ${icons.icon('pen', 'icon-sm')} Edit Siswa
            </button>
            <button type="button" class="btn btn-danger-soft btn-sm" data-action="roster-delete" data-id="${reports.escapeHtml(r.id)}" aria-label="Hapus roster ${reports.escapeHtml(r.className)}">
              ${icons.icon('trash', 'icon-sm')}
            </button>
          </div>
        </article>
      `;
    }).join('');
  }

  function openRosterEditor(rosterId) {
    const existing = rosterId ? getRosterById(rosterId) : null;
    editingRosterId = existing ? existing.id : null;
    draftRosterStudents = existing
      ? existing.students.map(s => ({ id: s.id, absen: s.absen, name: s.name, nisn: s.nisn || '' }))
      : [];
    $('roster-editor-heading').innerHTML = `${icons.icon('users')} ${existing ? 'Edit Roster: ' + reports.escapeHtml(existing.className) : 'Tambah Roster Kelas Baru'}`;
    $('roster-class-name').value = existing ? existing.className : '';
    $('roster-paste-input').value = '';
    $('roster-editor-card').classList.remove('hidden');
    renderRosterStudentsTable();
    $('roster-class-name').focus();
  }

  function renderRosterStudentsTable() {
    const tbody = $('roster-students-tbody');
    $('roster-student-count-label').textContent = `${draftRosterStudents.length} Siswa`;
    if (draftRosterStudents.length === 0) {
      tbody.innerHTML = '<tr><td colspan="4" class="text-center text-muted" style="padding: 18px;">Belum ada siswa. Tempel daftar dari Excel di atas atau klik Tambah 1 Baris Manual.</td></tr>';
      return;
    }
    tbody.innerHTML = draftRosterStudents.map((s, idx) => `
      <tr>
        <td><input type="number" min="1" max="255" class="roster-row-input tabular" value="${s.absen}" data-action="roster-row-absen" data-idx="${idx}" aria-label="Absen baris ${idx + 1}" /></td>
        <td><input type="text" class="roster-row-input" value="${reports.escapeHtml(s.name)}" data-action="roster-row-name" data-idx="${idx}" placeholder="Nama lengkap siswa" aria-label="Nama baris ${idx + 1}" /></td>
        <td><input type="text" class="roster-row-input tabular" value="${reports.escapeHtml(s.nisn || '')}" data-action="roster-row-nisn" data-idx="${idx}" placeholder="Opsional" aria-label="NISN baris ${idx + 1}" /></td>
        <td class="text-center">
          <button type="button" class="btn btn-danger-soft btn-sm" data-action="roster-row-del" data-idx="${idx}" aria-label="Hapus siswa baris ${idx + 1}">${icons.icon('trash', 'icon-sm')}</button>
        </td>
      </tr>
    `).join('');
  }

  function saveDraftRoster() {
    const className = $('roster-class-name').value.trim();
    if (!className) {
      showToast('Nama kelas / rombel wajib diisi.', 'error');
      $('roster-class-name').focus();
      return;
    }
    const validRows = draftRosterStudents.filter(s => String(s.name || '').trim().length > 0);
    if (validRows.length === 0) {
      showToast('Tambahkan minimal 1 siswa ke dalam roster.', 'error');
      return;
    }
    if (!Array.isArray(appState.rosters)) appState.rosters = [];
    const existingIdx = editingRosterId ? appState.rosters.findIndex(r => r.id === editingRosterId) : -1;
    const saved = store.createRoster(className, validRows, existingIdx >= 0 ? {
      id: appState.rosters[existingIdx].id,
      createdAt: appState.rosters[existingIdx].createdAt
    } : {});

    if (existingIdx >= 0) appState.rosters[existingIdx] = saved;
    else appState.rosters.unshift(saved);

    $('roster-editor-card').classList.add('hidden');
    editingRosterId = null;
    persistState();
    renderRostersList();
    updateDashboard();
    showToast(`Roster ${saved.className} (${saved.students.length} siswa) berhasil disimpan!`);
  }

  function renderExamsList() {
    const grid = $('exam-drafts-grid');
    if (!appState.exams || appState.exams.length === 0) {
      grid.innerHTML = '<div class="empty-state"><p class="section-subtitle">Belum ada draf ujian. Klik Buat Draf Ujian Baru.</p></div>';
      return;
    }

    grid.innerHTML = appState.exams.map(ex => {
      const isActive = ex.id === appState.activeExamId;
      const editable = store.isExamEditable(ex);
      const title = ex.examInfo.subject
        ? `${ex.examInfo.subject} — ${ex.examInfo.type || 'Penilaian'}`
        : 'Draf Ujian Tanpa Judul';
      const sub = ex.examInfo.school
        ? `${ex.examInfo.school} • ${ex.examInfo.className || '-'}`
        : 'Identitas sekolah/kelas belum dilengkapi';
      const maxScore = scoring.getMaxPossibleScore(ex.answerKey);

      return `
        <article class="draft-card ${isActive ? 'is-active-exam' : ''}">
          <div class="draft-card-head">
            <div class="btn-row">
              ${isActive ? '<span class="badge badge-emerald">Ujian Aktif</span>' : ''}
              <span class="badge ${editable ? 'badge-amber' : 'badge-blue'}">
                ${editable ? 'Draf — Belum Dipindai' : `Dipindai (${ex.sheets.length} lembar)`}
              </span>
            </div>
          </div>
          <div>
            <h3 class="sub-title" style="font-size: 0.96rem;">${reports.escapeHtml(title)}</h3>
            <p class="section-subtitle" style="margin-top: 2px;">${reports.escapeHtml(sub)}</p>
          </div>
          <div class="draft-meta-row tabular">
            <span><strong>Soal:</strong> ${reports.escapeHtml(summarizeQuestionTypes(ex.answerKey))}</span>
            <span><strong>Skor Maks:</strong> ${maxScore}</span>
            <span><strong>KKTP:</strong> ${getKktp(ex)}</span>
          </div>
          <div class="btn-row" style="margin-top: auto; padding-top: 8px; border-top: 1px solid var(--slate-200);">
            <button type="button" class="btn btn-navy btn-sm" data-action="exam-detail" data-id="${reports.escapeHtml(ex.id)}">
              ${icons.icon('eye', 'icon-sm')} Detail
            </button>
            ${!isActive ? `<button type="button" class="btn btn-secondary btn-sm" data-action="exam-activate" data-id="${reports.escapeHtml(ex.id)}">Aktifkan</button>` : ''}
            <button type="button" class="btn btn-secondary btn-sm" data-action="exam-duplicate" data-id="${reports.escapeHtml(ex.id)}" aria-label="Duplikat draf">
              ${icons.icon('copy', 'icon-sm')}
            </button>
            <button type="button" class="btn btn-danger-soft btn-sm" data-action="exam-delete" data-id="${reports.escapeHtml(ex.id)}" aria-label="Hapus draf">
              ${icons.icon('trash', 'icon-sm')}
            </button>
          </div>
        </article>
      `;
    }).join('');
  }

  function openExamDetail(examId) {
    const targetId = examId || appState.activeExamId;
    detailExamId = targetId;
    setActiveExamById(targetId);
    examSubView = 'detail';
    if (activeTab !== 'data-ujian') switchTab('data-ujian');
    else renderExamManagerView();
  }

  function renderExamDetailPage() {
    const exam = appState.exams.find(ex => ex.id === detailExamId) || currentExam();
    if (!exam) {
      setExamSubView('list');
      return;
    }
    detailExamId = exam.id;
    const editable = store.isExamEditable(exam);
    const info = exam.examInfo;
    const key = exam.answerKey;

    const badge = $('detail-status-badge');
    badge.className = editable ? 'badge badge-amber' : 'badge badge-blue';
    badge.textContent = editable
      ? 'Draf — Belum Dipindai (Dapat Diedit)'
      : `Sudah Dipindai (${exam.sheets.length} Lembar)`;

    $('detail-exam-title').textContent = info.subject
      ? `${info.subject} — ${info.type || 'Penilaian'}`
      : 'Draf Ujian Tanpa Judul';
    $('detail-exam-subtitle').textContent = info.school
      ? `${info.school} • Kelas ${info.className || '-'} • Guru: ${info.teacher || '-'}`
      : 'Identitas ujian belum dilengkapi. Klik Edit untuk melengkapi draf.';

    const editBtn = $('btn-detail-edit');
    editBtn.disabled = !editable;
    editBtn.title = editable
      ? 'Edit identitas, susunan soal, kunci, rubrik, dan pengaturan LJK'
      : 'Draf sudah memiliki lembar terpindai; gunakan Duplikat Draf untuk mengedit struktur soal';
    $('detail-lock-notice').classList.toggle('hidden', editable);

    const shapeLabel = key.ljkOptionShape === 'box' ? 'Kotak ([ ]) Silang/Centang' : 'Bulatan (○)';
    const idModeLabels = {
      none: 'Standar (Tanpa ID OMR)',
      binary: 'Kode Biner 12-Bit (LJK Personalisasi)',
      bubble2: 'Bubble No. Absen 2-Digit (Fotokopi)'
    };
    const linkedRoster = getExamRoster(exam);
    const markLabels = {
      auto: 'Otomatis (Bulatan + Silang × + Centang ✓)',
      fill: 'Bulatan Terhitamkan',
      cross: 'Tanda Silang (×)',
      check: 'Tanda Centang (✓)'
    };

    $('detail-meta-grid').innerHTML = `
      <div class="detail-meta-item"><span>Sekolah</span><strong>${reports.escapeHtml(info.school || '-')}</strong></div>
      <div class="detail-meta-item"><span>Guru</span><strong>${reports.escapeHtml(info.teacher || '-')}</strong></div>
      <div class="detail-meta-item"><span>Mata Pelajaran</span><strong>${reports.escapeHtml(info.subject || '-')}</strong></div>
      <div class="detail-meta-item"><span>Kelas / Fase</span><strong>${reports.escapeHtml(info.className || '-')}</strong></div>
      <div class="detail-meta-item"><span>Semester / Tahun</span><strong>${reports.escapeHtml(info.semester)} / ${reports.escapeHtml(info.year)}</strong></div>
      <div class="detail-meta-item"><span>Tanggal / Target</span><strong>${reports.escapeHtml(info.date || '-')} (${info.studentsCount || 0} siswa)</strong></div>
      <div class="detail-meta-item"><span>Bentuk &amp; ID LJK</span><strong>${shapeLabel} • ${idModeLabels[key.ljkIdMode] || idModeLabels.none}</strong></div>
      <div class="detail-meta-item"><span>Deteksi OMR &amp; Paket</span><strong>${markLabels[key.markStyle] || markLabels.auto} • ${key.packetMode === 'ab' ? '2 Paket (A & B)' : '1 Paket'}</strong></div>
      <div class="detail-meta-item"><span>KKTP &amp; Roster</span><strong>KKTP ${getKktp(exam)} • ${linkedRoster ? reports.escapeHtml(linkedRoster.className) + ' (' + linkedRoster.students.length + ' siswa)' : 'Belum ditautkan'}</strong></div>
    `;

    const sumField = (arr, f) => (arr || []).reduce((a, x) => a + (parseFloat(x && x[f]) || 0), 0);
    const rows = [
      { name: 'Pilihan Ganda (PG)', count: key.pgKeys.length, cfg: `${key.optionsCount} Opsi (A-${scoring.getOptionLetters(key.optionsCount, 3, 5, 5).slice(-1)[0]})`, sub: sumField(key.pgKeys, 'weight') },
      { name: 'PG Kompleks', count: key.pgKompleksKeys.length, cfg: `${key.pgKompleksOptionsCount} Opsi • ${key.pgKompleksScoring === 'exact' ? 'Tepat Semua' : 'Parsial'}`, sub: sumField(key.pgKompleksKeys, 'weight') },
      { name: 'Benar / Salah', count: key.benarSalahKeys.length, cfg: 'Opsi B / S', sub: sumField(key.benarSalahKeys, 'weight') },
      { name: 'Menjodohkan', count: key.menjodohkanKeys.length, cfg: `${key.menjodohkanOptionsCount} Pilihan Kanan`, sub: sumField(key.menjodohkanKeys, 'weight') },
      { name: 'Isian Singkat', count: key.isianSingkatKeys.length, cfg: 'Kunci Variasi (|)', sub: sumField(key.isianSingkatKeys, 'weight') },
      { name: 'Essay / Uraian', count: key.essayKeys.length, cfg: `Default ${key.defaultEssayBoxHeight || 4} baris/kotak`, sub: sumField(key.essayKeys, 'maxScore') }
    ];

    $('detail-types-tbody').innerHTML = rows.map(r => `
      <tr>
        <td><strong>${r.name}</strong></td>
        <td class="text-center">${r.count}</td>
        <td class="text-center">${reports.escapeHtml(r.cfg)}</td>
        <td class="text-center"><strong>${Number(r.sub.toFixed(2))}</strong></td>
      </tr>
    `).join('');

    $('detail-total-summary').textContent =
      `Total Soal: ${totalQuestionCount(key)} butir • Total Skor Maksimal: ${scoring.getMaxPossibleScore(key)} • Lembar Terunggah: ${exam.sheets.length}`;

    $('detail-ljk-preview').innerHTML = reports.buildReportHtml('template-ljk', exam);
  }

  function populateExamForm() {
    const exam = currentExam();
    if (!exam) return;
    const info = exam.examInfo;
    $('exam-editor-heading').innerHTML = `${icons.icon('school')} ${info.subject ? 'Edit Identitas Draf Ujian' : 'Identitas Draf Ujian Baru'}`;
    $('exam-school').value = info.school || '';
    $('exam-teacher').value = info.teacher || '';
    $('exam-subject').value = info.subject || '';
    $('exam-class').value = info.className || '';
    $('exam-semester').value = info.semester || 'Ganjil';
    $('exam-year').value = info.year || '2026/2027';
    $('exam-type').value = info.type || 'Penilaian Harian (PH)';
    $('exam-students-count').value = info.studentsCount || 32;
    $('exam-date').value = info.date || new Date().toISOString().split('T')[0];

    const rosterSel = $('exam-roster-select');
    if (rosterSel) {
      const rosters = Array.isArray(appState.rosters) ? appState.rosters : [];
      rosterSel.innerHTML = '<option value="">-- Tidak Ditautkan ke Roster --</option>' +
        rosters.map(r => `<option value="${reports.escapeHtml(r.id)}">${reports.escapeHtml(r.className)} (${(r.students || []).length} siswa)</option>`).join('');
      rosterSel.value = exam.rosterId || '';
    }
    $('exam-form-error').classList.add('hidden');
  }

  function saveExamIdentityFromForm(goToKeyEditor) {
    const exam = currentExam();
    if (!exam) return false;
    const errEl = $('exam-form-error');
    const rawCount = parseInt($('exam-students-count').value, 10);

    const nextInfo = {
      school: $('exam-school').value.trim(),
      teacher: $('exam-teacher').value.trim(),
      subject: $('exam-subject').value.trim(),
      className: $('exam-class').value.trim(),
      semester: $('exam-semester').value,
      year: $('exam-year').value.trim() || '2026/2027',
      type: $('exam-type').value,
      studentsCount: rawCount,
      date: $('exam-date').value || new Date().toISOString().split('T')[0]
    };

    const check = scoring.validateExamDraft(nextInfo, exam.answerKey, { requireExamInfo: true });
    const idErrors = check.errors.filter(er => er.section === 'identitas');
    if (idErrors.length > 0) {
      errEl.textContent = idErrors.map(er => er.message).join(' ');
      errEl.classList.remove('hidden');
      const firstEl = $(idErrors[0].fieldId);
      if (firstEl) firstEl.focus();
      showToast('Lengkapi semua identitas ujian yang wajib diisi.', 'error');
      return false;
    }

    errEl.classList.add('hidden');
    exam.examInfo = nextInfo;
    const rosterSel = $('exam-roster-select');
    if (rosterSel) {
      const rid = rosterSel.value || null;
      exam.rosterId = rid && getRosterById(rid) ? rid : null;
    }
    exam.updatedAt = new Date().toISOString();
    persistState();
    updateDashboard();
    showToast('Identitas draf ujian berhasil disimpan!');

    if (goToKeyEditor) {
      switchTab('kunci-jawaban');
    } else {
      openExamDetail(exam.id);
    }
    return true;
  }

  // ==========================================
  // 2. KUNCI 6 TIPE SOAL, LIVE LJK & VALIDASI
  // ==========================================
  function syncAnswerKeyDraftUI() {
    const exam = currentExam();
    if (!exam) return;
    draftAnswerKey = cloneAnswerKey(exam.answerKey);
    activeKeyPacket = 'A';

    const editable = store.isExamEditable(exam);
    $('key-locked-banner').classList.toggle('hidden', editable);
    $('key-validation-summary').classList.add('hidden');

    $('cfg-kktp').value = getKktp(exam);
    $('cfg-ljk-shape').value = draftAnswerKey.ljkOptionShape || 'circle';
    $('cfg-ljk-id-mode').value = draftAnswerKey.ljkIdMode || 'none';
    $('cfg-packet-mode').value = draftAnswerKey.packetMode || 'single';
    $('cfg-mark-style').value = draftAnswerKey.markStyle || 'auto';
    $('cfg-pgk-scoring').value = draftAnswerKey.pgKompleksScoring || 'partial';
    $('cfg-essay-default-height').value = draftAnswerKey.defaultEssayBoxHeight || 4;

    $('cfg-pg-count').value = draftAnswerKey.pgKeys.length;
    $('cfg-pg-options').value = String(draftAnswerKey.optionsCount || 5);
    $('cfg-pgk-count').value = draftAnswerKey.pgKompleksKeys.length;
    $('cfg-pgk-options').value = String(draftAnswerKey.pgKompleksOptionsCount || 5);
    $('cfg-bs-count').value = draftAnswerKey.benarSalahKeys.length;
    $('cfg-jodoh-count').value = draftAnswerKey.menjodohkanKeys.length;
    $('cfg-jodoh-options').value = String(draftAnswerKey.menjodohkanOptionsCount || 5);
    $('cfg-isian-count').value = draftAnswerKey.isianSingkatKeys.length;
    $('cfg-essay-count').value = draftAnswerKey.essayKeys.length;

    updatePacketEditorBarUI();
    renderAllKeyEditorsUI();
    calculateMaxScoreDisplay();
    setKeyEditorLockState(!editable);
    updateLiveLjkPreview(true);
  }

  function updatePacketEditorBarUI() {
    const isMulti = draftAnswerKey.packetMode === 'ab';
    if (!isMulti) activeKeyPacket = 'A';
    const bar = $('packet-editor-bar');
    if (bar) bar.classList.toggle('hidden', !isMulti);
    const btnA = $('btn-edit-packet-a');
    const btnB = $('btn-edit-packet-b');
    if (btnA) {
      btnA.classList.toggle('is-active', activeKeyPacket === 'A');
      btnA.setAttribute('aria-pressed', String(activeKeyPacket === 'A'));
    }
    if (btnB) {
      btnB.classList.toggle('is-active', activeKeyPacket === 'B');
      btnB.setAttribute('aria-pressed', String(activeKeyPacket === 'B'));
    }
  }

  function setKeyEditorLockState(locked) {
    const container = $('key-editor-fieldset');
    if (!container) return;
    container.querySelectorAll('input, select, textarea, button').forEach(el => {
      if (
        el.id === 'btn-view-active-detail' ||
        el.id === 'btn-edit-packet-a' ||
        el.id === 'btn-edit-packet-b' ||
        el.classList.contains('qtype-tab')
      ) return;
      el.disabled = locked;
    });
  }

  function switchQTypeSubTab(qtype) {
    activeQTypeTab = qtype;
    const panelMap = {
      pg: 'panel-type-pg',
      pgKompleks: 'panel-type-pgk',
      benarSalah: 'panel-type-bs',
      menjodohkan: 'panel-type-jodoh',
      isianSingkat: 'panel-type-isian',
      essay: 'panel-type-essay'
    };

    document.querySelectorAll('.qtype-tab[data-qtype]').forEach(btn => {
      const isAct = btn.dataset.qtype === qtype;
      btn.classList.toggle('is-active', isAct);
      btn.setAttribute('aria-selected', String(isAct));
    });
    Object.keys(panelMap).forEach(k => {
      const p = $(panelMap[k]);
      if (p) p.classList.toggle('hidden', k !== qtype);
    });
  }

  function calculateMaxScoreDisplay() {
    const total = scoring.getMaxPossibleScore(draftAnswerKey);
    $('key-total-max-score').textContent = total;
    return total;
  }

  function updateLiveLjkPreview(immediate) {
    const run = () => {
      const exam = currentExam();
      if (!exam) return;
      const previewHost = $('live-ljk-preview');
      if (!previewHost) return;
      previewHost.innerHTML = reports.buildReportHtml('template-ljk', {
        examInfo: exam.examInfo,
        answerKey: draftAnswerKey,
        sheets: []
      }, { batchMode: 'single', packetAssign: activeKeyPacket, absen: 1 });
    };
    if (liveLjkTimer) clearTimeout(liveLjkTimer);
    if (immediate) run();
    else liveLjkTimer = setTimeout(run, 80);
  }

  function readGlobalControlsIntoDraft() {
    const rawKktp = parseFloat($('cfg-kktp').value);
    draftAnswerKey.kktp = Number.isFinite(rawKktp) ? rawKktp : NaN;
    draftAnswerKey.ljkOptionShape = $('cfg-ljk-shape').value === 'box' ? 'box' : 'circle';
    const rawIdMode = $('cfg-ljk-id-mode').value;
    draftAnswerKey.ljkIdMode = ['none', 'binary', 'bubble2'].includes(rawIdMode) ? rawIdMode : 'none';
    const nextPktMode = $('cfg-packet-mode').value === 'ab' ? 'ab' : 'single';
    draftAnswerKey.packetMode = nextPktMode;
    if (nextPktMode === 'ab') {
      scoring.syncPacketBStructure(draftAnswerKey);
    } else {
      draftAnswerKey.packetB = null;
      activeKeyPacket = 'A';
    }
    draftAnswerKey.markStyle = $('cfg-mark-style').value || 'auto';
    draftAnswerKey.pgKompleksScoring = $('cfg-pgk-scoring').value === 'exact' ? 'exact' : 'partial';
    const rawDefH = parseInt($('cfg-essay-default-height').value, 10);
    draftAnswerKey.defaultEssayBoxHeight = Number.isFinite(rawDefH) ? rawDefH : NaN;
    updatePacketEditorBarUI();
  }

  function parseCountInputSafe(inputId, maxVal, fallbackLen) {
    const rawStr = String($(inputId).value || '').trim();
    if (rawStr === '') return fallbackLen;
    const n = parseInt(rawStr, 10);
    if (!Number.isFinite(n)) return fallbackLen;
    return Math.max(0, Math.min(maxVal, n));
  }

  function syncCountsAndOptionsIntoDraft(preserveExisting) {
    const keep = preserveExisting !== false;
    readGlobalControlsIntoDraft();

    const pgCount = parseCountInputSafe('cfg-pg-count', 100, draftAnswerKey.pgKeys.length);
    const pgOptsCount = Math.max(3, Math.min(5, parseInt($('cfg-pg-options').value, 10) || 5));
    const pgkCount = parseCountInputSafe('cfg-pgk-count', 50, draftAnswerKey.pgKompleksKeys.length);
    const pgkOptsCount = Math.max(3, Math.min(6, parseInt($('cfg-pgk-options').value, 10) || 5));
    const bsCount = parseCountInputSafe('cfg-bs-count', 50, draftAnswerKey.benarSalahKeys.length);
    const jodohCount = parseCountInputSafe('cfg-jodoh-count', 30, draftAnswerKey.menjodohkanKeys.length);
    const jodohOptsCount = Math.max(2, Math.min(8, parseInt($('cfg-jodoh-options').value, 10) || 5));
    const isianCount = parseCountInputSafe('cfg-isian-count', 30, draftAnswerKey.isianSingkatKeys.length);
    const essayCount = parseCountInputSafe('cfg-essay-count', 20, draftAnswerKey.essayKeys.length);
    const defHeight = Number.isFinite(draftAnswerKey.defaultEssayBoxHeight)
      ? Math.max(2, Math.min(15, draftAnswerKey.defaultEssayBoxHeight))
      : 4;

    $('cfg-pg-count').value = pgCount;
    $('cfg-pgk-count').value = pgkCount;
    $('cfg-bs-count').value = bsCount;
    $('cfg-jodoh-count').value = jodohCount;
    $('cfg-isian-count').value = isianCount;
    $('cfg-essay-count').value = essayCount;

    draftAnswerKey.optionsCount = pgOptsCount;
    draftAnswerKey.pgKompleksOptionsCount = pgkOptsCount;
    draftAnswerKey.menjodohkanOptionsCount = jodohOptsCount;

    const pgLetters = scoring.getOptionLetters(pgOptsCount, 3, 5, 5);
    const pgkLetters = scoring.getOptionLetters(pgkOptsCount, 3, 6, 5);
    const jodohLetters = scoring.getOptionLetters(jodohOptsCount, 2, 8, 5);

    draftAnswerKey.pgKeys = Array.from({ length: pgCount }, (_, i) => {
      const ex = keep ? draftAnswerKey.pgKeys[i] : null;
      const k = ex && pgLetters.includes(ex.key) ? ex.key : 'A';
      return { num: i + 1, key: k, weight: ex ? ex.weight : 1 };
    });
    draftAnswerKey.pgCount = pgCount;

    draftAnswerKey.pgKompleksKeys = Array.from({ length: pgkCount }, (_, i) => {
      const ex = keep ? draftAnswerKey.pgKompleksKeys[i] : null;
      const keys = ex ? (ex.keys || []).filter(v => pgkLetters.includes(v)) : ['A', 'B'].filter(v => pgkLetters.includes(v));
      return { num: i + 1, keys, weight: ex ? ex.weight : 2 };
    });
    draftAnswerKey.pgKompleksCount = pgkCount;

    draftAnswerKey.benarSalahKeys = Array.from({ length: bsCount }, (_, i) => {
      const ex = keep ? draftAnswerKey.benarSalahKeys[i] : null;
      return { num: i + 1, key: ex && (ex.key === 'B' || ex.key === 'S') ? ex.key : 'B', weight: ex ? ex.weight : 1 };
    });
    draftAnswerKey.benarSalahCount = bsCount;

    draftAnswerKey.menjodohkanKeys = Array.from({ length: jodohCount }, (_, i) => {
      const ex = keep ? draftAnswerKey.menjodohkanKeys[i] : null;
      const k = ex && jodohLetters.includes(ex.key) ? ex.key : 'A';
      return { num: i + 1, key: k, weight: ex ? ex.weight : 1 };
    });
    draftAnswerKey.menjodohkanCount = jodohCount;

    draftAnswerKey.isianSingkatKeys = Array.from({ length: isianCount }, (_, i) => {
      const ex = keep ? draftAnswerKey.isianSingkatKeys[i] : null;
      return {
        num: i + 1,
        key: ex ? ex.key : '',
        weight: ex ? ex.weight : 2,
        rubric: ex ? (ex.rubric || '') : '',
        caseSensitive: Boolean(ex && ex.caseSensitive)
      };
    });
    draftAnswerKey.isianSingkatCount = isianCount;

    draftAnswerKey.essayKeys = Array.from({ length: essayCount }, (_, i) => {
      const ex = keep ? draftAnswerKey.essayKeys[i] : null;
      return {
        num: i + 1,
        rubric: ex ? ex.rubric : '',
        maxScore: ex ? ex.maxScore : 10,
        boxHeight: ex && ex.boxHeight !== undefined ? ex.boxHeight : defHeight
      };
    });
    draftAnswerKey.essayCount = essayCount;

    if (draftAnswerKey.packetMode === 'ab') {
      scoring.syncPacketBStructure(draftAnswerKey);
    }

    renderAllKeyEditorsUI();
    calculateMaxScoreDisplay();
    updateLiveLjkPreview(true);
  }

  function renderAllKeyEditorsUI() {
    const keySet = getActiveEditingKeySet();
    $('pill-count-pg').textContent = keySet.pgKeys.length;
    $('pill-count-pgk').textContent = keySet.pgKompleksKeys.length;
    $('pill-count-bs').textContent = keySet.benarSalahKeys.length;
    $('pill-count-jodoh').textContent = keySet.menjodohkanKeys.length;
    $('pill-count-isian').textContent = keySet.isianSingkatKeys.length;
    $('pill-count-essay').textContent = keySet.essayKeys.length;

    // 1. PG
    const pgLetters = scoring.getOptionLetters(draftAnswerKey.optionsCount, 3, 5, 5);
    $('pg-key-grid').innerHTML = keySet.pgKeys.length === 0
      ? '<p class="section-subtitle">Tidak ada soal pilihan ganda.</p>'
      : keySet.pgKeys.map((item, idx) => `
          <div class="pg-key-row" id="pg-row-${idx}">
            <span class="pg-key-num tabular">#${item.num}</span>
            <div class="opt-btn-group" role="group" aria-label="Kunci PG ${item.num}">
              ${pgLetters.map(opt => `
                <button type="button" class="opt-btn ${item.key === opt ? 'is-selected' : ''}" data-action="set-pg-key" data-idx="${idx}" data-opt="${opt}" aria-pressed="${item.key === opt}">${opt}</button>
              `).join('')}
            </div>
            <label class="weight-inline">
              <span>Bbt</span>
              <input id="pg-weight-${idx}" type="number" class="weight-input tabular" step="0.5" min="0" value="${item.weight}" data-action="set-pg-weight" data-idx="${idx}" />
            </label>
          </div>
        `).join('');

    // 2. PG Kompleks
    const pgkLetters = scoring.getOptionLetters(draftAnswerKey.pgKompleksOptionsCount, 3, 6, 5);
    $('pgk-key-grid').innerHTML = keySet.pgKompleksKeys.length === 0
      ? '<p class="section-subtitle">Tidak ada soal PG Kompleks. Atur jumlahnya di atas lalu klik Terapkan.</p>'
      : keySet.pgKompleksKeys.map((item, idx) => `
          <div class="pg-key-row" id="pgk-row-${idx}">
            <span class="pg-key-num tabular">PGK #${item.num}</span>
            <div class="opt-btn-group" role="group" aria-label="Multi kunci PGK ${item.num}">
              ${pgkLetters.map(opt => {
                const picked = (item.keys || []).includes(opt);
                return `<button type="button" class="opt-btn ${picked ? 'is-selected' : ''}" data-action="toggle-pgk-key" data-idx="${idx}" data-opt="${opt}" aria-pressed="${picked}">${opt}</button>`;
              }).join('')}
            </div>
            <label class="weight-inline">
              <span>Bbt</span>
              <input id="pgk-weight-${idx}" type="number" class="weight-input tabular" step="0.5" min="0" value="${item.weight}" data-action="set-pgk-weight" data-idx="${idx}" />
            </label>
          </div>
        `).join('');

    // 3. Benar / Salah
    $('bs-key-grid').innerHTML = keySet.benarSalahKeys.length === 0
      ? '<p class="section-subtitle">Tidak ada soal Benar/Salah. Atur jumlahnya di atas lalu klik Terapkan.</p>'
      : keySet.benarSalahKeys.map((item, idx) => `
          <div class="pg-key-row" id="bs-row-${idx}">
            <span class="pg-key-num tabular">B/S #${item.num}</span>
            <div class="opt-btn-group" role="group" aria-label="Kunci Benar Salah ${item.num}">
              <button type="button" class="opt-btn ${item.key === 'B' ? 'is-selected' : ''}" data-action="set-bs-key" data-idx="${idx}" data-opt="B" aria-pressed="${item.key === 'B'}" style="min-width: 72px;">Benar</button>
              <button type="button" class="opt-btn ${item.key === 'S' ? 'is-selected' : ''}" data-action="set-bs-key" data-idx="${idx}" data-opt="S" aria-pressed="${item.key === 'S'}" style="min-width: 72px;">Salah</button>
            </div>
            <label class="weight-inline">
              <span>Bbt</span>
              <input id="bs-weight-${idx}" type="number" class="weight-input tabular" step="0.5" min="0" value="${item.weight}" data-action="set-bs-weight" data-idx="${idx}" />
            </label>
          </div>
        `).join('');

    // 4. Menjodohkan
    const jodohLetters = scoring.getOptionLetters(draftAnswerKey.menjodohkanOptionsCount, 2, 8, 5);
    $('jodoh-key-grid').innerHTML = keySet.menjodohkanKeys.length === 0
      ? '<p class="section-subtitle">Tidak ada soal Menjodohkan. Atur jumlahnya di atas lalu klik Terapkan.</p>'
      : keySet.menjodohkanKeys.map((item, idx) => `
          <div class="pg-key-row" id="jodoh-row-${idx}">
            <span class="pg-key-num tabular">Jdh #${item.num}</span>
            <div class="opt-btn-group" role="group" aria-label="Kunci Menjodohkan ${item.num}">
              ${jodohLetters.map(opt => `
                <button type="button" class="opt-btn ${item.key === opt ? 'is-selected' : ''}" data-action="set-jodoh-key" data-idx="${idx}" data-opt="${opt}" aria-pressed="${item.key === opt}">${opt}</button>
              `).join('')}
            </div>
            <label class="weight-inline">
              <span>Bbt</span>
              <input id="jodoh-weight-${idx}" type="number" class="weight-input tabular" step="0.5" min="0" value="${item.weight}" data-action="set-jodoh-weight" data-idx="${idx}" />
            </label>
          </div>
        `).join('');

    // 5. Isian Singkat
    $('isian-key-list').innerHTML = keySet.isianSingkatKeys.length === 0
      ? '<p class="section-subtitle">Tidak ada soal Isian Singkat. Atur jumlahnya di atas lalu klik Terapkan.</p>'
      : keySet.isianSingkatKeys.map((item, idx) => `
          <div class="essay-key-card">
            <div class="field">
              <span class="sub-title" style="font-size: 0.9rem;">Isian Singkat #${item.num}</span>
              <label class="field-label" style="margin-top: 6px;" for="isian-weight-${idx}">Bobot</label>
              <input id="isian-weight-${idx}" type="number" min="0" max="100" step="0.5" value="${item.weight}" class="field-input tabular" data-action="set-isian-weight" data-idx="${idx}" />
              <label class="checkbox-row">
                <input type="checkbox" ${item.caseSensitive ? 'checked' : ''} data-action="set-isian-case" data-idx="${idx}" />
                <span>Peka huruf besar/kecil</span>
              </label>
            </div>
            <div style="display: flex; flex-direction: column; gap: 10px;">
              <div class="field">
                <label class="field-label" for="isian-key-${idx}">Kunci Jawaban * (pisahkan variasi dengan |)</label>
                <input id="isian-key-${idx}" type="text" value="${reports.escapeHtml(item.key)}" placeholder="Contoh: Fotosintesis | Reaksi terang" class="field-input" data-action="set-isian-key" data-idx="${idx}" />
              </div>
              <div class="field">
                <label class="field-label">Catatan / Rubrik Opsional</label>
                <input type="text" value="${reports.escapeHtml(item.rubric || '')}" placeholder="Catatan tambahan penilaian guru..." class="field-input" data-action="set-isian-rubric" data-idx="${idx}" />
              </div>
            </div>
          </div>
        `).join('');

    // 6. Essay (with boxHeight per item!)
    $('essay-key-list').innerHTML = keySet.essayKeys.length === 0
      ? '<p class="section-subtitle">Tidak ada soal essay.</p>'
      : keySet.essayKeys.map((item, idx) => `
          <div class="essay-key-card">
            <div style="display: flex; flex-direction: column; gap: 8px;">
              <span class="sub-title" style="font-size: 0.9rem;">Soal Essay #${item.num}</span>
              <div class="field">
                <label class="field-label" for="essay-max-${idx}">Skor Maksimal *</label>
                <input id="essay-max-${idx}" type="number" min="0" max="100" step="0.5" value="${item.maxScore}" class="field-input tabular" data-action="set-essay-max" data-idx="${idx}" />
              </div>
              <div class="field">
                <label class="field-label" for="essay-height-${idx}">Tinggi Kotak (2–15 Baris)</label>
                <input id="essay-height-${idx}" type="number" min="2" max="15" step="1" value="${Number.isFinite(item.boxHeight) ? item.boxHeight : ''}" class="field-input tabular" data-action="set-essay-height" data-idx="${idx}" />
              </div>
            </div>
            <div class="field">
              <label class="field-label" for="essay-rubric-${idx}">Kunci Jawaban / Rubrik Penilaian *</label>
              <textarea id="essay-rubric-${idx}" rows="3" class="field-textarea" data-action="set-essay-rubric" data-idx="${idx}" placeholder="Tuliskan kata kunci, langkah penyelesaian, atau kriteria penskoran...">${reports.escapeHtml(item.rubric)}</textarea>
            </div>
          </div>
        `).join('');
  }

  function showValidationErrors(errors) {
    const box = $('key-validation-summary');
    const list = $('key-validation-list');
    list.innerHTML = errors.map(er => `
      <li>
        <button type="button" class="validation-link" data-err-section="${reports.escapeHtml(er.section)}" data-err-field="${reports.escapeHtml(er.fieldId)}" data-err-packet="${reports.escapeHtml(er.packet || 'A')}">
          ${reports.escapeHtml(er.message)}
        </button>
      </li>
    `).join('');
    box.classList.remove('hidden');
    box.focus();
  }

  function saveAnswerKeyWithValidation() {
    const exam = currentExam();
    if (!exam) return false;
    if (!store.isExamEditable(exam)) {
      showToast('Struktur soal ujian ini terkunci karena sudah memiliki lembar pindaian. Gunakan Duplikat Draf.', 'warning');
      return false;
    }

    // Guard against blank count fields silently wiping an existing section's keys/rubrics
    const countFields = [
      { id: 'cfg-pg-count', label: 'Jumlah soal PG' },
      { id: 'cfg-pgk-count', label: 'Jumlah soal PG Kompleks' },
      { id: 'cfg-bs-count', label: 'Jumlah soal Benar/Salah' },
      { id: 'cfg-jodoh-count', label: 'Jumlah soal Menjodohkan' },
      { id: 'cfg-isian-count', label: 'Jumlah soal Isian Singkat' },
      { id: 'cfg-essay-count', label: 'Jumlah soal Essay' }
    ];
    const blankCountErrors = countFields
      .filter(f => String($(f.id).value || '').trim() === '')
      .map(f => ({ section: 'global', fieldId: f.id, message: `${f.label} tidak boleh kosong (isi 0 jika tidak digunakan).` }));

    if (blankCountErrors.length > 0) {
      showValidationErrors(blankCountErrors);
      showToast('Jumlah soal tidak boleh dikosongkan sebelum menyimpan.', 'error');
      return false;
    }

    // Sync any counts/options typed directly without clicking Terapkan
    const desiredPg = parseCountInputSafe('cfg-pg-count', 100, draftAnswerKey.pgKeys.length);
    const desiredPgk = parseCountInputSafe('cfg-pgk-count', 50, draftAnswerKey.pgKompleksKeys.length);
    const desiredBs = parseCountInputSafe('cfg-bs-count', 50, draftAnswerKey.benarSalahKeys.length);
    const desiredJodoh = parseCountInputSafe('cfg-jodoh-count', 30, draftAnswerKey.menjodohkanKeys.length);
    const desiredIsian = parseCountInputSafe('cfg-isian-count', 30, draftAnswerKey.isianSingkatKeys.length);
    const desiredEssay = parseCountInputSafe('cfg-essay-count', 20, draftAnswerKey.essayKeys.length);
    if (
      desiredPg !== draftAnswerKey.pgKeys.length ||
      desiredPgk !== draftAnswerKey.pgKompleksKeys.length ||
      desiredBs !== draftAnswerKey.benarSalahKeys.length ||
      desiredJodoh !== draftAnswerKey.menjodohkanKeys.length ||
      desiredIsian !== draftAnswerKey.isianSingkatKeys.length ||
      desiredEssay !== draftAnswerKey.essayKeys.length ||
      parseInt($('cfg-pg-options').value, 10) !== draftAnswerKey.optionsCount ||
      parseInt($('cfg-pgk-options').value, 10) !== draftAnswerKey.pgKompleksOptionsCount ||
      parseInt($('cfg-jodoh-options').value, 10) !== draftAnswerKey.menjodohkanOptionsCount
    ) {
      syncCountsAndOptionsIntoDraft(true);
    } else {
      readGlobalControlsIntoDraft();
    }

    const validation = scoring.validateExamDraft(exam.examInfo, draftAnswerKey, { requireExamInfo: false });
    if (!validation.valid) {
      showValidationErrors(validation.errors);
      showToast(`Terdapat ${validation.errors.length} kesalahan validasi sebelum simpan.`, 'error');
      return false;
    }

    $('key-validation-summary').classList.add('hidden');
    exam.answerKey = cloneAnswerKey(draftAnswerKey);
    exam.updatedAt = new Date().toISOString();
    exam.sheets.forEach(sheet => {
      scoring.normalizeSheetArrays(sheet, exam.answerKey);
      scoring.recalculateSheetScore(sheet, exam.answerKey);
    });

    persistState();
    updateDashboard();
    showToast('Validasi lulus! Draf & kunci jawaban berhasil disimpan.');
    return true;
  }

  // ==========================================
  // 3. UPLOAD, PDF EXTRACTION & CAMERA
  // ==========================================
  function readFileAsDataURL(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  }

  function compressImageDataUrl(dataUrl, maxDim, quality) {
    const limit = maxDim || 1600;
    const q = quality || 0.82;
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        let w = img.naturalWidth || img.width;
        let h = img.naturalHeight || img.height;
        if (w > limit || h > limit) {
          const scale = limit / Math.max(w, h);
          w = Math.round(w * scale);
          h = Math.round(h * scale);
        }
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/jpeg', q));
      };
      img.onerror = () => resolve(dataUrl);
      img.src = dataUrl;
    });
  }

  function rotateImageDataUrlByDegrees(dataUrl, deg) {
    const norm = ((parseInt(deg, 10) || 0) % 360 + 360) % 360;
    if (norm === 0) return Promise.resolve(dataUrl);
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        const w = img.naturalWidth || img.width;
        const h = img.naturalHeight || img.height;
        const swap = norm === 90 || norm === 270;
        const canvas = document.createElement('canvas');
        canvas.width = swap ? h : w;
        canvas.height = swap ? w : h;
        const ctx = canvas.getContext('2d');
        ctx.translate(canvas.width / 2, canvas.height / 2);
        ctx.rotate((norm * Math.PI) / 180);
        ctx.drawImage(img, -w / 2, -h / 2);
        resolve(canvas.toDataURL('image/jpeg', 0.85));
      };
      img.onerror = reject;
      img.src = dataUrl;
    });
  }

  function rotateImageDataUrl90(dataUrl) {
    return rotateImageDataUrlByDegrees(dataUrl, 90);
  }

  function rotateCornersCW(corners, imgW, imgH, deg, scaleFactor) {
    if (!corners) return null;
    const norm = ((parseInt(deg, 10) || 0) % 360 + 360) % 360;
    const k = Number.isFinite(scaleFactor) && scaleFactor > 0 ? scaleFactor : 1;
    const mapPt = (pt) => {
      let rx = pt.x;
      let ry = pt.y;
      if (norm === 90) { rx = imgH - pt.y; ry = pt.x; }
      else if (norm === 180) { rx = imgW - pt.x; ry = imgH - pt.y; }
      else if (norm === 270) { rx = pt.y; ry = imgW - pt.x; }
      return { x: Number((rx * k).toFixed(2)), y: Number((ry * k).toFixed(2)) };
    };
    return {
      tl: mapPt(corners.tl),
      tr: mapPt(corners.tr),
      br: mapPt(corners.br),
      bl: mapPt(corners.bl)
    };
  }

  function addSheetToQueue(fileName, imageData, pdfDataUrl, options) {
    const exam = currentExam();
    if (!exam) return null;
    const opts = options || {};
    const fallbackName = String(fileName || 'Lembar').replace(/\.[^/.]+$/, '');
    const studentName = opts.studentName ? String(opts.studentName).trim() : fallbackName;

    const newSheet = {
      id: 'sheet_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7),
      fileName: fileName || 'Lembar.jpg',
      imageData: imageData || null,
      pdfDataUrl: pdfDataUrl || null,
      processed: false,
      verified: false,
      omrMode: 'manual',
      omrCorners: null,
      detectedRotation: 0,
      detectedAbsen: null,
      idConfidence: 'none',
      packet: 'A',
      packetConfidence: 'none',
      rosterStudentId: null,
      studentName: studentName || 'Lembar',
      studentNumber: '',
      studentClass: exam.examInfo.className || '',
      pgAnswers: [], pgFlags: [], pgMarks: [],
      pgKompleksAnswers: [], pgKompleksFlags: [], pgKompleksMarks: [],
      benarSalahAnswers: [], benarSalahFlags: [], benarSalahMarks: [],
      menjodohkanAnswers: [], menjodohkanFlags: [], menjodohkanMarks: [],
      isianSingkatAnswers: [], isianSingkatScores: [], isianSingkatAutoNotes: [],
      essayAnswers: [], essayScores: [], essayAiNotes: [],
      stats: {}
    };

    scoring.normalizeSheetArrays(newSheet, exam.answerKey);
    scoring.recalculateSheetScore(newSheet, exam.answerKey);
    exam.sheets.push(newSheet);
    if (!opts.silent) {
      persistState();
      renderScanQueue();
      updateBadges();
    }
    return newSheet;
  }

  async function handleImageUpload(event) {
    const files = Array.from(event.target.files || []);
    if (files.length === 0) return;

    let addedCount = 0;
    for (const file of files) {
      try {
        const rawUrl = await readFileAsDataURL(file);
        const compressed = await compressImageDataUrl(rawUrl, 1600, 0.82);
        addSheetToQueue(file.name, compressed, null, { silent: true });
        addedCount++;
      } catch (_err) {
        showToast(`Gagal membaca foto ${file.name}.`, 'error');
      }
    }
    event.target.value = '';
    if (addedCount > 0) {
      await persistState();
      renderScanQueue();
      updateBadges();
      showToast(`${addedCount} foto lembar jawaban ditambahkan ke antrean.`);
    }
  }

  async function handlePdfUpload(event) {
    const file = event.target.files && event.target.files[0];
    if (!file) return;

    try {
      showToast('Mengekstrak halaman scan PDF secara offline...', 'warning');
      const buffer = await file.arrayBuffer();
      const extracted = pdfExtract.extractImagesFromPdfBuffer(buffer, 4096);
      const baseName = file.name.replace(/\.[^/.]+$/, '');

      if (extracted.pageCount > 0) {
        for (let i = 0; i < extracted.jpegs.length; i++) {
          const blob = new Blob([extracted.jpegs[i]], { type: 'image/jpeg' });
          const rawUrl = await readFileAsDataURL(blob);
          const compressed = await compressImageDataUrl(rawUrl, 1600, 0.82);
          const pageLabel = `${baseName} - Hal ${i + 1}`;
          addSheetToQueue(`${pageLabel}.jpg`, compressed, null, { silent: true, studentName: pageLabel });
        }
        await persistState();
        renderScanQueue();
        updateBadges();
        showToast(`Berhasil mengekstrak ${extracted.pageCount} halaman scan dari PDF!`);
      } else {
        const pdfUrl = await readFileAsDataURL(file);
        const sheet = addSheetToQueue(file.name, null, pdfUrl, { silent: true, studentName: baseName });
        sheet.processed = true;
        await persistState();
        renderScanQueue();
        updateBadges();
        showToast('PDF bukan hasil scan gambar (JPEG). Dokumen tetap dimasukkan untuk koreksi berdampingan.', 'warning');
      }
    } catch (_err) {
      showToast('Gagal memproses file PDF. Pastikan berkas tidak rusak.', 'error');
    }
    event.target.value = '';
  }

  function playCaptureBeep() {
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = 880;
      gain.gain.value = 0.12;
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.09);
      setTimeout(() => { try { ctx.close(); } catch (_e) { /* ignore */ } }, 180);
    } catch (_err) { /* ignore autoplay restriction */ }
  }

  function setCameraLockStatus(text, stateCls) {
    const pill = $('camera-lock-status');
    if (!pill) return;
    pill.textContent = text;
    pill.className = 'camera-lock-pill' + (stateCls ? ' ' + stateCls : '');
  }

  function clearCameraOverlay() {
    const ov = $('camera-overlay');
    if (!ov) return;
    const ctx = ov.getContext('2d');
    if (ctx) ctx.clearRect(0, 0, ov.width, ov.height);
  }

  function stopCameraAutoLoop() {
    if (cameraAutoTimer) {
      clearTimeout(cameraAutoTimer);
      cameraAutoTimer = null;
    }
    cameraLastCorners = null;
    cameraStableFrames = 0;
    clearCameraOverlay();
    setCameraLockStatus('Mencari 4 sudut LJK...', '');
  }

  function startCameraAutoLoop(sessionToken) {
    stopCameraAutoLoop();
    if (!cameraWorkCanvas) cameraWorkCanvas = document.createElement('canvas');

    const tick = () => {
      if (!cameraStream || sessionToken !== cameraSessionToken) {
        stopCameraAutoLoop();
        return;
      }
      const video = $('camera-video');
      const overlay = $('camera-overlay');
      if (video && overlay && video.videoWidth && video.videoHeight && !isCapturingCamera) {
        const maxW = 640;
        const scale = Math.min(1, maxW / video.videoWidth);
        const w = Math.max(64, Math.round(video.videoWidth * scale));
        const h = Math.max(64, Math.round(video.videoHeight * scale));
        cameraWorkCanvas.width = w;
        cameraWorkCanvas.height = h;
        const wCtx = cameraWorkCanvas.getContext('2d');
        wCtx.drawImage(video, 0, 0, w, h);
        const imgData = wCtx.getImageData(0, 0, w, h);

        overlay.width = w;
        overlay.height = h;
        const oCtx = overlay.getContext('2d');
        oCtx.clearRect(0, 0, w, h);

        const corners = omr.detectFiducialCorners(imgData);
        if (!corners) {
          cameraLastCorners = null;
          cameraStableFrames = 0;
          setCameraLockStatus('Mencari 4 sudut LJK...', '');
        } else {
          const sharpness = omr.computeFrameSharpness(imgData);
          let stable = false;
          if (cameraLastCorners) {
            const maxShift = Math.max(
              Math.hypot(corners.tl.x - cameraLastCorners.tl.x, corners.tl.y - cameraLastCorners.tl.y),
              Math.hypot(corners.tr.x - cameraLastCorners.tr.x, corners.tr.y - cameraLastCorners.tr.y),
              Math.hypot(corners.br.x - cameraLastCorners.br.x, corners.br.y - cameraLastCorners.br.y),
              Math.hypot(corners.bl.x - cameraLastCorners.bl.x, corners.bl.y - cameraLastCorners.bl.y)
            );
            stable = maxShift < 18;
          }
          cameraLastCorners = corners;

          if (sharpness < 18) {
            cameraStableFrames = 0;
            setCameraLockStatus('Foto buram — dekatkan & fokuskan', 'is-tracking');
          } else if (stable) {
            cameraStableFrames++;
            setCameraLockStatus(
              cameraStableFrames >= 3 ? 'Terkunci! Menjepret...' : `Tahan stabil (${cameraStableFrames}/3)...`,
              cameraStableFrames >= 3 ? 'is-locked' : 'is-tracking'
            );
          } else {
            cameraStableFrames = 1;
            setCameraLockStatus('4 sudut terdeteksi — tahan stabil...', 'is-tracking');
          }

          oCtx.strokeStyle = cameraStableFrames >= 3 ? '#10b981' : '#f59e0b';
          oCtx.lineWidth = 3;
          oCtx.beginPath();
          oCtx.moveTo(corners.tl.x, corners.tl.y);
          oCtx.lineTo(corners.tr.x, corners.tr.y);
          oCtx.lineTo(corners.br.x, corners.br.y);
          oCtx.lineTo(corners.bl.x, corners.bl.y);
          oCtx.closePath();
          oCtx.stroke();
          [corners.tl, corners.tr, corners.br, corners.bl].forEach(pt => {
            oCtx.beginPath();
            oCtx.arc(pt.x, pt.y, 7, 0, Math.PI * 2);
            oCtx.fillStyle = cameraStableFrames >= 3 ? '#10b981' : '#f59e0b';
            oCtx.fill();
          });

          const autoChk = $('cfg-camera-autocapture');
          const now = Date.now();
          if (autoChk && autoChk.checked && cameraStableFrames >= 3 && now - cameraLastCaptureTs >= 2500) {
            cameraLastCaptureTs = now;
            cameraStableFrames = 0;
            playCaptureBeep();
            captureCameraPhoto();
          }
        }
      }
      cameraAutoTimer = setTimeout(tick, 250);
    };

    cameraAutoTimer = setTimeout(tick, 250);
  }

  async function startCameraWithFacing(facingMode) {
    stopCamera(false);
    const myToken = ++cameraSessionToken;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      showToast('Kamera live browser tidak tersedia di konteks ini. Membuka kamera perangkat...', 'warning');
      $('native-camera-input').click();
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: facingMode }, width: { ideal: 1280 }, height: { ideal: 720 } }
      });
      // Guard against tab switch or stopCamera() occurring while permission dialog was open
      if (myToken !== cameraSessionToken || activeTab !== 'scan-jawaban') {
        stream.getTracks().forEach(t => t.stop());
        return;
      }
      cameraStream = stream;
      const video = $('camera-video');
      video.srcObject = cameraStream;
      $('camera-panel').classList.remove('hidden');
      startCameraAutoLoop(myToken);
    } catch (_err) {
      if (myToken !== cameraSessionToken) return;
      showToast('Izin kamera ditolak/tidak tersedia. Gunakan unggah foto atau kamera perangkat.', 'warning');
      $('native-camera-input').click();
    }
  }

  function toggleCameraScanner() {
    const panel = $('camera-panel');
    if (!panel.classList.contains('hidden')) {
      stopCamera(true);
      return;
    }
    startCameraWithFacing(cameraFacingMode);
  }

  function swapCameraFacing() {
    cameraFacingMode = cameraFacingMode === 'environment' ? 'user' : 'environment';
    startCameraWithFacing(cameraFacingMode);
  }

  function stopCamera(hidePanel) {
    cameraSessionToken++;
    stopCameraAutoLoop();
    if (cameraStream) {
      cameraStream.getTracks().forEach(t => t.stop());
      cameraStream = null;
    }
    const video = $('camera-video');
    if (video) video.srcObject = null;
    if (hidePanel !== false) {
      const panel = $('camera-panel');
      if (panel) panel.classList.add('hidden');
    }
  }

  async function captureCameraPhoto() {
    if (isCapturingCamera) return;
    const video = $('camera-video');
    if (!video || !video.videoWidth) {
      showToast('Kamera belum siap. Tunggu sebentar.', 'warning');
      return;
    }
    isCapturingCamera = true;
    try {
      const canvas = $('camera-canvas');
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      canvas.getContext('2d').drawImage(video, 0, 0);
      const rawUrl = canvas.toDataURL('image/jpeg', 0.88);
      const compressed = await compressImageDataUrl(rawUrl, 1600, 0.82);
      const ts = new Date().toLocaleTimeString('id-ID').replace(/[:.]/g, '-');
      addSheetToQueue(`Kamera_${ts}.jpg`, compressed, null);
      showToast('Foto lembar jawaban berhasil dijepret!');
    } finally {
      isCapturingCamera = false;
    }
  }

  function renderScanQueue() {
    const exam = currentExam();
    const sheets = exam ? exam.sheets : [];
    const grid = $('scan-queue-grid');
    $('queue-count').textContent = sheets.length;

    if (sheets.length === 0) {
      grid.innerHTML = `
        <div class="empty-state" style="grid-column: 1 / -1;">
          <p class="section-subtitle">Belum ada lembar jawaban yang diunggah untuk ujian aktif. Silakan upload foto/PDF, gunakan kamera, atau tambah input manual.</p>
        </div>
      `;
      return;
    }

    grid.innerHTML = sheets.map(sheet => {
      const badgeCls = sheet.verified ? 'badge-emerald' : (sheet.processed ? 'badge-amber' : 'badge-slate');
      const badgeText = sheet.verified ? 'Terverifikasi' : (sheet.processed ? 'Siap Koreksi' : 'Menunggu OMR');
      const thumbHtml = sheet.imageData
        ? `<img src="${reports.escapeHtml(sheet.imageData)}" alt="Pratinjau ${reports.escapeHtml(sheet.studentName)}" loading="lazy" />`
        : icons.icon(sheet.pdfDataUrl ? 'pdf' : 'fileText', 'icon-xl');

      return `
        <article class="queue-card">
          <div class="queue-thumb">
            ${thumbHtml}
            <span class="badge ${badgeCls} queue-thumb-badge">${badgeText}</span>
          </div>
          <div class="queue-body">
            <div>
              <h4 class="queue-name">${reports.escapeHtml(sheet.studentName)}</h4>
              <p class="queue-file">${reports.escapeHtml(sheet.fileName)}</p>
            </div>
            <div class="queue-actions">
              <button type="button" class="btn btn-navy btn-sm" data-action="review-sheet" data-id="${reports.escapeHtml(sheet.id)}">
                ${icons.icon('pen', 'icon-sm')} Periksa
              </button>
              <button type="button" class="btn btn-danger-soft btn-sm" data-action="delete-sheet" data-id="${reports.escapeHtml(sheet.id)}" aria-label="Hapus lembar ${reports.escapeHtml(sheet.studentName)}">
                ${icons.icon('trash', 'icon-sm')}
              </button>
            </div>
          </div>
        </article>
      `;
    }).join('');
  }

  function deleteSheet(id) {
    const exam = currentExam();
    if (!exam) return;
    exam.sheets = exam.sheets.filter(s => s.id !== id);
    if (activeReviewSheetId === id) activeReviewSheetId = null;
    persistState();
    renderScanQueue();
    updateBadges();
    updateDashboard();
    showToast('Lembar jawaban dihapus.');
  }

  // Manual Entry Modal
  function openManualEntryModal() {
    const exam = currentExam();
    $('manual-class').value = (exam && exam.examInfo.className) || '';
    $('manual-entry-modal').classList.remove('hidden');
    $('manual-name').focus();
  }

  function closeManualEntryModal() {
    $('manual-entry-modal').classList.add('hidden');
  }

  function handleManualEntrySubmit(e) {
    e.preventDefault();
    const exam = currentExam();
    if (!exam) return;
    const name = $('manual-name').value.trim();
    if (!name) {
      showToast('Nama siswa wajib diisi!', 'error');
      return;
    }
    const num = $('manual-id').value.trim();
    const cls = $('manual-class').value.trim() || exam.examInfo.className || '';

    const sheet = addSheetToQueue(`Manual_${name}`, null, null, { studentName: name, silent: true });
    sheet.studentNumber = num;
    sheet.studentClass = cls;
    sheet.processed = true;
    sheet.omrMode = 'manual';

    $('manual-name').value = '';
    $('manual-id').value = '';
    closeManualEntryModal();
    persistState();
    renderScanQueue();
    updateBadges();
    openSheetForReview(sheet.id);
  }

  // ==========================================
  // 4. MULTI-MARK LOCAL OMR PIPELINE
  // ==========================================
  function loadImageDataForOmr(dataUrl, maxWidth) {
    const limit = maxWidth || 1000;
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        const naturalW = img.naturalWidth || img.width;
        const naturalH = img.naturalHeight || img.height;
        let w = naturalW;
        let h = naturalH;
        if (w > limit) {
          const s = limit / w;
          w = Math.round(w * s);
          h = Math.round(h * s);
        }
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, w, h);
        const imgData = ctx.getImageData(0, 0, w, h);
        imgData._naturalWidth = naturalW;
        imgData._naturalHeight = naturalH;
        resolve(imgData);
      };
      img.onerror = reject;
      img.src = dataUrl;
    });
  }

  async function analyzeSingleSheetLocally(sheet, manualCorners, targetExam) {
    const exam = targetExam || currentExam();
    if (!exam) return;
    const key = exam.answerKey;
    scoring.normalizeSheetArrays(sheet, key);

    const hasOmr = key.pgKeys.length + key.pgKompleksKeys.length + key.benarSalahKeys.length + key.menjodohkanKeys.length > 0 ||
      key.ljkIdMode === 'binary' || key.ljkIdMode === 'bubble2' || key.packetMode === 'ab';
    if (sheet.imageData && hasOmr) {
      try {
        const imgData = await loadImageDataForOmr(sheet.imageData, 1000);
        const omrRes = omr.analyzeOmrImageData(imgData, key, manualCorners || null);
        sheet.omrMode = omrRes.omrMode;
        sheet.omrCorners = omrRes.corners;
        sheet.detectedRotation = omrRes.detectedRotation || 0;
        sheet.detectedAbsen = omrRes.detectedAbsen || null;
        sheet.idConfidence = omrRes.idConfidence || 'none';
        sheet.packetConfidence = omrRes.packetConfidence || 'none';
        // During manual recalibration, keep teacher's selected packet unless OMR confidently detects a packet
        if (omrRes.packetConfidence === 'ok' || !manualCorners) {
          sheet.packet = omrRes.packet === 'B' ? 'B' : 'A';
        }
        sheet.pgAnswers = omrRes.pgAnswers;
        sheet.pgFlags = omrRes.pgFlags;
        sheet.pgMarks = omrRes.pgMarks;
        sheet.pgKompleksAnswers = omrRes.pgKompleksAnswers;
        sheet.pgKompleksFlags = omrRes.pgKompleksFlags;
        sheet.pgKompleksMarks = omrRes.pgKompleksMarks;
        sheet.benarSalahAnswers = omrRes.benarSalahAnswers;
        sheet.benarSalahFlags = omrRes.benarSalahFlags;
        sheet.benarSalahMarks = omrRes.benarSalahMarks;
        sheet.menjodohkanAnswers = omrRes.menjodohkanAnswers;
        sheet.menjodohkanFlags = omrRes.menjodohkanFlags;
        sheet.menjodohkanMarks = omrRes.menjodohkanMarks;

        // Auto-match detected absen against linked Class Roster; clear stale rosterStudentId on failed re-scan
        if (sheet.idConfidence === 'ok' && sheet.detectedAbsen) {
          const roster = getExamRoster(exam);
          const matched = roster ? store.matchStudentByAbsen(roster, sheet.detectedAbsen) : null;
          if (matched) {
            sheet.studentName = matched.name;
            sheet.studentNumber = matched.nisn || String(matched.absen).padStart(2, '0');
            sheet.studentClass = roster.className || exam.examInfo.className || '';
            sheet.rosterStudentId = matched.id;
          } else {
            sheet.rosterStudentId = null;
            sheet.studentNumber = String(sheet.detectedAbsen).padStart(2, '0');
          }
        } else if (key.ljkIdMode !== 'none') {
          sheet.rosterStudentId = null;
        }

        // Auto-straighten rotated scans and rescale omrCorners into post-rotation OMR coordinate space
        if (!manualCorners && sheet.detectedRotation && sheet.detectedRotation !== 0) {
          try {
            const natW = imgData._naturalWidth || imgData.width;
            const natH = imgData._naturalHeight || imgData.height;
            const swap = sheet.detectedRotation === 90 || sheet.detectedRotation === 270;
            const preScale = Math.min(1, 1000 / natW);
            const postNatW = swap ? natH : natW;
            const postScale = Math.min(1, 1000 / postNatW);
            const cornerRescale = preScale > 0 ? postScale / preScale : 1;

            sheet.imageData = await rotateImageDataUrlByDegrees(sheet.imageData, sheet.detectedRotation);
            if (sheet.omrCorners) {
              sheet.omrCorners = rotateCornersCW(sheet.omrCorners, imgData.width, imgData.height, sheet.detectedRotation, cornerRescale);
            }
          } catch (_rotErr) { /* keep original image if rotation fails */ }
        }
      } catch (_err) {
        sheet.omrMode = 'manual';
      }
    } else {
      sheet.omrMode = 'manual';
    }

    for (let j = 0; j < key.essayKeys.length; j++) {
      if (!sheet.essayAiNotes[j]) {
        sheet.essayAiNotes[j] = 'Silakan baca foto lembar di samping, isi transkrip (opsional) atau tentukan skor manual guru.';
      }
    }

    sheet.processed = true;
    scoring.normalizeSheetArrays(sheet, key);
    scoring.recalculateSheetScore(sheet, key);
  }

  async function processAllQueuedSheets() {
    if (isProcessingOmr) return;
    const exam = currentExam();
    if (!exam) return;
    const unprocessed = exam.sheets.filter(s => !s.processed && !s.verified && s.imageData);
    if (unprocessed.length === 0) {
      showToast('Semua lembar gambar sudah diproses/terverifikasi atau tidak ada gambar baru.', 'warning');
      return;
    }

    isProcessingOmr = true;
    const processBtn = $('btn-process-all');
    if (processBtn) processBtn.disabled = true;

    const progressBox = $('ocr-progress-box');
    const progressBar = $('ocr-progress-bar');
    const progressPct = $('ocr-progress-pct');
    const progressLabel = $('ocr-progress-label');
    progressBox.classList.remove('hidden');

    try {
      let autoCount = 0;
      for (let i = 0; i < unprocessed.length; i++) {
        const sheet = unprocessed[i];
        const pct = Math.round((i / unprocessed.length) * 100);
        progressBar.style.width = `${pct}%`;
        progressPct.textContent = `${pct}%`;
        progressLabel.textContent = `Membaca OMR multi-tanda (${i + 1}/${unprocessed.length}): ${sheet.fileName}...`;

        await new Promise(r => setTimeout(r, 30));
        await analyzeSingleSheetLocally(sheet, null, exam);
        if (sheet.omrMode === 'auto') autoCount++;
      }

      progressBar.style.width = '100%';
      progressPct.textContent = '100%';
      progressLabel.textContent = 'Pemindaian OMR Lokal Selesai!';

      await persistState();
      renderScanQueue();
      updateBadges();

      setTimeout(() => {
        progressBox.classList.add('hidden');
        const msg = autoCount > 0
          ? `Selesai memindai ${unprocessed.length} lembar (${autoCount} terbaca OMR otomatis). Lanjutkan verifikasi guru.`
          : `Selesai menyiapkan ${unprocessed.length} lembar. Gunakan Kalibrasi OMR atau koreksi cepat di layar Pemeriksaan.`;
        showToast(msg);
        activeReviewSheetId = unprocessed[0].id;
        switchTab('pemeriksaan');
      }, 500);
    } finally {
      isProcessingOmr = false;
      if (processBtn) processBtn.disabled = false;
    }
  }

  // ==========================================
  // 5. 6-TYPE PEMERIKSAAN, KALIBRASI & VERIFIKASI
  // ==========================================
  function openSheetForReview(sheetId) {
    activeReviewSheetId = sheetId;
    previewZoom = 1;
    switchTab('pemeriksaan');
  }

  function refreshReviewSelectOption(sheet) {
    const select = $('select-student-review');
    if (!select || !sheet) return;
    const opt = Array.from(select.options).find(o => o.value === sheet.id);
    if (opt) {
      opt.textContent = `${sheet.verified ? '[Terverifikasi]' : '[Menunggu]'} ${sheet.studentName || 'Tanpa Nama'} (${sheet.studentClass || '-'})`;
    }
  }

  function populateReviewSelector() {
    const exam = currentExam();
    const sheets = exam ? exam.sheets : [];
    const select = $('select-student-review');
    select.innerHTML = `<option value="">-- Pilih Lembar Siswa (${sheets.length}) --</option>` +
      sheets.map(s => `
        <option value="${reports.escapeHtml(s.id)}" ${s.id === activeReviewSheetId ? 'selected' : ''}>
          ${s.verified ? '[Terverifikasi]' : '[Menunggu]'} ${reports.escapeHtml(s.studentName)} (${reports.escapeHtml(s.studentClass || '-')})
        </option>
      `).join('');

    if ((!activeReviewSheetId || !sheets.some(s => s.id === activeReviewSheetId)) && sheets.length > 0) {
      const nextUnverified = sheets.find(s => !s.verified) || sheets[0];
      activeReviewSheetId = nextUnverified.id;
      select.value = activeReviewSheetId;
    }

    renderReviewWorkspace();
  }

  function stepReviewStudent(delta) {
    const exam = currentExam();
    const sheets = exam ? exam.sheets : [];
    if (sheets.length === 0) return;
    const idx = sheets.findIndex(s => s.id === activeReviewSheetId);
    const nextIdx = idx < 0 ? 0 : (idx + delta + sheets.length) % sheets.length;
    activeReviewSheetId = sheets[nextIdx].id;
    previewZoom = 1;
    $('select-student-review').value = activeReviewSheetId;
    renderReviewWorkspace();
  }

  function applyPreviewZoom() {
    const imgEl = $('review-image-preview');
    if (imgEl) {
      imgEl.style.width = `${Math.round(previewZoom * 100)}%`;
    }
  }

  function singleCardStatusClass(expected, ans, flag) {
    if (flag === 'double' || flag === 'unclear' || !ans) return 'rev-pg-card status-warn';
    if (ans === expected) return 'rev-pg-card status-ok';
    return 'rev-pg-card status-wrong';
  }

  function buildSingleOmrCardInner(section, num, idx, expectedKey, ans, flag, mark, options) {
    const safeKey = reports.escapeHtml(expectedKey);
    const safeAns = reports.escapeHtml(ans);
    const isCorrect = Boolean(ans) && ans === expectedKey;
    const isWrong = Boolean(ans) && ans !== expectedKey;
    let statusText = 'Kosong';
    let statusColor = 'color: var(--amber-800);';

    if (flag === 'double') statusText = 'Ganda';
    else if (flag === 'unclear' && !ans) statusText = 'Ragu / Kosong';
    else if (flag === 'unclear' && ans) statusText = `Ragu (${safeAns})`;
    else if (!ans) statusText = 'Kosong';
    else if (isCorrect) { statusText = 'Benar'; statusColor = 'color: var(--emerald-800);'; }
    else if (isWrong) { statusText = 'Salah'; statusColor = 'color: var(--rose-800);'; }

    return `
      <div class="rev-pg-top">
        <strong class="tabular">#${num} <span style="font-weight: 600; color: var(--slate-500);">(Knc: ${safeKey})</span></strong>
        <div class="btn-row" style="gap: 4px;">
          ${markBadgeHtml(mark)}
          <span class="rev-pg-status" style="${statusColor}">${statusText}</span>
        </div>
      </div>
      <div class="rev-pg-options" role="group" aria-label="Jawaban ${section} nomor ${num}">
        ${options.map(o => {
          let cls = 'opt-btn';
          if (ans === o) cls += isCorrect ? ' is-selected' : ' is-wrong';
          return `<button type="button" class="${cls}" data-action="rev-single-pick" data-section="${section}" data-qidx="${idx}" data-opt="${o}" aria-pressed="${ans === o}">${o}</button>`;
        }).join('')}
        <button type="button" class="opt-btn ${ans === '' ? 'is-selected' : ''}" style="${ans === '' ? 'background: var(--slate-600); border-color: var(--slate-600); color: #fff;' : ''}" data-action="rev-single-pick" data-section="${section}" data-qidx="${idx}" data-opt="" title="Kosongkan" aria-label="Kosongkan nomor ${num}">-</button>
      </div>
    `;
  }

  function buildPgkCardInner(kObj, idx, selectedArr, flag, marksArr, options, scoringMode) {
    const sel = Array.isArray(selectedArr) ? selectedArr : [];
    const expected = Array.isArray(kObj.keys) ? kObj.keys : [];
    const earned = scoring.scorePgKompleksItem(sel, expected, kObj.weight, scoringMode);
    const fullRight = kObj.weight > 0 && Math.abs(earned - kObj.weight) < 1e-6;
    const markTags = Array.from(new Set((marksArr || []).filter(m => m && m !== 'none'))).map(markBadgeHtml).join('');

    return `
      <div class="rev-pg-top">
        <strong class="tabular">PGK #${kObj.num} <span style="font-weight: 600; color: var(--slate-500);">(Knc: ${reports.escapeHtml(expected.join(','))})</span></strong>
        <div class="btn-row" style="gap: 4px;">
          ${markTags}
          <span class="rev-pg-status tabular" style="color: ${fullRight ? 'var(--emerald-800)' : (earned > 0 ? 'var(--amber-800)' : 'var(--rose-800)')};">
            ${sel.length === 0 ? 'Kosong' : `${earned} / ${kObj.weight}`}
          </span>
        </div>
      </div>
      <div class="rev-pg-options" role="group" aria-label="PG Kompleks nomor ${kObj.num}">
        ${options.map(o => {
          const picked = sel.includes(o);
          let cls = 'opt-btn';
          if (picked) cls += expected.includes(o) ? ' is-selected' : ' is-wrong';
          return `<button type="button" class="${cls}" data-action="rev-pgk-toggle" data-qidx="${idx}" data-opt="${o}" aria-pressed="${picked}">${o}</button>`;
        }).join('')}
      </div>
    `;
  }

  function pgkCardStatusClass(kObj, selectedArr, flag, scoringMode) {
    const sel = Array.isArray(selectedArr) ? selectedArr : [];
    if (flag === 'unclear' || sel.length === 0) return 'rev-pg-card status-warn';
    const earned = scoring.scorePgKompleksItem(sel, kObj.keys, kObj.weight, scoringMode);
    if (kObj.weight > 0 && Math.abs(earned - kObj.weight) < 1e-6) return 'rev-pg-card status-ok';
    return earned > 0 ? 'rev-pg-card status-warn' : 'rev-pg-card status-wrong';
  }

  function revokeActivePdfUrl() {
    if (activePdfBlobUrl) {
      URL.revokeObjectURL(activePdfBlobUrl);
      activePdfBlobUrl = null;
    }
  }

  function renderReviewWorkspace() {
    const exam = currentExam();
    const select = $('select-student-review');
    activeReviewSheetId = select.value;
    const sheet = exam && exam.sheets.find(s => s.id === activeReviewSheetId);

    const workspace = $('review-workspace');
    const emptyState = $('review-empty-state');
    revokeActivePdfUrl();

    if (!exam || !sheet) {
      workspace.classList.add('hidden');
      emptyState.classList.remove('hidden');
      return;
    }

    const key = scoring.resolveEffectiveAnswerKey(exam.answerKey, sheet.packet);
    scoring.normalizeSheetArrays(sheet, exam.answerKey);
    scoring.recalculateSheetScore(sheet, exam.answerKey);

    workspace.classList.remove('hidden');
    emptyState.classList.add('hidden');

    // Preview
    const imgEl = $('review-image-preview');
    const pdfEl = $('review-pdf-preview');
    const pdfBar = $('review-pdf-fallback-bar');
    const pdfLink = $('btn-open-pdf-tab');
    const noImgEl = $('review-no-image');
    const controlsEl = $('review-preview-controls');

    if (sheet.imageData) {
      imgEl.src = sheet.imageData;
      imgEl.classList.remove('hidden');
      pdfEl.classList.add('hidden');
      pdfBar.classList.add('hidden');
      noImgEl.classList.add('hidden');
      controlsEl.classList.remove('hidden');
      applyPreviewZoom();
    } else if (sheet.pdfDataUrl) {
      const pdfBlob = dataUrlToBlob(sheet.pdfDataUrl, 'application/pdf');
      const url = pdfBlob ? URL.createObjectURL(pdfBlob) : sheet.pdfDataUrl;
      if (pdfBlob) activePdfBlobUrl = url;
      pdfEl.data = url;
      pdfLink.href = url;
      pdfEl.classList.remove('hidden');
      pdfBar.classList.remove('hidden');
      imgEl.classList.add('hidden');
      noImgEl.classList.add('hidden');
      controlsEl.classList.add('hidden');
    } else {
      imgEl.classList.add('hidden');
      pdfEl.classList.add('hidden');
      pdfBar.classList.add('hidden');
      noImgEl.classList.remove('hidden');
      controlsEl.classList.add('hidden');
    }

    const modeMap = {
      auto: 'Pembacaan: OMR Otomatis (Bulatan / Silang × / Centang ✓)',
      calibrated: 'Pembacaan: OMR Terkalibrasi 4 Sudut',
      manual: 'Pembacaan: Koreksi Manual / Sentuh Cepat'
    };
    $('review-omr-mode').textContent = modeMap[sheet.omrMode] || modeMap.manual;

    const badge = $('review-confidence-badge');
    badge.className = sheet.verified ? 'badge badge-emerald' : 'badge badge-amber';
    badge.textContent = sheet.verified ? 'Sudah Diverifikasi Guru' : 'Wajib Verifikasi Guru';

    // v3 ID & Rotation badges
    const idBadge = $('rev-id-status-badge');
    if (idBadge) {
      if (sheet.idConfidence === 'ok' && sheet.detectedAbsen) {
        idBadge.className = 'badge badge-emerald';
        idBadge.textContent = `ID Absen #${String(sheet.detectedAbsen).padStart(2, '0')} (${sheet.rosterStudentId ? 'Cocok Roster' : 'Terbaca'})`;
      } else if (sheet.idConfidence === 'unclear') {
        idBadge.className = 'badge badge-amber';
        idBadge.textContent = 'ID LJK Ragu — Cek Nama';
      } else {
        idBadge.className = 'badge badge-slate hidden';
      }
    }
    const pktBadge = $('rev-packet-status-badge');
    if (pktBadge) {
      if (exam.answerKey.packetMode === 'ab') {
        if (sheet.packetConfidence === 'ok') {
          pktBadge.className = 'badge badge-emerald';
          pktBadge.textContent = `Paket ${sheet.packet === 'B' ? 'B' : 'A'} (Otomatis)`;
        } else {
          pktBadge.className = 'badge badge-amber';
          pktBadge.textContent = `Paket ${sheet.packet === 'B' ? 'B' : 'A'} — Wajib Cek Paket`;
        }
      } else {
        pktBadge.className = 'badge badge-amber hidden';
      }
    }
    const rotBadge = $('rev-rotation-badge');
    if (rotBadge) {
      if (sheet.detectedRotation && sheet.detectedRotation !== 0) {
        rotBadge.className = 'badge badge-blue';
        rotBadge.textContent = `Auto-Rotasi ${sheet.detectedRotation}°`;
      } else {
        rotBadge.className = 'badge badge-blue hidden';
      }
    }

    $('rev-student-name').value = sheet.studentName || '';
    $('rev-student-id').value = sheet.studentNumber || '';
    $('rev-student-class').value = sheet.studentClass || '';

    const pktField = $('rev-packet-field');
    const pktSel = $('rev-student-packet');
    if (pktField && pktSel) {
      const isMultiPkt = exam.answerKey.packetMode === 'ab';
      pktField.classList.toggle('hidden', !isMultiPkt);
      pktSel.value = sheet.packet === 'B' ? 'B' : 'A';
    }

    // 1. PG
    const pgSec = $('rev-pg-section');
    if (key.pgKeys.length === 0) {
      pgSec.classList.add('hidden');
    } else {
      pgSec.classList.remove('hidden');
      const pgOpts = scoring.getOptionLetters(key.optionsCount, 3, 5, 5);
      $('rev-pg-grid').innerHTML = key.pgKeys.map((kObj, idx) => `
        <div class="${singleCardStatusClass(kObj.key, sheet.pgAnswers[idx], sheet.pgFlags[idx])}" data-card-key="pg-${idx}">
          ${buildSingleOmrCardInner('pg', kObj.num, idx, kObj.key, sheet.pgAnswers[idx] || '', sheet.pgFlags[idx] || 'empty', sheet.pgMarks[idx] || 'none', pgOpts)}
        </div>
      `).join('');
    }

    // 2. PG Kompleks
    const pgkSec = $('rev-pgk-section');
    if (key.pgKompleksKeys.length === 0) {
      pgkSec.classList.add('hidden');
    } else {
      pgkSec.classList.remove('hidden');
      $('rev-pgk-mode-badge').textContent = key.pgKompleksScoring === 'exact' ? 'Tepat Semua' : 'Proporsional AKM';
      const pgkOpts = scoring.getOptionLetters(key.pgKompleksOptionsCount, 3, 6, 5);
      $('rev-pgk-grid').innerHTML = key.pgKompleksKeys.map((kObj, idx) => `
        <div class="${pgkCardStatusClass(kObj, sheet.pgKompleksAnswers[idx], sheet.pgKompleksFlags[idx], key.pgKompleksScoring)}" data-pgk-card="${idx}">
          ${buildPgkCardInner(kObj, idx, sheet.pgKompleksAnswers[idx], sheet.pgKompleksFlags[idx], sheet.pgKompleksMarks[idx], pgkOpts, key.pgKompleksScoring)}
        </div>
      `).join('');
    }

    // 3. Benar / Salah
    const bsSec = $('rev-bs-section');
    if (key.benarSalahKeys.length === 0) {
      bsSec.classList.add('hidden');
    } else {
      bsSec.classList.remove('hidden');
      $('rev-bs-grid').innerHTML = key.benarSalahKeys.map((kObj, idx) => `
        <div class="${singleCardStatusClass(kObj.key, sheet.benarSalahAnswers[idx], sheet.benarSalahFlags[idx])}" data-card-key="benarSalah-${idx}">
          ${buildSingleOmrCardInner('benarSalah', kObj.num, idx, kObj.key, sheet.benarSalahAnswers[idx] || '', sheet.benarSalahFlags[idx] || 'empty', sheet.benarSalahMarks[idx] || 'none', ['B', 'S'])}
        </div>
      `).join('');
    }

    // 4. Menjodohkan
    const jodohSec = $('rev-jodoh-section');
    if (key.menjodohkanKeys.length === 0) {
      jodohSec.classList.add('hidden');
    } else {
      jodohSec.classList.remove('hidden');
      const jOpts = scoring.getOptionLetters(key.menjodohkanOptionsCount, 2, 8, 5);
      $('rev-jodoh-grid').innerHTML = key.menjodohkanKeys.map((kObj, idx) => `
        <div class="${singleCardStatusClass(kObj.key, sheet.menjodohkanAnswers[idx], sheet.menjodohkanFlags[idx])}" data-card-key="menjodohkan-${idx}">
          ${buildSingleOmrCardInner('menjodohkan', kObj.num, idx, kObj.key, sheet.menjodohkanAnswers[idx] || '', sheet.menjodohkanFlags[idx] || 'empty', sheet.menjodohkanMarks[idx] || 'none', jOpts)}
        </div>
      `).join('');
    }

    // 5. Isian Singkat
    const isianSec = $('rev-isian-section');
    if (key.isianSingkatKeys.length === 0) {
      isianSec.classList.add('hidden');
    } else {
      isianSec.classList.remove('hidden');
      $('rev-isian-list').innerHTML = key.isianSingkatKeys.map((kObj, idx) => `
        <div class="essay-review-card" data-isian-card="${idx}">
          <div class="card-head" style="flex-direction: row; align-items: center; justify-content: space-between; flex-wrap: wrap;">
            <strong style="font-size: 0.85rem; color: var(--navy-900); text-transform: uppercase;">Isian Singkat #${kObj.num} (Bobot: ${kObj.weight})</strong>
            <div class="btn-row">
              <label for="rev-isian-score-${idx}" style="font-size: 0.78rem; font-weight: 800; color: var(--emerald-800);">Skor:</label>
              <input id="rev-isian-score-${idx}" type="number" min="0" max="${kObj.weight}" step="0.5" value="${sheet.isianSingkatScores[idx] || 0}" data-action="rev-isian-score" data-iidx="${idx}" class="weight-input tabular" style="width: 72px; border-color: var(--emerald-600);" />
            </div>
          </div>
          <div class="essay-rubric-box">
            <strong>Kunci:</strong> ${reports.escapeHtml(kObj.key || '-')} ${kObj.caseSensitive ? '<em>(Peka huruf besar/kecil)</em>' : ''}
            ${kObj.rubric ? `<br/><small>${reports.escapeHtml(kObj.rubric)}</small>` : ''}
          </div>
          <div class="inline-input-group">
            <input id="rev-isian-text-${idx}" type="text" value="${reports.escapeHtml(sheet.isianSingkatAnswers[idx] || '')}" placeholder="Ketik jawaban singkat siswa..." class="field-input" data-action="rev-isian-text" data-iidx="${idx}" />
            <button type="button" class="btn btn-secondary btn-sm" data-action="rev-isian-auto" data-iidx="${idx}">
              ${icons.icon('check', 'icon-sm')} Cek Kunci
            </button>
          </div>
          <div class="essay-note-box" data-isian-note="${idx}">
            <strong>Catatan:</strong> ${reports.escapeHtml(sheet.isianSingkatAutoNotes[idx] || 'Isi jawaban lalu klik Cek Kunci atau tentukan skor manual.')}
          </div>
        </div>
      `).join('');
    }

    // 6. Essay
    const essaySec = $('rev-essay-container');
    if (key.essayKeys.length === 0) {
      essaySec.classList.add('hidden');
    } else {
      essaySec.classList.remove('hidden');
      $('rev-essay-list').innerHTML = key.essayKeys.map((eObj, idx) => `
        <div class="essay-review-card" data-essay-card="${idx}">
          <div class="card-head" style="flex-direction: row; align-items: center; justify-content: space-between; flex-wrap: wrap;">
            <strong style="font-size: 0.85rem; color: var(--navy-900); text-transform: uppercase;">Soal Essay #${eObj.num} (Skor Maks: ${eObj.maxScore})</strong>
            <div class="btn-row">
              <label for="rev-essay-score-${idx}" style="font-size: 0.78rem; font-weight: 800; color: var(--emerald-800);">Skor Akhir Guru:</label>
              <input id="rev-essay-score-${idx}" type="number" min="0" max="${eObj.maxScore}" step="0.5" value="${sheet.essayScores[idx] || 0}" data-action="rev-essay-score" data-eidx="${idx}" class="weight-input tabular" style="width: 72px; border-color: var(--emerald-600);" />
            </div>
          </div>
          <div class="essay-rubric-box">
            <strong>Pedoman / Kunci:</strong> ${eObj.rubric ? reports.escapeHtml(eObj.rubric) : '<em>Tidak ada rubrik tertulis</em>'}
          </div>
          <div class="field">
            <label class="field-label" for="rev-essay-text-${idx}">Transkrip Jawaban Siswa (Opsional untuk Skor Rekomendasi)</label>
            <textarea id="rev-essay-text-${idx}" rows="2" class="field-textarea" data-action="rev-essay-text" data-eidx="${idx}" placeholder="Ketik ringkasan jawaban tulisan tangan siswa...">${reports.escapeHtml(sheet.essayAnswers[idx] || '')}</textarea>
          </div>
          <div class="btn-row">
            <button type="button" class="btn btn-secondary btn-sm" data-action="rev-essay-auto" data-eidx="${idx}">
              ${icons.icon('sparkles', 'icon-sm')} Hitung Rekomendasi Skor dari Rubrik
            </button>
          </div>
          <div class="essay-note-box" data-essay-note="${idx}">
            <strong>Catatan Sistem:</strong> ${reports.escapeHtml(sheet.essayAiNotes[idx] || 'Menunggu penilaian guru.')}
          </div>
        </div>
      `).join('');
    }

    updateReviewLiveScoreDisplay(sheet);
  }

  function updateReviewLiveScoreDisplay(sheet) {
    const exam = currentExam();
    if (!exam || !sheet) return;
    scoring.recalculateSheetScore(sheet, exam.answerKey);
    $('rev-live-score').textContent = `${sheet.stats.totalScore} / ${sheet.stats.maxScore}`;
    $('rev-live-grade').textContent = sheet.stats.finalGrade.toFixed(1);
  }

  function confirmAndVerifyStudent() {
    const exam = currentExam();
    const sheet = exam && exam.sheets.find(s => s.id === activeReviewSheetId);
    if (!exam || !sheet) return;

    sheet.studentName = $('rev-student-name').value.trim() || 'Tanpa Nama';
    sheet.studentNumber = $('rev-student-id').value.trim();
    sheet.studentClass = $('rev-student-class').value.trim();
    sheet.processed = true;
    sheet.verified = true;

    scoring.recalculateSheetScore(sheet, exam.answerKey);
    persistState();
    updateBadges();
    updateDashboard();
    renderScanQueue();
    showToast(`Hasil ujian ${sheet.studentName} telah diverifikasi & masuk daftar nilai!`);

    const nextUnverified = exam.sheets.find(s => !s.verified);
    if (nextUnverified) {
      activeReviewSheetId = nextUnverified.id;
      previewZoom = 1;
    }
    populateReviewSelector();
  }

  // Interactive 4-Corner Calibration Modal (covers all 4 OMR sections!)
  function openCalibrationModal() {
    const exam = currentExam();
    const sheet = exam && exam.sheets.find(s => s.id === activeReviewSheetId);
    if (!exam || !sheet || !sheet.imageData) {
      showToast('Kalibrasi OMR hanya tersedia untuk lembar yang memiliki lampiran foto.', 'warning');
      return;
    }
    const layout = omr.buildUnifiedOmrLayout(exam.answerKey);
    if (layout.rows.length === 0) {
      showToast('Tambahkan minimal 1 soal OMR (PG / PGK / B-S / Menjodohkan) terlebih dahulu.', 'warning');
      return;
    }

    const img = new Image();
    img.onload = () => {
      const maxW = 680;
      const scale = Math.min(1, maxW / img.naturalWidth);
      const cw = Math.round(img.naturalWidth * scale);
      const ch = Math.round(img.naturalHeight * scale);
      const canvas = $('calibration-canvas');
      canvas.width = cw;
      canvas.height = ch;

      const omrScale = Math.min(1, 1000 / img.naturalWidth);
      const toCanvas = cw / (img.naturalWidth * omrScale);

      let corners;
      if (sheet.omrCorners && sheet.omrCorners.tl && sheet.omrCorners.tr && sheet.omrCorners.br && sheet.omrCorners.bl) {
        corners = {
          tl: { x: sheet.omrCorners.tl.x * toCanvas, y: sheet.omrCorners.tl.y * toCanvas },
          tr: { x: sheet.omrCorners.tr.x * toCanvas, y: sheet.omrCorners.tr.y * toCanvas },
          br: { x: sheet.omrCorners.br.x * toCanvas, y: sheet.omrCorners.br.y * toCanvas },
          bl: { x: sheet.omrCorners.bl.x * toCanvas, y: sheet.omrCorners.bl.y * toCanvas }
        };
      } else {
        corners = defaultCalCorners(cw, ch);
      }

      calState = { sheetId: sheet.id, img, canvasW: cw, canvasH: ch, corners, draggingKey: null };
      $('omr-calibration-modal').classList.remove('hidden');
      drawCalibrationCanvas();
    };
    img.onerror = () => showToast('Gagal memuat foto untuk kalibrasi OMR.', 'error');
    img.src = sheet.imageData;
  }

  function defaultCalCorners(w, h) {
    return {
      tl: { x: w * 0.08, y: h * 0.12 },
      tr: { x: w * 0.92, y: h * 0.12 },
      br: { x: w * 0.92, y: h * 0.9 },
      bl: { x: w * 0.08, y: h * 0.9 }
    };
  }

  function getCalibrationCssScale(canvas) {
    const rect = canvas.getBoundingClientRect();
    if (!rect.width) return 1;
    return canvas.width / rect.width;
  }

  function drawCalibrationCanvas() {
    const exam = currentExam();
    const canvas = $('calibration-canvas');
    const ctx = canvas.getContext('2d');
    if (!exam || !ctx || !calState.img || !calState.corners) return;

    const { canvasW, canvasH, corners, img } = calState;
    const cssScale = getCalibrationCssScale(canvas);
    const handleR = Math.max(14, Math.min(34, Math.round(18 * cssScale)));

    ctx.clearRect(0, 0, canvasW, canvasH);
    ctx.drawImage(img, 0, 0, canvasW, canvasH);

    ctx.strokeStyle = '#10b981';
    ctx.lineWidth = Math.max(2.5, 2 * cssScale);
    ctx.setLineDash([6, 4]);
    ctx.beginPath();
    ctx.moveTo(corners.tl.x, corners.tl.y);
    ctx.lineTo(corners.tr.x, corners.tr.y);
    ctx.lineTo(corners.br.x, corners.br.y);
    ctx.lineTo(corners.bl.x, corners.bl.y);
    ctx.closePath();
    ctx.stroke();
    ctx.setLineDash([]);

    // Preview all unified OMR cells using 3x3 Projective Homography
    const layout = omr.buildUnifiedOmrLayout(exam.answerKey);
    const H = omr.computeHomography(corners);
    const dotR = Math.max(3, 2.5 * cssScale);

    if (layout.binaryStrip && Array.isArray(layout.binaryStrip.cells)) {
      ctx.fillStyle = 'rgba(59, 130, 246, 0.85)';
      layout.binaryStrip.cells.forEach(c => {
        const pt = omr.projectHomography(H, c.u, c.v);
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, dotR, 0, Math.PI * 2);
        ctx.fill();
      });
    }
    if (layout.idBubbleRows && layout.idBubbleRows.length) {
      ctx.fillStyle = 'rgba(59, 130, 246, 0.85)';
      layout.idBubbleRows.forEach(row => {
        row.cells.forEach(c => {
          const pt = omr.projectHomography(H, c.u, c.v);
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, dotR, 0, Math.PI * 2);
          ctx.fill();
        });
      });
    }
    if (layout.packetCells && layout.packetCells.length) {
      ctx.fillStyle = 'rgba(245, 158, 11, 0.9)';
      layout.packetCells.forEach(c => {
        const pt = omr.projectHomography(H, c.u, c.v);
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, dotR * 1.15, 0, Math.PI * 2);
        ctx.fill();
      });
    }

    ctx.fillStyle = 'rgba(16, 185, 129, 0.78)';
    layout.rows.forEach(row => {
      row.cells.forEach(c => {
        const pt = omr.projectHomography(H, c.u, c.v);
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, dotR, 0, Math.PI * 2);
        ctx.fill();
      });
    });

    const labels = { tl: 'KA', tr: 'KN', br: 'BN', bl: 'BA' };
    Object.keys(labels).forEach(k => {
      const pt = corners[k];
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, handleR, 0, Math.PI * 2);
      ctx.fillStyle = calState.draggingKey === k ? '#059669' : '#0a192f';
      ctx.fill();
      ctx.lineWidth = Math.max(3, 2.5 * cssScale);
      ctx.strokeStyle = '#34d399';
      ctx.stroke();

      ctx.fillStyle = '#ffffff';
      ctx.font = `bold ${Math.round(handleR * 0.65)}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(labels[k], pt.x, pt.y);
    });
  }

  function getCanvasPointerPos(canvas, ev) {
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / Math.max(1, rect.width);
    const scaleY = canvas.height / Math.max(1, rect.height);
    return {
      x: Math.max(0, Math.min(canvas.width, (ev.clientX - rect.left) * scaleX)),
      y: Math.max(0, Math.min(canvas.height, (ev.clientY - rect.top) * scaleY))
    };
  }

  async function applyCalibrationAndRescan() {
    const exam = currentExam();
    const sheet = exam && exam.sheets.find(s => s.id === calState.sheetId);
    if (!sheet || !calState.img || !calState.corners) return;

    const omrScale = Math.min(1, 1000 / calState.img.naturalWidth);
    const omrW = Math.round(calState.img.naturalWidth * omrScale);
    const omrH = Math.round(calState.img.naturalHeight * omrScale);
    const sx = omrW / calState.canvasW;
    const sy = omrH / calState.canvasH;

    const scaledCorners = {
      tl: { x: calState.corners.tl.x * sx, y: calState.corners.tl.y * sy },
      tr: { x: calState.corners.tr.x * sx, y: calState.corners.tr.y * sy },
      br: { x: calState.corners.br.x * sx, y: calState.corners.br.y * sy },
      bl: { x: calState.corners.bl.x * sx, y: calState.corners.bl.y * sy }
    };

    await analyzeSingleSheetLocally(sheet, scaledCorners);
    persistState();
    $('omr-calibration-modal').classList.add('hidden');
    renderReviewWorkspace();
    showToast('Kalibrasi diterapkan & seluruh bagian OMR berhasil dibaca ulang!');
  }

  // ==========================================
  // 6 & 7. DASHBOARD, HASIL NILAI & ANALISIS
  // ==========================================
  function updateBadges() {
    const exam = currentExam();
    const unverifiedCount = exam ? exam.sheets.filter(s => !s.verified).length : 0;
    ['badge-unverified', 'bottom-badge-unverified'].forEach(id => {
      const el = $(id);
      if (!el) return;
      if (unverifiedCount > 0) {
        el.textContent = unverifiedCount;
        el.classList.remove('hidden');
      } else {
        el.classList.add('hidden');
      }
    });
  }

  function updateDashboard() {
    const exam = currentExam();
    if (!exam) return;
    const info = exam.examInfo;
    const kktp = getKktp(exam);
    const stats = scoring.computeClassStats(exam.sheets, kktp);

    $('dash-exam-title').textContent = info.subject
      ? `${info.subject} — ${info.type}`
      : 'SIKOREKSI — Pemeriksaan Hasil Ulangan';
    $('dash-exam-subtitle').textContent = info.school
      ? `${info.school} • Kelas ${info.className} • Guru: ${info.teacher} • ${summarizeQuestionTypes(exam.answerKey)}`
      : 'Lengkapi Ujian & Draf serta Kunci Jawaban untuk memulai pemeriksaan.';
    $('sidebar-exam-info').textContent = info.subject
      ? `${info.subject} (${info.className || '-'})`
      : `Draf (${appState.exams.length} ujian tersimpan)`;

    const step1 = $('status-step-1');
    if (info.school && info.teacher && info.subject && info.className) {
      step1.className = 'badge badge-emerald';
      step1.textContent = 'Lengkap';
    } else {
      step1.className = 'badge badge-amber';
      step1.textContent = 'Belum Lengkap';
    }

    const totalQ = totalQuestionCount(exam.answerKey);
    const step2 = $('status-step-2');
    step2.className = totalQ > 0 ? 'badge badge-emerald' : 'badge badge-amber';
    step2.textContent = `${totalQ} Soal`;

    const step3 = $('status-step-3');
    step3.className = stats.totalVerified > 0 ? 'badge badge-emerald' : 'badge badge-slate';
    step3.textContent = `${stats.totalVerified} / ${exam.sheets.length} Lembar`;

    $('kpi-total').textContent = stats.totalVerified;
    $('kpi-target').textContent = `/ ${info.studentsCount || 0} peserta`;
    $('kpi-kktp').textContent = kktp;
    document.querySelectorAll('.kktp-label').forEach(el => { el.textContent = kktp; });

    $('kpi-pass-pct').textContent = `${stats.passPct}%`;
    $('kpi-pass-count').textContent = stats.passCount;
    $('kpi-fail-count').textContent = stats.failCount;
    $('kpi-avg').textContent = stats.avg.toFixed(1);
    $('kpi-max').textContent = stats.totalVerified ? stats.max.toFixed(1) : '0';
    $('kpi-min').textContent = stats.totalVerified ? stats.min.toFixed(1) : '0';

    chart.renderDistributionChart($('scoreDistributionChart'), stats.buckets);
    renderMissingRosterBox('dash-missing-box', 'dash-missing-count', 'dash-missing-roster-name', 'dash-missing-list', exam);
  }

  function renderMissingRosterBox(boxId, countId, nameId, listId, exam) {
    const box = $(boxId);
    if (!box) return;
    const roster = getExamRoster(exam);
    if (!roster || !Array.isArray(roster.students) || roster.students.length === 0) {
      box.classList.add('hidden');
      return;
    }
    const missing = store.computeMissingRosterStudents(roster, exam ? exam.sheets : []);
    if (missing.length === 0) {
      box.classList.add('hidden');
      return;
    }
    box.classList.remove('hidden');
    const cEl = $(countId);
    if (cEl) cEl.textContent = missing.length;
    const nEl = $(nameId);
    if (nEl) nEl.textContent = `Roster: ${roster.className}`;
    const lEl = $(listId);
    if (lEl) {
      lEl.innerHTML = missing.map(s => `<span class="chip chip-amber">#${reports.escapeHtml(String(s.absen).padStart(2, '0'))} ${reports.escapeHtml(s.name)}</span>`).join('');
    }
  }

  function renderGradesTable() {
    const exam = currentExam();
    renderMissingRosterBox('grades-missing-box', 'grades-missing-count', 'grades-missing-roster-name', 'grades-missing-list', exam);
    const tbody = $('grades-table-body');
    const mobileList = $('grades-mobile-list');
    const query = ($('search-student-input').value || '').toLowerCase().trim();
    const sortBy = $('sort-grades-select').value;
    const kktp = getKktp(exam);

    let list = exam ? exam.sheets.filter(s => s.verified) : [];
    if (query) {
      list = list.filter(s =>
        (s.studentName || '').toLowerCase().includes(query) ||
        (s.studentClass || '').toLowerCase().includes(query) ||
        (s.studentNumber || '').toLowerCase().includes(query)
      );
    }

    list.sort((a, b) => {
      if (sortBy === 'name-asc') return (a.studentName || '').localeCompare(b.studentName || '');
      if (sortBy === 'grade-desc') return b.stats.finalGrade - a.stats.finalGrade;
      if (sortBy === 'grade-asc') return a.stats.finalGrade - b.stats.finalGrade;
      if (sortBy === 'status') return Number(b.stats.finalGrade >= kktp) - Number(a.stats.finalGrade >= kktp);
      return 0;
    });

    if (list.length === 0) {
      tbody.innerHTML = '<tr><td colspan="10" class="text-center text-muted" style="padding: 28px;">Belum ada data nilai siswa yang terverifikasi.</td></tr>';
      mobileList.innerHTML = '<div class="empty-state"><p class="section-subtitle">Belum ada data nilai siswa yang terverifikasi.</p></div>';
      return;
    }

    tbody.innerHTML = list.map((s, idx) => {
      const pass = s.stats.finalGrade >= kktp;
      const subj = Number(((s.stats.isianSingkatScore || 0) + (s.stats.essayScore || 0)).toFixed(2));
      return `
        <tr>
          <td>${idx + 1}</td>
          <td><strong>${reports.escapeHtml(s.studentName)}</strong></td>
          <td>${reports.escapeHtml(s.studentClass || '-')}</td>
          <td class="text-center text-emerald"><strong>${s.stats.correct}</strong></td>
          <td class="text-center text-rose"><strong>${s.stats.wrong}</strong></td>
          <td class="text-center text-muted">${s.stats.empty}</td>
          <td class="text-center">${subj}</td>
          <td class="text-center"><strong style="font-size: 1rem;">${s.stats.finalGrade.toFixed(1)}</strong></td>
          <td class="text-center"><span class="badge ${pass ? 'badge-emerald' : 'badge-rose'}">${pass ? 'Tuntas' : 'Belum Tuntas'}</span></td>
          <td class="text-center"><button type="button" class="btn btn-secondary btn-sm" data-action="detail-student" data-id="${reports.escapeHtml(s.id)}">Detail</button></td>
        </tr>
      `;
    }).join('');

    mobileList.innerHTML = list.map((s, idx) => {
      const pass = s.stats.finalGrade >= kktp;
      const subj = Number(((s.stats.isianSingkatScore || 0) + (s.stats.essayScore || 0)).toFixed(2));
      return `
        <article class="grade-mobile-card tabular">
          <div class="grade-mobile-top">
            <div>
              <strong>${idx + 1}. ${reports.escapeHtml(s.studentName)}</strong>
              <p class="section-subtitle" style="margin-top: 2px;">${reports.escapeHtml(s.studentClass || '-')} ${s.studentNumber ? '• No. ' + reports.escapeHtml(s.studentNumber) : ''}</p>
            </div>
            <div style="text-align: right;">
              <div style="font-size: 1.3rem; font-weight: 800; color: var(--navy-900);">${s.stats.finalGrade.toFixed(1)}</div>
              <span class="badge ${pass ? 'badge-emerald' : 'badge-rose'}">${pass ? 'Tuntas' : 'Belum Tuntas'}</span>
            </div>
          </div>
          <div class="grade-mobile-stats">
            <div><span>Benar</span><strong class="text-emerald">${s.stats.correct}</strong></div>
            <div><span>Salah</span><strong class="text-rose">${s.stats.wrong}</strong></div>
            <div><span>Kosong</span><strong>${s.stats.empty}</strong></div>
            <div><span>Isian/Essay</span><strong>${subj}</strong></div>
          </div>
          <button type="button" class="btn btn-secondary btn-sm btn-full" data-action="detail-student" data-id="${reports.escapeHtml(s.id)}">Lihat Detail &amp; Koreksi</button>
        </article>
      `;
    }).join('');
  }

  function renderItemAnalysis() {
    const exam = currentExam();
    const analysis = exam ? scoring.computeItemAnalysis(exam.sheets, exam.answerKey) : { items: [], easiest: null, hardest: null, remedialStudents: [], enrichmentStudents: [] };
    const tbody = $('item-analysis-body');
    const remedialDiv = $('remedial-list');
    const enrichmentDiv = $('enrichment-list');

    remedialDiv.innerHTML = analysis.remedialStudents.length
      ? analysis.remedialStudents.map(s => `<span class="chip chip-rose">${reports.escapeHtml(s.studentName)} (${s.stats.finalGrade.toFixed(1)})</span>`).join('')
      : '<span class="section-subtitle">Tidak ada siswa yang memerlukan remedial.</span>';

    enrichmentDiv.innerHTML = analysis.enrichmentStudents.length
      ? analysis.enrichmentStudents.map(s => `<span class="chip chip-emerald">${reports.escapeHtml(s.studentName)} (${s.stats.finalGrade.toFixed(1)})</span>`).join('')
      : '<span class="section-subtitle">Belum ada siswa tuntas.</span>';

    if (analysis.items.length === 0) {
      tbody.innerHTML = '<tr><td colspan="7" class="text-center text-muted" style="padding: 28px;">Data belum mencukupi untuk analisis butir soal.</td></tr>';
      $('analysis-easiest-num').textContent = '-';
      $('analysis-easiest-desc').textContent = 'Belum ada data cukup';
      $('analysis-hardest-num').textContent = '-';
      $('analysis-hardest-desc').textContent = 'Belum ada data cukup';
      return;
    }

    const totalVerified = exam.sheets.filter(s => s.verified).length;
    $('analysis-easiest-num').textContent = analysis.easiest.typeLabel || `Soal Nomor ${analysis.easiest.num}`;
    $('analysis-easiest-desc').textContent = `Dijawab benar penuh oleh ${analysis.easiest.pctCorrect}% siswa (${analysis.easiest.correctCount} dari ${totalVerified} siswa)`;
    $('analysis-hardest-num').textContent = analysis.hardest.typeLabel || `Soal Nomor ${analysis.hardest.num}`;
    $('analysis-hardest-desc').textContent = `Hanya dijawab benar penuh oleh ${analysis.hardest.pctCorrect}% siswa (${analysis.hardest.wrongCount} siswa salah/parsial/kosong)`;

    tbody.innerHTML = analysis.items.map(st => {
      const badgeCls = st.difficulty === 'Mudah'
        ? 'badge-emerald'
        : (st.difficulty === 'Sulit' ? 'badge-rose' : 'badge-blue');
      return `
        <tr>
          <td><strong>${reports.escapeHtml(st.typeLabel || `Soal #${st.num}`)}</strong></td>
          <td class="text-emerald"><strong>${reports.escapeHtml(st.key)}</strong></td>
          <td class="text-center text-emerald"><strong>${st.correctCount}</strong></td>
          <td class="text-center text-rose"><strong>${st.wrongCount}</strong></td>
          <td class="text-center"><strong>${st.pctCorrect}%</strong></td>
          <td class="text-center text-muted">${st.pctWrong}%</td>
          <td><span class="badge ${badgeCls}">${st.difficulty}</span></td>
        </tr>
      `;
    }).join('');
  }

  // ==========================================
  // 8. LAPORAN, TEMPLATE LJK & EKSPOR CSV
  // ==========================================
  function preparePrintReport(type) {
    const exam = currentExam();
    appState.currentReportType = type || 'daftar-nilai';
    document.querySelectorAll('.report-action-card[data-report]').forEach(btn => {
      btn.classList.toggle('is-active', btn.dataset.report === appState.currentReportType);
    });

    const select = $('report-student-select');
    const prevVal = select.value;
    const verified = exam ? exam.sheets.filter(s => s.verified) : [];
    select.innerHTML = `<option value="ALL">Semua Siswa (${verified.length})</option>` +
      verified.map(s => `<option value="${reports.escapeHtml(s.id)}">${reports.escapeHtml(s.studentName)}</option>`).join('');
    if (prevVal && verified.some(s => s.id === prevVal)) {
      select.value = prevVal;
    }

    const ljkCtrl = $('report-ljk-controls');
    if (ljkCtrl) {
      const isLjk = appState.currentReportType === 'template-ljk';
      ljkCtrl.classList.toggle('hidden', !isLjk);
      if (isLjk && exam) {
        const roster = getExamRoster(exam);
        const batchSel = $('report-ljk-batch-mode');
        if (batchSel) {
          const rosterOpt = batchSel.querySelector('option[value="roster"]');
          if (rosterOpt) {
            rosterOpt.textContent = roster
              ? `Batch 1 Kelas (${roster.className} — ${roster.students.length} siswa)`
              : 'Batch 1 Kelas (Tautkan Roster di Identitas Ujian)';
            rosterOpt.disabled = !roster || roster.students.length === 0;
          }
          if ((!roster || roster.students.length === 0) && batchSel.value === 'roster') {
            batchSel.value = 'single';
          }
        }
        const pktSel = $('report-ljk-packet-assign');
        if (pktSel) {
          const isMulti = exam.answerKey && exam.answerKey.packetMode === 'ab';
          pktSel.disabled = !isMulti;
          if (!isMulti) pktSel.value = 'A';
        }
      }
    }

    updatePrintPreview();
  }

  function updatePrintPreview() {
    const exam = currentExam();
    const selectedId = $('report-student-select').value || 'ALL';
    if (appState.currentReportType === 'template-ljk') {
      const batchSel = $('report-ljk-batch-mode');
      const pktSel = $('report-ljk-packet-assign');
      $('print-area').innerHTML = reports.buildReportHtml('template-ljk', appState, {
        batchMode: batchSel ? batchSel.value : 'single',
        packetAssign: pktSel ? pktSel.value : 'A',
        roster: getExamRoster(exam)
      });
      return;
    }
    $('print-area').innerHTML = reports.buildReportHtml(appState.currentReportType, appState, selectedId);
  }

  function exportToExcelCSV() {
    const exam = currentExam();
    const verified = exam ? exam.sheets.filter(s => s.verified) : [];
    if (verified.length === 0) {
      showToast('Belum ada data nilai terverifikasi untuk diekspor.', 'warning');
      return;
    }
    const csv = reports.buildGradesCsv(exam);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const safeSubj = (exam.examInfo.subject || 'Ulangan').replace(/[^\w\-]+/g, '_');
    a.download = `Nilai_SIKOREKSI_${safeSubj}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast('File Excel (CSV) 6 tipe soal berhasil diunduh!');
  }

  // ==========================================
  // 9. BACKUP, RESTORE, RESET & SAMPLE DATA
  // ==========================================
  function backupDataJSON() {
    const dataStr = JSON.stringify(appState, null, 2);
    const blob = new Blob([dataStr], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Backup_SIKOREKSI_${new Date().toISOString().split('T')[0]}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast('File cadangan JSON berhasil diunduh!');
  }

  function restoreDataJSON(event) {
    const file = event.target.files && event.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const parsed = JSON.parse(e.target.result);
        const normalized = store.validateAndNormalizeState(parsed);
        if (!normalized) {
          showToast('Format file cadangan tidak valid.', 'error');
          return;
        }
        appState = normalized;
        activeReviewSheetId = null;
        detailExamId = appState.activeExamId;
        examSubView = 'list';
        persistState();
        initUI();
        showToast('Data berhasil dipulihkan dari file cadangan!');
        switchTab('dashboard');
      } catch (_err) {
        showToast('Gagal membaca file cadangan JSON.', 'error');
      }
    };
    reader.readAsText(file);
    event.target.value = '';
  }

  function confirmResetAllData() {
    showConfirmModal(
      'Hapus Seluruh Data?',
      'Semua daftar ujian, draf, kunci jawaban, foto lembar jawaban, dan hasil pemeriksaan siswa akan dihapus permanen dari perangkat ini.',
      async () => {
        appState = store.createDefaultState();
        activeReviewSheetId = null;
        detailExamId = appState.activeExamId;
        examSubView = 'list';
        await store.clearStorage();
        await persistState();
        initUI();
        showToast('Seluruh data SIKOREKSI telah direset.');
        switchTab('dashboard');
      }
    );
  }

  function applySampleData() {
    appState = store.createSampleState();
    const active = currentExam();
    activeReviewSheetId = active && active.sheets[0] ? active.sheets[0].id : null;
    detailExamId = appState.activeExamId;
    examSubView = 'list';
    persistState();
    initUI();
    showToast('Data simulasi dimuat (1 ujian Biologi terverifikasi + 1 draf AKM 6 tipe siap diedit)!');
  }

  function loadSampleData() {
    const hasExisting = appState.exams.some(ex => ex.sheets.length > 0 || Boolean(ex.examInfo.school) || Boolean(ex.examInfo.subject));
    if (hasExisting) {
      showConfirmModal(
        'Timpa dengan Data Simulasi?',
        'Seluruh data ujian dan draf yang ada saat ini akan digantikan oleh data simulasi. Lanjutkan?',
        applySampleData
      );
      return;
    }
    applySampleData();
  }

  // ==========================================
  // EVENT WIRING & INITIALIZATION
  // ==========================================
  function initUI() {
    detailExamId = appState.activeExamId;
    renderExamManagerView();
    syncAnswerKeyDraftUI();
    renderScanQueue();
    updateBadges();
    updateDashboard();
    preparePrintReport(appState.currentReportType || 'daftar-nilai');
    updateStorageStatusUI();
  }

  function bindEvents() {
    // Main navigation
    document.querySelectorAll('.nav-item[data-tab], .bottom-nav-btn[data-tab]').forEach(btn => {
      btn.addEventListener('click', () => {
        if (btn.dataset.tab === 'data-ujian') examSubView = 'list';
        switchTab(btn.dataset.tab);
      });
    });
    $('mobile-menu-btn').addEventListener('click', openMobileDrawer);
    $('bottom-menu-btn').addEventListener('click', openMobileDrawer);
    $('close-sidebar-btn').addEventListener('click', closeMobileDrawer);
    $('drawer-backdrop').addEventListener('click', closeMobileDrawer);

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') closeAllModals();
    });

    // Dashboard
    $('btn-dash-detail').addEventListener('click', () => openExamDetail(appState.activeExamId));
    $('btn-dash-scan').addEventListener('click', () => switchTab('scan-jawaban'));
    $('btn-load-sample').addEventListener('click', loadSampleData);

    // Multi-exam Draft List + Roster Manager + Detail Page + Edit Button
    $('subtab-exams').addEventListener('click', () => setExamManagerTab('exams'));
    $('subtab-rosters').addEventListener('click', () => setExamManagerTab('rosters'));

    $('btn-new-roster').addEventListener('click', () => openRosterEditor(null));
    $('btn-cancel-roster').addEventListener('click', () => {
      $('roster-editor-card').classList.add('hidden');
      editingRosterId = null;
    });
    $('btn-parse-roster-paste').addEventListener('click', () => {
      const raw = $('roster-paste-input').value;
      const parsed = store.parseRosterText(raw);
      if (parsed.length === 0) {
        showToast('Tidak ditemukan nama siswa pada teks yang ditempel.', 'warning');
        return;
      }
      draftRosterStudents = parsed;
      $('roster-paste-input').value = '';
      renderRosterStudentsTable();
      showToast(`${parsed.length} siswa berhasil diuraikan ke tabel roster!`);
    });
    $('btn-add-roster-row').addEventListener('click', () => {
      const used = new Set(draftRosterStudents.map(s => parseInt(s.absen, 10)));
      let nextAbsen = 1;
      while (used.has(nextAbsen) && nextAbsen < 255) nextAbsen++;
      draftRosterStudents.push({ id: `stu_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, absen: nextAbsen, name: '', nisn: '' });
      renderRosterStudentsTable();
    });
    $('roster-students-tbody').addEventListener('input', (e) => {
      const el = e.target;
      const idx = parseInt(el.dataset.idx, 10);
      if (!Number.isFinite(idx) || !draftRosterStudents[idx]) return;
      if (el.dataset.action === 'roster-row-absen') {
        const n = parseInt(el.value, 10);
        draftRosterStudents[idx].absen = Number.isFinite(n) ? Math.max(1, Math.min(255, n)) : 1;
      } else if (el.dataset.action === 'roster-row-name') {
        draftRosterStudents[idx].name = el.value;
      } else if (el.dataset.action === 'roster-row-nisn') {
        draftRosterStudents[idx].nisn = el.value;
      }
    });
    $('roster-students-tbody').addEventListener('click', (e) => {
      const del = e.target.closest('[data-action="roster-row-del"]');
      if (!del) return;
      const idx = parseInt(del.dataset.idx, 10);
      if (Number.isFinite(idx)) {
        draftRosterStudents.splice(idx, 1);
        renderRosterStudentsTable();
      }
    });
    $('btn-save-roster').addEventListener('click', saveDraftRoster);

    $('roster-list-grid').addEventListener('click', (e) => {
      const editBtn = e.target.closest('[data-action="roster-edit"]');
      if (editBtn) {
        openRosterEditor(editBtn.dataset.id);
        return;
      }
      const delBtn = e.target.closest('[data-action="roster-delete"]');
      if (delBtn) {
        const rid = delBtn.dataset.id;
        showConfirmModal(
          'Hapus Roster Kelas?',
          'Daftar siswa kelas ini akan dihapus dan tautan dari ujian terkait akan dilepas (nilai siswa yang sudah ada tidak terhapus).',
          () => {
            appState.rosters = (appState.rosters || []).filter(r => r.id !== rid);
            (appState.exams || []).forEach(ex => {
              if (ex && ex.rosterId === rid) ex.rosterId = null;
            });
            if (editingRosterId === rid) {
              $('roster-editor-card').classList.add('hidden');
              editingRosterId = null;
            }
            persistState();
            renderRostersList();
            updateDashboard();
            showToast('Roster kelas berhasil dihapus.');
          }
        );
      }
    });

    $('exam-roster-select').addEventListener('change', () => {
      const r = getRosterById($('exam-roster-select').value);
      if (!r) return;
      if (!$('exam-class').value.trim()) $('exam-class').value = r.className;
      if (r.students && r.students.length > 0) $('exam-students-count').value = r.students.length;
    });

    $('btn-new-draft').addEventListener('click', () => {
      const fresh = store.createExamDraft();
      appState.exams.unshift(fresh);
      appState.activeExamId = fresh.id;
      detailExamId = fresh.id;
      activeReviewSheetId = null;
      persistState();
      updateBadges();
      updateDashboard();
      setExamSubView('editor', fresh.id);
      showToast('Draf ujian baru dibuat. Lengkapi identitas lalu atur soal & LJK.');
    });

    $('exam-drafts-grid').addEventListener('click', (e) => {
      const detailBtn = e.target.closest('[data-action="exam-detail"]');
      if (detailBtn) {
        openExamDetail(detailBtn.dataset.id);
        return;
      }
      const actBtn = e.target.closest('[data-action="exam-activate"]');
      if (actBtn) {
        setActiveExamById(actBtn.dataset.id);
        renderExamsList();
        showToast('Ujian aktif berhasil diganti.');
        return;
      }
      const dupBtn = e.target.closest('[data-action="exam-duplicate"]');
      if (dupBtn) {
        const src = appState.exams.find(ex => ex.id === dupBtn.dataset.id);
        if (!src) return;
        const copy = store.duplicateExamAsDraft(src);
        appState.exams.unshift(copy);
        appState.activeExamId = copy.id;
        persistState();
        openExamDetail(copy.id);
        showToast('Salinan draf baru dibuat dan siap diedit!');
        return;
      }
      const delBtn = e.target.closest('[data-action="exam-delete"]');
      if (delBtn) {
        const targetId = delBtn.dataset.id;
        showConfirmModal(
          'Hapus Ujian / Draf?',
          'Seluruh kunci jawaban dan lembar siswa pada ujian ini akan dihapus permanen.',
          () => {
            appState.exams = appState.exams.filter(ex => ex.id !== targetId);
            if (appState.exams.length === 0) {
              const fallback = store.createExamDraft();
              appState.exams.push(fallback);
            }
            if (appState.activeExamId === targetId) {
              appState.activeExamId = appState.exams[0].id;
            }
            activeReviewSheetId = null;
            persistState();
            initUI();
            showToast('Ujian / draf berhasil dihapus.');
          }
        );
      }
    });

    // Detail Page Actions (including Edit button for unscanned drafts!)
    $('btn-detail-back').addEventListener('click', () => setExamSubView('list'));
    $('btn-detail-edit').addEventListener('click', () => {
      const exam = appState.exams.find(ex => ex.id === detailExamId) || currentExam();
      if (!exam) return;
      if (!store.isExamEditable(exam)) {
        showToast('Draf sudah memiliki lembar pindaian sehingga tidak bisa diedit. Gunakan Duplikat Draf.', 'warning');
        return;
      }
      setActiveExamById(exam.id);
      setExamSubView('editor', exam.id);
    });
    $('btn-detail-duplicate').addEventListener('click', () => {
      const exam = appState.exams.find(ex => ex.id === detailExamId) || currentExam();
      if (!exam) return;
      const copy = store.duplicateExamAsDraft(exam);
      appState.exams.unshift(copy);
      appState.activeExamId = copy.id;
      persistState();
      openExamDetail(copy.id);
      showToast('Salinan draf baru dibuat! Klik Edit untuk mengubah soal.');
    });
    $('btn-detail-scan').addEventListener('click', () => {
      if (detailExamId) setActiveExamById(detailExamId);
      switchTab('scan-jawaban');
    });
    $('btn-detail-print-ljk').addEventListener('click', () => {
      if (detailExamId) setActiveExamById(detailExamId);
      appState.currentReportType = 'template-ljk';
      switchTab('laporan');
    });

    $('btn-editor-cancel').addEventListener('click', () => openExamDetail(appState.activeExamId));
    $('form-exam-info').addEventListener('submit', (e) => {
      e.preventDefault();
      saveExamIdentityFromForm(false);
    });
    $('btn-save-and-to-key').addEventListener('click', () => saveExamIdentityFromForm(true));

    // Locked banner actions on Kunci Jawaban
    $('btn-locked-to-detail').addEventListener('click', () => openExamDetail(appState.activeExamId));
    $('btn-locked-duplicate').addEventListener('click', () => {
      const exam = currentExam();
      if (!exam) return;
      const copy = store.duplicateExamAsDraft(exam);
      appState.exams.unshift(copy);
      setActiveExamById(copy.id);
      syncAnswerKeyDraftUI();
      showToast('Salinan draf baru dibuat! Anda kini bebas mengedit seluruh soal.');
    });

    // 6-Type Kunci Jawaban & Live LJK Preview
    $('btn-apply-all-counts').addEventListener('click', () => {
      syncCountsAndOptionsIntoDraft(true);
      showToast('Jumlah & opsi 6 tipe soal diperbarui pada pratinjau LJK.');
    });

    ['cfg-pg-count', 'cfg-pgk-count', 'cfg-bs-count', 'cfg-jodoh-count', 'cfg-isian-count', 'cfg-essay-count'].forEach(id => {
      $(id).addEventListener('change', () => {
        if (String($(id).value || '').trim() !== '') {
          syncCountsAndOptionsIntoDraft(true);
        }
      });
    });

    ['cfg-ljk-shape', 'cfg-ljk-id-mode', 'cfg-packet-mode', 'cfg-mark-style', 'cfg-pgk-scoring', 'cfg-kktp', 'cfg-essay-default-height'].forEach(id => {
      $(id).addEventListener('change', () => {
        readGlobalControlsIntoDraft();
        renderAllKeyEditorsUI();
        updateLiveLjkPreview(true);
      });
    });

    $('btn-edit-packet-a').addEventListener('click', () => {
      activeKeyPacket = 'A';
      updatePacketEditorBarUI();
      renderAllKeyEditorsUI();
      setKeyEditorLockState(!store.isExamEditable(currentExam()));
      updateLiveLjkPreview(true);
    });
    $('btn-edit-packet-b').addEventListener('click', () => {
      if (draftAnswerKey.packetMode !== 'ab') return;
      if (!draftAnswerKey.packetB) scoring.syncPacketBStructure(draftAnswerKey);
      activeKeyPacket = 'B';
      updatePacketEditorBarUI();
      renderAllKeyEditorsUI();
      setKeyEditorLockState(!store.isExamEditable(currentExam()));
      updateLiveLjkPreview(true);
    });
    $('btn-copy-packet-a-to-b').addEventListener('click', () => {
      if (draftAnswerKey.packetMode !== 'ab') return;
      draftAnswerKey.packetB = cloneKeyArrays(draftAnswerKey, draftAnswerKey.defaultEssayBoxHeight || 4);
      activeKeyPacket = 'B';
      updatePacketEditorBarUI();
      renderAllKeyEditorsUI();
      showToast('Seluruh kunci & rubrik Paket A disalin ke Paket B.');
    });

    ['cfg-pg-options', 'cfg-pgk-options', 'cfg-jodoh-options'].forEach(id => {
      $(id).addEventListener('change', () => syncCountsAndOptionsIntoDraft(true));
    });

    $('btn-apply-essay-height').addEventListener('click', () => {
      const raw = parseInt($('cfg-essay-default-height').value, 10);
      const h = Number.isFinite(raw) ? Math.max(2, Math.min(15, raw)) : 4;
      $('cfg-essay-default-height').value = h;
      draftAnswerKey.defaultEssayBoxHeight = h;
      draftAnswerKey.essayKeys.forEach(e => { e.boxHeight = h; });
      if (draftAnswerKey.packetMode === 'ab') scoring.syncPacketBStructure(draftAnswerKey);
      renderAllKeyEditorsUI();
      updateLiveLjkPreview(true);
      showToast(`Tinggi kotak seluruh soal Essay diatur ke ${h} baris.`);
    });

    document.querySelectorAll('.qtype-tab[data-qtype]').forEach(btn => {
      btn.addEventListener('click', () => switchQTypeSubTab(btn.dataset.qtype));
    });

    // Bulk weights (shared across Packet A & B)
    const syncSharedAfterEdit = () => {
      if (draftAnswerKey.packetMode === 'ab') scoring.syncPacketBStructure(draftAnswerKey);
    };
    $('btn-bulk-pg-weight').addEventListener('click', () => {
      const w = Math.max(0.5, parseFloat($('bulk-pg-weight').value) || 1);
      draftAnswerKey.pgKeys.forEach(k => { k.weight = w; });
      syncSharedAfterEdit();
      renderAllKeyEditorsUI();
      calculateMaxScoreDisplay();
    });
    $('btn-bulk-pgk-weight').addEventListener('click', () => {
      const w = Math.max(0.5, parseFloat($('bulk-pgk-weight').value) || 2);
      draftAnswerKey.pgKompleksKeys.forEach(k => { k.weight = w; });
      syncSharedAfterEdit();
      renderAllKeyEditorsUI();
      calculateMaxScoreDisplay();
    });
    $('btn-bulk-bs-weight').addEventListener('click', () => {
      const w = Math.max(0.5, parseFloat($('bulk-bs-weight').value) || 1);
      draftAnswerKey.benarSalahKeys.forEach(k => { k.weight = w; });
      syncSharedAfterEdit();
      renderAllKeyEditorsUI();
      calculateMaxScoreDisplay();
    });
    $('btn-bulk-jodoh-weight').addEventListener('click', () => {
      const w = Math.max(0.5, parseFloat($('bulk-jodoh-weight').value) || 1);
      draftAnswerKey.menjodohkanKeys.forEach(k => { k.weight = w; });
      syncSharedAfterEdit();
      renderAllKeyEditorsUI();
      calculateMaxScoreDisplay();
    });
    $('btn-bulk-isian-weight').addEventListener('click', () => {
      const w = Math.max(0.5, parseFloat($('bulk-isian-weight').value) || 2);
      draftAnswerKey.isianSingkatKeys.forEach(k => { k.weight = w; });
      syncSharedAfterEdit();
      renderAllKeyEditorsUI();
      calculateMaxScoreDisplay();
    });

    // Delegated key clicks & changes for all 6 types (Packet A or Packet B aware)
    $('pg-key-grid').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-action="set-pg-key"]');
      if (!btn) return;
      const idx = parseInt(btn.dataset.idx, 10);
      const ks = getActiveEditingKeySet();
      if (ks.pgKeys[idx]) {
        ks.pgKeys[idx].key = btn.dataset.opt;
        renderAllKeyEditorsUI();
      }
    });
    $('pg-key-grid').addEventListener('change', (e) => {
      const input = e.target.closest('[data-action="set-pg-weight"]');
      if (!input) return;
      const idx = parseInt(input.dataset.idx, 10);
      if (draftAnswerKey.pgKeys[idx]) {
        const w = parseFloat(input.value);
        draftAnswerKey.pgKeys[idx].weight = Number.isFinite(w) && w >= 0 ? w : 0;
        syncSharedAfterEdit();
        calculateMaxScoreDisplay();
      }
    });

    $('pgk-key-grid').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-action="toggle-pgk-key"]');
      if (!btn) return;
      const idx = parseInt(btn.dataset.idx, 10);
      const item = getActiveEditingKeySet().pgKompleksKeys[idx];
      if (!item) return;
      const opt = btn.dataset.opt;
      const set = new Set(item.keys || []);
      if (set.has(opt)) set.delete(opt);
      else set.add(opt);
      item.keys = Array.from(set).sort();
      renderAllKeyEditorsUI();
    });
    $('pgk-key-grid').addEventListener('change', (e) => {
      const input = e.target.closest('[data-action="set-pgk-weight"]');
      if (!input) return;
      const idx = parseInt(input.dataset.idx, 10);
      if (draftAnswerKey.pgKompleksKeys[idx]) {
        const w = parseFloat(input.value);
        draftAnswerKey.pgKompleksKeys[idx].weight = Number.isFinite(w) && w >= 0 ? w : 0;
        syncSharedAfterEdit();
        calculateMaxScoreDisplay();
      }
    });

    $('bs-key-grid').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-action="set-bs-key"]');
      if (!btn) return;
      const idx = parseInt(btn.dataset.idx, 10);
      const ks = getActiveEditingKeySet();
      if (ks.benarSalahKeys[idx]) {
        ks.benarSalahKeys[idx].key = btn.dataset.opt;
        renderAllKeyEditorsUI();
      }
    });
    $('bs-key-grid').addEventListener('change', (e) => {
      const input = e.target.closest('[data-action="set-bs-weight"]');
      if (!input) return;
      const idx = parseInt(input.dataset.idx, 10);
      if (draftAnswerKey.benarSalahKeys[idx]) {
        const w = parseFloat(input.value);
        draftAnswerKey.benarSalahKeys[idx].weight = Number.isFinite(w) && w >= 0 ? w : 0;
        syncSharedAfterEdit();
        calculateMaxScoreDisplay();
      }
    });

    $('jodoh-key-grid').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-action="set-jodoh-key"]');
      if (!btn) return;
      const idx = parseInt(btn.dataset.idx, 10);
      const ks = getActiveEditingKeySet();
      if (ks.menjodohkanKeys[idx]) {
        ks.menjodohkanKeys[idx].key = btn.dataset.opt;
        renderAllKeyEditorsUI();
      }
    });
    $('jodoh-key-grid').addEventListener('change', (e) => {
      const input = e.target.closest('[data-action="set-jodoh-weight"]');
      if (!input) return;
      const idx = parseInt(input.dataset.idx, 10);
      if (draftAnswerKey.menjodohkanKeys[idx]) {
        const w = parseFloat(input.value);
        draftAnswerKey.menjodohkanKeys[idx].weight = Number.isFinite(w) && w >= 0 ? w : 0;
        syncSharedAfterEdit();
        calculateMaxScoreDisplay();
      }
    });

    $('isian-key-list').addEventListener('input', (e) => {
      const ks = getActiveEditingKeySet();
      const keyIn = e.target.closest('[data-action="set-isian-key"]');
      if (keyIn) {
        const idx = parseInt(keyIn.dataset.idx, 10);
        if (ks.isianSingkatKeys[idx]) ks.isianSingkatKeys[idx].key = keyIn.value;
        return;
      }
      const rubIn = e.target.closest('[data-action="set-isian-rubric"]');
      if (rubIn) {
        const idx = parseInt(rubIn.dataset.idx, 10);
        if (ks.isianSingkatKeys[idx]) ks.isianSingkatKeys[idx].rubric = rubIn.value;
      }
    });
    $('isian-key-list').addEventListener('change', (e) => {
      const wIn = e.target.closest('[data-action="set-isian-weight"]');
      if (wIn) {
        const idx = parseInt(wIn.dataset.idx, 10);
        if (draftAnswerKey.isianSingkatKeys[idx]) {
          const w = parseFloat(wIn.value);
          draftAnswerKey.isianSingkatKeys[idx].weight = Number.isFinite(w) && w >= 0 ? w : 0;
          syncSharedAfterEdit();
          calculateMaxScoreDisplay();
        }
        return;
      }
      const caseIn = e.target.closest('[data-action="set-isian-case"]');
      if (caseIn) {
        const idx = parseInt(caseIn.dataset.idx, 10);
        if (draftAnswerKey.isianSingkatKeys[idx]) {
          draftAnswerKey.isianSingkatKeys[idx].caseSensitive = caseIn.checked;
          syncSharedAfterEdit();
        }
      }
    });

    $('essay-key-list').addEventListener('input', (e) => {
      const rubIn = e.target.closest('[data-action="set-essay-rubric"]');
      if (rubIn) {
        const idx = parseInt(rubIn.dataset.idx, 10);
        const ks = getActiveEditingKeySet();
        if (ks.essayKeys[idx]) ks.essayKeys[idx].rubric = rubIn.value;
      }
    });
    $('essay-key-list').addEventListener('change', (e) => {
      const maxIn = e.target.closest('[data-action="set-essay-max"]');
      if (maxIn) {
        const idx = parseInt(maxIn.dataset.idx, 10);
        if (draftAnswerKey.essayKeys[idx]) {
          const v = parseFloat(maxIn.value);
          draftAnswerKey.essayKeys[idx].maxScore = Number.isFinite(v) && v >= 0 ? Math.min(100, v) : 0;
          syncSharedAfterEdit();
          calculateMaxScoreDisplay();
          updateLiveLjkPreview(false);
        }
        return;
      }
      const hIn = e.target.closest('[data-action="set-essay-height"]');
      if (hIn) {
        const idx = parseInt(hIn.dataset.idx, 10);
        if (draftAnswerKey.essayKeys[idx]) {
          const rawStr = String(hIn.value || '').trim();
          const h = rawStr === '' ? NaN : parseInt(rawStr, 10);
          draftAnswerKey.essayKeys[idx].boxHeight = Number.isFinite(h) ? h : NaN;
          syncSharedAfterEdit();
          updateLiveLjkPreview(true);
        }
      }
    });

    // Validation summary jump links (switches Packet A/B & section, then focuses first focusable control)
    $('key-validation-list').addEventListener('click', (e) => {
      const btn = e.target.closest('.validation-link');
      if (!btn) return;
      const errPkt = btn.dataset.errPacket === 'B' ? 'B' : 'A';
      if (draftAnswerKey.packetMode === 'ab' && activeKeyPacket !== errPkt) {
        activeKeyPacket = errPkt;
        updatePacketEditorBarUI();
        renderAllKeyEditorsUI();
      }
      const sec = btn.dataset.errSection;
      const fieldId = btn.dataset.errField;
      if (['pg', 'pgKompleks', 'benarSalah', 'menjodohkan', 'isianSingkat', 'essay'].includes(sec)) {
        switchQTypeSubTab(sec);
      }
      const el = $(fieldId);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        const focusTarget = el.matches('input, select, textarea, button')
          ? el
          : (el.querySelector('button, input, select, textarea') || el);
        if (focusTarget === el && !el.hasAttribute('tabindex')) {
          el.setAttribute('tabindex', '-1');
        }
        if (typeof focusTarget.focus === 'function') focusTarget.focus();
      }
    });

    $('btn-save-answer-key').addEventListener('click', saveAnswerKeyWithValidation);
    $('btn-view-active-detail').addEventListener('click', () => openExamDetail(appState.activeExamId));
    $('btn-toggle-live-ljk').addEventListener('click', () => {
      $('live-ljk-preview').classList.toggle('is-collapsed');
    });
    $('btn-print-live-ljk').addEventListener('click', () => {
      const exam = currentExam();
      if (exam && store.isExamEditable(exam)) {
        const ok = saveAnswerKeyWithValidation();
        if (!ok) return;
      }
      appState.currentReportType = 'template-ljk';
      switchTab('laporan');
    });

    // Scan & Camera
    $('btn-open-ljk-template').addEventListener('click', () => {
      appState.currentReportType = 'template-ljk';
      switchTab('laporan');
    });
    $('btn-open-manual-modal').addEventListener('click', openManualEntryModal);
    $('btn-close-manual-modal').addEventListener('click', closeManualEntryModal);
    $('btn-cancel-manual-modal').addEventListener('click', closeManualEntryModal);
    $('form-manual-entry').addEventListener('submit', handleManualEntrySubmit);

    $('upload-images-input').addEventListener('change', handleImageUpload);
    $('native-camera-input').addEventListener('change', handleImageUpload);
    $('upload-pdf-input').addEventListener('change', handlePdfUpload);
    $('btn-toggle-camera').addEventListener('click', toggleCameraScanner);
    $('btn-swap-camera').addEventListener('click', swapCameraFacing);
    $('btn-stop-camera').addEventListener('click', () => stopCamera(true));
    $('btn-capture-photo').addEventListener('click', captureCameraPhoto);
    $('btn-process-all').addEventListener('click', processAllQueuedSheets);

    $('scan-queue-grid').addEventListener('click', (e) => {
      const revBtn = e.target.closest('[data-action="review-sheet"]');
      if (revBtn) { openSheetForReview(revBtn.dataset.id); return; }
      const delBtn = e.target.closest('[data-action="delete-sheet"]');
      if (delBtn) deleteSheet(delBtn.dataset.id);
    });

    // Review workspace
    $('select-student-review').addEventListener('change', () => {
      previewZoom = 1;
      renderReviewWorkspace();
    });
    $('btn-rev-prev').addEventListener('click', () => stepReviewStudent(-1));
    $('btn-rev-next').addEventListener('click', () => stepReviewStudent(1));
    $('btn-empty-to-scan').addEventListener('click', () => switchTab('scan-jawaban'));
    $('btn-toggle-preview').addEventListener('click', () => $('review-preview-body').classList.toggle('is-collapsed'));
    $('btn-zoom-in').addEventListener('click', () => {
      previewZoom = Math.min(2.5, Number((previewZoom + 0.25).toFixed(2)));
      applyPreviewZoom();
    });
    $('btn-zoom-out').addEventListener('click', () => {
      previewZoom = Math.max(0.75, Number((previewZoom - 0.25).toFixed(2)));
      applyPreviewZoom();
    });
    $('btn-rotate-img').addEventListener('click', async () => {
      const exam = currentExam();
      const sheet = exam && exam.sheets.find(s => s.id === activeReviewSheetId);
      if (!sheet || !sheet.imageData) return;
      try {
        sheet.imageData = await rotateImageDataUrl90(sheet.imageData);
        sheet.omrCorners = null;
        $('review-image-preview').src = sheet.imageData;
        persistState();
        renderScanQueue();
        showToast('Foto diputar 90° dan disimpan.');
      } catch (_err) {
        showToast('Gagal memutar foto.', 'error');
      }
    });
    $('btn-open-calibration').addEventListener('click', openCalibrationModal);

    // Identity auto-save in Review
    const syncReviewIdentity = (immediate) => {
      const exam = currentExam();
      const sheet = exam && exam.sheets.find(s => s.id === activeReviewSheetId);
      if (!sheet) return;
      sheet.studentName = $('rev-student-name').value.trim() || sheet.studentName || 'Tanpa Nama';
      sheet.studentNumber = $('rev-student-id').value.trim();
      sheet.studentClass = $('rev-student-class').value.trim();
      refreshReviewSelectOption(sheet);
      if (immediate) {
        persistState();
        renderScanQueue();
      } else {
        schedulePersist();
      }
    };
    ['rev-student-name', 'rev-student-id', 'rev-student-class'].forEach(id => {
      $(id).addEventListener('input', () => syncReviewIdentity(false));
      $(id).addEventListener('change', () => syncReviewIdentity(true));
    });
    $('rev-student-packet').addEventListener('change', () => {
      const exam = currentExam();
      const sheet = exam && exam.sheets.find(s => s.id === activeReviewSheetId);
      if (!exam || !sheet) return;
      sheet.packet = $('rev-student-packet').value === 'B' ? 'B' : 'A';
      sheet.packetConfidence = 'ok';
      scoring.recalculateSheetScore(sheet, exam.answerKey);
      persistState();
      renderReviewWorkspace();
      showToast(`Paket lembar diubah ke Paket ${sheet.packet}.`);
    });

    // Single-select OMR taps (PG, Benar/Salah, Menjodohkan)
    const handleSingleOmrTap = (e) => {
      const btn = e.target.closest('[data-action="rev-single-pick"]');
      if (!btn) return;
      const exam = currentExam();
      const sheet = exam && exam.sheets.find(s => s.id === activeReviewSheetId);
      if (!exam || !sheet) return;
      const section = btn.dataset.section;
      const qIdx = parseInt(btn.dataset.qidx, 10);
      const val = btn.dataset.opt || '';
      const key = scoring.resolveEffectiveAnswerKey(exam.answerKey, sheet.packet);

      let kObj, options;
      if (section === 'pg') {
        sheet.pgAnswers[qIdx] = val;
        sheet.pgFlags[qIdx] = val ? 'ok' : 'empty';
        kObj = key.pgKeys[qIdx];
        options = scoring.getOptionLetters(key.optionsCount, 3, 5, 5);
      } else if (section === 'benarSalah') {
        sheet.benarSalahAnswers[qIdx] = val;
        sheet.benarSalahFlags[qIdx] = val ? 'ok' : 'empty';
        kObj = key.benarSalahKeys[qIdx];
        options = ['B', 'S'];
      } else if (section === 'menjodohkan') {
        sheet.menjodohkanAnswers[qIdx] = val;
        sheet.menjodohkanFlags[qIdx] = val ? 'ok' : 'empty';
        kObj = key.menjodohkanKeys[qIdx];
        options = scoring.getOptionLetters(key.menjodohkanOptionsCount, 2, 8, 5);
      }

      const card = document.querySelector(`[data-card-key="${section}-${qIdx}"]`);
      const mark = section === 'pg' ? sheet.pgMarks[qIdx] : (section === 'benarSalah' ? sheet.benarSalahMarks[qIdx] : sheet.menjodohkanMarks[qIdx]);
      if (card && kObj) {
        card.className = singleCardStatusClass(kObj.key, val, val ? 'ok' : 'empty');
        card.innerHTML = buildSingleOmrCardInner(section, kObj.num, qIdx, kObj.key, val, val ? 'ok' : 'empty', mark, options);
      }
      updateReviewLiveScoreDisplay(sheet);
      persistState();
    };
    ['rev-pg-grid', 'rev-bs-grid', 'rev-jodoh-grid'].forEach(id => {
      $(id).addEventListener('click', handleSingleOmrTap);
    });

    // PG Kompleks multi-toggle taps
    $('rev-pgk-grid').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-action="rev-pgk-toggle"]');
      if (!btn) return;
      const exam = currentExam();
      const sheet = exam && exam.sheets.find(s => s.id === activeReviewSheetId);
      if (!exam || !sheet) return;
      const effKey = scoring.resolveEffectiveAnswerKey(exam.answerKey, sheet.packet);
      const qIdx = parseInt(btn.dataset.qidx, 10);
      const opt = btn.dataset.opt;
      const set = new Set(sheet.pgKompleksAnswers[qIdx] || []);
      if (set.has(opt)) set.delete(opt);
      else set.add(opt);
      sheet.pgKompleksAnswers[qIdx] = Array.from(set).sort();
      sheet.pgKompleksFlags[qIdx] = sheet.pgKompleksAnswers[qIdx].length > 0 ? 'ok' : 'empty';

      const kObj = effKey.pgKompleksKeys[qIdx];
      const pgkOpts = scoring.getOptionLetters(effKey.pgKompleksOptionsCount, 3, 6, 5);
      const card = $('rev-pgk-grid').querySelector(`[data-pgk-card="${qIdx}"]`);
      if (card && kObj) {
        card.className = pgkCardStatusClass(kObj, sheet.pgKompleksAnswers[qIdx], sheet.pgKompleksFlags[qIdx], effKey.pgKompleksScoring);
        card.innerHTML = buildPgkCardInner(kObj, qIdx, sheet.pgKompleksAnswers[qIdx], sheet.pgKompleksFlags[qIdx], sheet.pgKompleksMarks[qIdx], pgkOpts, effKey.pgKompleksScoring);
      }
      updateReviewLiveScoreDisplay(sheet);
      persistState();
    });

    // Isian Singkat review handlers
    const handleIsianReviewUpdate = (e, immediate) => {
      const exam = currentExam();
      const sheet = exam && exam.sheets.find(s => s.id === activeReviewSheetId);
      if (!exam || !sheet) return;
      const effKey = scoring.resolveEffectiveAnswerKey(exam.answerKey, sheet.packet);
      const scIn = e.target.closest('[data-action="rev-isian-score"]');
      if (scIn) {
        const iIdx = parseInt(scIn.dataset.iidx, 10);
        const maxW = (effKey.isianSingkatKeys[iIdx] && effKey.isianSingkatKeys[iIdx].weight) || 0;
        const val = parseFloat(scIn.value);
        const clamped = Number.isNaN(val) ? 0 : Math.min(maxW, Math.max(0, val));
        sheet.isianSingkatScores[iIdx] = clamped;
        if (immediate) scIn.value = clamped;
        updateReviewLiveScoreDisplay(sheet);
        if (immediate) persistState();
        else schedulePersist();
        return;
      }
      const txtIn = e.target.closest('[data-action="rev-isian-text"]');
      if (txtIn) {
        const iIdx = parseInt(txtIn.dataset.iidx, 10);
        sheet.isianSingkatAnswers[iIdx] = txtIn.value;
        if (immediate) persistState();
        else schedulePersist();
      }
    };
    $('rev-isian-list').addEventListener('input', (e) => handleIsianReviewUpdate(e, false));
    $('rev-isian-list').addEventListener('change', (e) => handleIsianReviewUpdate(e, true));
    $('rev-isian-list').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-action="rev-isian-auto"]');
      if (!btn) return;
      const exam = currentExam();
      const sheet = exam && exam.sheets.find(s => s.id === activeReviewSheetId);
      if (!exam || !sheet) return;
      const effKey = scoring.resolveEffectiveAnswerKey(exam.answerKey, sheet.packet);
      const iIdx = parseInt(btn.dataset.iidx, 10);
      const kObj = effKey.isianSingkatKeys[iIdx];
      if (!kObj) return;
      const txtEl = $(`rev-isian-text-${iIdx}`);
      const ansText = txtEl ? txtEl.value : (sheet.isianSingkatAnswers[iIdx] || '');
      sheet.isianSingkatAnswers[iIdx] = ansText;
      const res = scoring.evaluateShortAnswer(ansText, kObj.key, kObj.weight, kObj.caseSensitive);
      sheet.isianSingkatScores[iIdx] = res.recommendedScore;
      sheet.isianSingkatAutoNotes[iIdx] = res.note;
      const scEl = $(`rev-isian-score-${iIdx}`);
      if (scEl) scEl.value = res.recommendedScore;
      const noteEl = $('rev-isian-list').querySelector(`[data-isian-note="${iIdx}"]`);
      if (noteEl) noteEl.innerHTML = `<strong>Catatan:</strong> ${reports.escapeHtml(res.note)}`;
      updateReviewLiveScoreDisplay(sheet);
      persistState();
      showToast(`Isian Singkat #${kObj.num}: skor rekomendasi ${res.recommendedScore} / ${kObj.weight}`);
    });

    // Essay review handlers
    const handleEssayFieldUpdate = (e, immediate) => {
      const exam = currentExam();
      const sheet = exam && exam.sheets.find(s => s.id === activeReviewSheetId);
      if (!exam || !sheet) return;
      const effKey = scoring.resolveEffectiveAnswerKey(exam.answerKey, sheet.packet);
      const scoreIn = e.target.closest('[data-action="rev-essay-score"]');
      if (scoreIn) {
        const eIdx = parseInt(scoreIn.dataset.eidx, 10);
        const maxS = (effKey.essayKeys[eIdx] && effKey.essayKeys[eIdx].maxScore) || 0;
        const val = parseFloat(scoreIn.value);
        const clamped = Number.isNaN(val) ? 0 : Math.min(maxS, Math.max(0, val));
        sheet.essayScores[eIdx] = clamped;
        if (immediate) scoreIn.value = clamped;
        updateReviewLiveScoreDisplay(sheet);
        if (immediate) persistState();
        else schedulePersist();
        return;
      }
      const txtIn = e.target.closest('[data-action="rev-essay-text"]');
      if (txtIn) {
        const eIdx = parseInt(txtIn.dataset.eidx, 10);
        sheet.essayAnswers[eIdx] = txtIn.value;
        if (immediate) persistState();
        else schedulePersist();
      }
    };
    $('rev-essay-list').addEventListener('input', (e) => handleEssayFieldUpdate(e, false));
    $('rev-essay-list').addEventListener('change', (e) => handleEssayFieldUpdate(e, true));
    $('rev-essay-list').addEventListener('click', (e) => {
      const autoBtn = e.target.closest('[data-action="rev-essay-auto"]');
      if (!autoBtn) return;
      const exam = currentExam();
      const sheet = exam && exam.sheets.find(s => s.id === activeReviewSheetId);
      if (!exam || !sheet) return;
      const effKey = scoring.resolveEffectiveAnswerKey(exam.answerKey, sheet.packet);
      const eIdx = parseInt(autoBtn.dataset.eidx, 10);
      const eObj = effKey.essayKeys[eIdx];
      if (!eObj) return;
      const textEl = $(`rev-essay-text-${eIdx}`);
      const studentText = textEl ? textEl.value : (sheet.essayAnswers[eIdx] || '');
      sheet.essayAnswers[eIdx] = studentText;
      const evalRes = scoring.evaluateEssayByRubric(studentText, eObj.rubric, eObj.maxScore);
      sheet.essayScores[eIdx] = evalRes.recommendedScore;
      sheet.essayAiNotes[eIdx] = evalRes.note;
      const scoreEl = $(`rev-essay-score-${eIdx}`);
      if (scoreEl) scoreEl.value = evalRes.recommendedScore;
      const noteEl = $('rev-essay-list').querySelector(`[data-essay-note="${eIdx}"]`);
      if (noteEl) noteEl.innerHTML = `<strong>Catatan Sistem:</strong> ${reports.escapeHtml(evalRes.note)}`;
      updateReviewLiveScoreDisplay(sheet);
      persistState();
      showToast(`Rekomendasi skor Essay #${eObj.num}: ${evalRes.recommendedScore} / ${eObj.maxScore}`);
    });

    $('btn-verify-student').addEventListener('click', confirmAndVerifyStudent);

    // Calibration modal drag handlers
    const calCanvas = $('calibration-canvas');
    calCanvas.addEventListener('pointerdown', (e) => {
      if (!calState.corners) return;
      const pt = getCanvasPointerPos(calCanvas, e);
      const cssScale = getCalibrationCssScale(calCanvas);
      let closest = null;
      let minDist = Math.max(36, Math.round(28 * cssScale));
      ['tl', 'tr', 'br', 'bl'].forEach(k => {
        const d = Math.hypot(pt.x - calState.corners[k].x, pt.y - calState.corners[k].y);
        if (d < minDist) { minDist = d; closest = k; }
      });
      if (closest) {
        calState.draggingKey = closest;
        if (calCanvas.setPointerCapture) calCanvas.setPointerCapture(e.pointerId);
        drawCalibrationCanvas();
      }
    });
    calCanvas.addEventListener('pointermove', (e) => {
      if (!calState.draggingKey || !calState.corners) return;
      calState.corners[calState.draggingKey] = getCanvasPointerPos(calCanvas, e);
      drawCalibrationCanvas();
    });
    const endCalDrag = () => {
      if (calState.draggingKey) { calState.draggingKey = null; drawCalibrationCanvas(); }
    };
    calCanvas.addEventListener('pointerup', endCalDrag);
    calCanvas.addEventListener('pointercancel', endCalDrag);

    $('btn-reset-cal-corners').addEventListener('click', () => {
      calState.corners = defaultCalCorners(calState.canvasW, calState.canvasH);
      drawCalibrationCanvas();
    });
    $('btn-close-cal-modal').addEventListener('click', () => $('omr-calibration-modal').classList.add('hidden'));
    $('btn-cancel-cal').addEventListener('click', () => $('omr-calibration-modal').classList.add('hidden'));
    $('btn-apply-cal').addEventListener('click', applyCalibrationAndRescan);

    // Grades, Reports & Settings
    $('search-student-input').addEventListener('input', renderGradesTable);
    $('sort-grades-select').addEventListener('change', renderGradesTable);
    const handleDetailClick = (e) => {
      const btn = e.target.closest('[data-action="detail-student"]');
      if (btn) openSheetForReview(btn.dataset.id);
    };
    $('grades-table-body').addEventListener('click', handleDetailClick);
    $('grades-mobile-list').addEventListener('click', handleDetailClick);

    document.querySelectorAll('.report-action-card[data-report]').forEach(btn => {
      btn.addEventListener('click', () => preparePrintReport(btn.dataset.report));
    });
    $('report-student-select').addEventListener('change', updatePrintPreview);
    $('report-ljk-batch-mode').addEventListener('change', updatePrintPreview);
    $('report-ljk-packet-assign').addEventListener('change', updatePrintPreview);
    $('btn-export-csv').addEventListener('click', exportToExcelCSV);
    $('btn-print-now').addEventListener('click', () => window.print());

    $('btn-backup-json').addEventListener('click', backupDataJSON);
    $('restore-json-input').addEventListener('change', restoreDataJSON);
    $('btn-reset-all').addEventListener('click', confirmResetAllData);

    window.addEventListener('online', updateNetworkStatusUI);
    window.addEventListener('offline', updateNetworkStatusUI);
  }

  async function boot() {
    icons.hydrateIcons(document);
    bindEvents();
    updateNetworkStatusUI();
    registerServiceWorker();

    await store.initStorage();
    const saved = await store.loadState();
    if (saved) {
      appState = saved;
    }
    initUI();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})(window);
