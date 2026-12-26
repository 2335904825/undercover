/* ============================================================
   全景影像 · 个人版 — 应用逻辑
   - 图库：上传 / 缩略图 / 重命名 / 移除 / IndexedDB 本地持久化
   - 查看器：Three.js 球面全景 + 拖拽惯性 + 缩放 + 自动旋转 + 全屏
   ============================================================ */
(function () {
  'use strict';

  /* ---------------- 基础工具 ---------------- */
  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));
  const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
  const pad = (n, len) => String(n).padStart(len || 2, '0');
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const nextPaint = () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  const uid = (prefix) => (prefix || 's') + '_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8);
  const normalizeYaw = (yaw) => ((yaw % 360) + 360) % 360;
  const icon = (name, cls) => '<svg class="ico' + (cls ? ' ' + cls : '') + '" aria-hidden="true"><use href="#i-' + name + '"></use></svg>';

  function escapeHtml(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, (ch) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[ch]));
  }

  function fmtBytes(bytes) {
    if (bytes == null || isNaN(bytes)) return '—';
    const mb = bytes / 1048576;
    if (mb >= 1) return mb.toFixed(mb >= 100 ? 0 : 1) + ' MB';
    return Math.max(1, Math.round(bytes / 1024)) + ' KB';
  }

  function cleanTitle(name) {
    const base = String(name || '').replace(/\.[^./\\]+$/, '').replace(/_+/g, ' ').replace(/\s+/g, ' ').trim();
    return (base || '未命名全景').slice(0, 40);
  }

  function dataURIToBlob(dataURI) {
    const parts = String(dataURI).split(',');
    const mimeMatch = parts[0].match(/data:([^;]+)/);
    const mime = mimeMatch ? mimeMatch[1] : 'application/octet-stream';
    const bin = atob(parts[1] || '');
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new Blob([bytes], { type: mime });
  }

  function loadImageFromBlob(blob) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(blob);
      const img = new Image();
      let settled = false;
      img.decoding = 'async';
      img.onload = () => {
        if (settled) return;
        settled = true;
        URL.revokeObjectURL(url);
        resolve(img);
      };
      img.onerror = () => {
        if (settled) return;
        settled = true;
        URL.revokeObjectURL(url);
        reject(new Error('图片解码失败'));
      };
      img.src = url;
    });
  }

  /* ---------------- 常量与状态 ---------------- */
  const DB_NAME = 'pano-gallery-v1';
  const DB_VERSION = 1;
  const STORE_SCENES = 'scenes';
  const STORE_META = 'meta';
  const MAX_FILE_BYTES = 60 * 1024 * 1024;
  const ALLOWED_EXT = /\.(jpe?g|png|webp|avif|bmp|gif)$/i;
  const RATIO_TOLERANCE = 0.08; // 宽高比 2:1 上下 8% 视为标准全景图
  const MIN_FOV = 28;
  const MAX_FOV = 100;
  const PITCH_LIMIT = 85;
  const TEXTURE_CACHE_LIMIT = 3;

  const prefersReducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const state = {
    scenes: [],
    viewerOpen: false,
    currentId: null,
    drawerOpen: false,
    autoRotate: !prefersReducedMotion,
    isFullscreen: false,
    storageMode: 'local',
    seeded: false,
    importing: false,
    uploadContext: { fromViewer: false },
    activeModal: null,
    modalReturnFocus: null
  };

  let db = null;
  let engine = null;
  let engineInitFailed = false;
  let loadSeq = 0;
  let hintTimer = null;
  let dragDepth = 0;
  let lastHudKey = '';
  let toastSeq = 0;
  let els = null;

  /* ---------------- IndexedDB 封装 ---------------- */
  function openDB() {
    return new Promise((resolve, reject) => {
      if (!('indexedDB' in window)) { reject(new Error('IndexedDB 不可用')); return; }
      let req;
      try { req = indexedDB.open(DB_NAME, DB_VERSION); } catch (err) { reject(err); return; }
      req.onupgradeneeded = () => {
        const d = req.result;
        if (!d.objectStoreNames.contains(STORE_SCENES)) d.createObjectStore(STORE_SCENES, { keyPath: 'id' });
        if (!d.objectStoreNames.contains(STORE_META)) d.createObjectStore(STORE_META, { keyPath: 'key' });
      };
      req.onsuccess = () => {
        const d = req.result;
        d.onversionchange = () => { try { d.close(); } catch (err) { /* ignore */ } };
        resolve(d);
      };
      req.onerror = () => reject(req.error || new Error('无法打开本地图库'));
      req.onblocked = () => reject(new Error('本地图库被其他页面占用'));
    });
  }

  function txDone(tx) {
    return new Promise((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('本地存储事务失败'));
      tx.onabort = () => reject(tx.error || new Error('本地存储事务被中止'));
    });
  }

  async function dbGetAllScenes() {
    const tx = db.transaction(STORE_SCENES, 'readonly');
    const req = tx.objectStore(STORE_SCENES).getAll();
    return new Promise((resolve, reject) => {
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error || new Error('读取本地图库失败'));
    });
  }

  async function dbPutScene(rec) {
    const tx = db.transaction(STORE_SCENES, 'readwrite');
    tx.objectStore(STORE_SCENES).put(rec);
    await txDone(tx);
  }

  async function dbDeleteScene(id) {
    const tx = db.transaction(STORE_SCENES, 'readwrite');
    tx.objectStore(STORE_SCENES).delete(id);
    await txDone(tx);
  }

  async function dbGetMeta(key) {
    const tx = db.transaction(STORE_META, 'readonly');
    const req = tx.objectStore(STORE_META).get(key);
    return new Promise((resolve, reject) => {
      req.onsuccess = () => resolve(req.result ? req.result.value : undefined);
      req.onerror = () => reject(req.error || new Error('读取元数据失败'));
    });
  }

  async function dbSetMeta(key, value) {
    const tx = db.transaction(STORE_META, 'readwrite');
    tx.objectStore(STORE_META).put({ key, value });
    await txDone(tx);
  }

  function markMemoryMode() {
    if (state.storageMode === 'memory') return;
    state.storageMode = 'memory';
    updateStorageChip();
  }

  async function persistScene(scene) {
    if (!db || state.storageMode === 'memory') return false;
    try {
      await dbPutScene({
        id: scene.id,
        title: scene.title,
        blob: scene.blob,
        thumbBlob: scene.thumbBlob,
        width: scene.width,
        height: scene.height,
        size: scene.size,
        ratioOk: scene.ratioOk !== false,
        sampleKey: scene.sampleKey || null,
        createdAt: scene.createdAt || Date.now(),
        order: scene.order || 0
      });
      return true;
    } catch (err) {
      console.warn('[全景影像] 写入本地图库失败，切换为本次会话模式', err);
      markMemoryMode();
      return false;
    }
  }

  /* ---------------- 场景数据 ---------------- */
  function makeRuntime(rec) {
    const scene = Object.assign({}, rec);
    scene.sampleKey = scene.sampleKey || null;
    scene.ratioOk = scene.ratioOk !== false;
    scene._thumbUrl = scene.thumbBlob ? URL.createObjectURL(scene.thumbBlob) : '';
    scene._url = null;
    return scene;
  }

  function findScene(id) {
    return state.scenes.find((s) => s.id === id) || null;
  }

  function getSceneUrl(scene) {
    if (!scene._url) scene._url = URL.createObjectURL(scene.blob);
    return scene._url;
  }

  function getThumbUrl(scene) {
    if (!scene._thumbUrl && scene.thumbBlob) scene._thumbUrl = URL.createObjectURL(scene.thumbBlob);
    return scene._thumbUrl || '';
  }

  function releaseSceneUrls(scene) {
    if (scene._url) { try { URL.revokeObjectURL(scene._url); } catch (err) { /* ignore */ } scene._url = null; }
    if (scene._thumbUrl) { try { URL.revokeObjectURL(scene._thumbUrl); } catch (err) { /* ignore */ } scene._thumbUrl = null; }
  }

  function nextOrder() {
    return state.scenes.reduce((max, s) => Math.max(max, s.order || 0), 0) + 1;
  }

  function makeUniqueTitle(base) {
    const clean = (String(base || '').trim() || '未命名全景').slice(0, 40);
    const used = new Set(state.scenes.map((s) => s.title));
    if (!used.has(clean)) return clean;
    let i = 2;
    while (used.has(clean + ' (' + i + ')')) i++;
    return (clean + ' (' + i + ')').slice(0, 48);
  }

  async function buildSampleScenes(existingKeys) {
    const defs = Array.isArray(window.__PANO_SAMPLES__) ? window.__PANO_SAMPLES__ : [];
    const have = existingKeys || new Set();
    const now = Date.now();
    let order = state.scenes.reduce((max, s) => Math.max(max, s.order || 0), 0);
    const out = [];
    defs.forEach((def, idx) => {
      if (!def || !def.src || have.has(def.key)) return;
      const blob = dataURIToBlob(def.src);
      const thumbBlob = dataURIToBlob(def.thumb || def.src);
      out.push(makeRuntime({
        id: 'sample_' + def.key,
        title: def.title || '示例全景',
        blob,
        thumbBlob,
        width: def.width || 4096,
        height: def.height || 2048,
        size: blob.size,
        ratioOk: true,
        sampleKey: def.key,
        createdAt: now + idx,
        order: ++order
      }));
    });
    return out;
  }

  /* ---------------- 提示 / 进度 ---------------- */
  function toast(message, type, duration) {
    const kind = type || 'info';
    const iconName = kind === 'success' ? 'check' : kind === 'warn' ? 'warning' : kind === 'error' ? 'error' : 'info';
    const node = document.createElement('div');
    node.className = 'toast toast--' + kind;
    node.setAttribute('role', kind === 'error' || kind === 'warn' ? 'alert' : 'status');
    node.innerHTML = icon(iconName) + '<span></span>';
    node.querySelector('span').textContent = message;
    els.toastHost.appendChild(node);
    while (els.toastHost.children.length > 4) els.toastHost.removeChild(els.toastHost.firstElementChild);
    const ttl = typeof duration === 'number' ? duration : (kind === 'warn' || kind === 'error' ? 4600 : 3200);
    const timer = setTimeout(() => {
      node.classList.add('is-leaving');
      setTimeout(() => { if (node.parentNode) node.parentNode.removeChild(node); }, 260);
    }, ttl);
    toastSeq++;
    node.dataset.toastId = String(toastSeq);
    return timer;
  }

  function setImportProgress(current, total, name) {
    els.importPill.hidden = false;
    els.importPillText.textContent = '正在导入 ' + current + ' / ' + total + (name ? ' · ' + name : '');
  }

  function hideImportProgress() {
    els.importPill.hidden = true;
  }

  function updateStorageChip() {
    if (!els) return;
    const n = state.scenes.length;
    els.storageChip.classList.toggle('is-memory', state.storageMode === 'memory');
    if (state.storageMode === 'memory') {
      els.storageText.textContent = n ? '本次会话 · ' + n + ' 个场景' : '本次会话 · 未持久化';
      els.storageChip.title = '当前浏览器无法使用本地数据库，新增内容仅在本次会话有效';
    } else {
      els.storageText.textContent = n ? '本地存储 · ' + n + ' 个场景' : '本地存储 · 暂无场景';
      els.storageChip.title = '所有上传的全景图仅保存在当前浏览器本地';
    }
  }

  /* ---------------- 弹窗 ---------------- */
  function closeModal() {
    if (!state.activeModal) return;
    state.activeModal = null;
    els.modalHost.hidden = true;
    els.modalHost.replaceChildren();
    const prev = state.modalReturnFocus;
    state.modalReturnFocus = null;
    if (prev && document.contains(prev)) { try { prev.focus({ preventScroll: true }); } catch (err) { /* ignore */ } }
  }

  function showModal(options) {
    const opts = options || {};
    closeModal();
    state.modalReturnFocus = document.activeElement;
    const mask = document.createElement('div');
    mask.className = 'modal-mask';
    const input = opts.input || null;
    mask.innerHTML =
      '<div class="modal" role="dialog" aria-modal="true" aria-labelledby="modalTitle">' +
        '<div class="modal-icon' + (opts.danger ? ' modal-icon--danger' : '') + '">' + icon(opts.icon || 'info') + '</div>' +
        '<h3 id="modalTitle">' + escapeHtml(opts.title || '') + '</h3>' +
        (opts.bodyHtml || '') +
        (input ? '<input class="modal-input" id="modalInput" type="text" maxlength="' + (input.maxlength || 48) + '" value="' + escapeHtml(input.value || '') + '" placeholder="' + escapeHtml(input.placeholder || '') + '" autocomplete="off" spellcheck="false" aria-label="全景名称">' : '') +
        '<div class="modal-actions">' +
          '<button class="btn btn-ghost" type="button" data-modal-cancel>' + escapeHtml(opts.cancelLabel || '取消') + '</button>' +
          '<button class="btn ' + (opts.danger ? 'btn-danger' : 'btn-primary') + '" type="button" data-modal-confirm>' + escapeHtml(opts.confirmLabel || '确定') + '</button>' +
        '</div>' +
      '</div>';
    const inputEl = mask.querySelector('#modalInput');
    const confirmBtn = mask.querySelector('[data-modal-confirm]');
    const cancelBtn = mask.querySelector('[data-modal-cancel]');

    const submit = () => {
      const value = inputEl ? inputEl.value.trim() : undefined;
      if (inputEl && !value) {
        inputEl.classList.remove('is-invalid');
        void inputEl.offsetWidth;
        inputEl.classList.add('is-invalid');
        inputEl.focus();
        return;
      }
      const keepOpen = typeof opts.onConfirm === 'function' ? opts.onConfirm(value) : undefined;
      if (keepOpen === false) return;
      closeModal();
    };

    mask.addEventListener('mousedown', (e) => { if (e.target === mask) closeModal(); });
    cancelBtn.addEventListener('click', closeModal);
    confirmBtn.addEventListener('click', submit);
    if (inputEl) {
      inputEl.addEventListener('input', () => inputEl.classList.remove('is-invalid'));
      inputEl.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') { e.preventDefault(); submit(); }
      });
    }
    els.modalHost.replaceChildren(mask);
    els.modalHost.hidden = false;
    state.activeModal = { submit, cancel: closeModal, mask };
    setTimeout(() => {
      if (!state.activeModal) return;
      if (inputEl) { inputEl.focus(); inputEl.select(); } else { confirmBtn.focus(); }
    }, 30);
  }

  function openRenameModal(scene) {
    showModal({
      title: '重命名全景',
      icon: 'edit',
      bodyHtml: '<p>给这幅全景起一个容易辨认的名字，方便在场景列表里找到它。</p>',
      input: { value: scene.title, maxlength: 48, placeholder: '例如：客厅全景' },
      confirmLabel: '保存',
      onConfirm: (value) => { renameScene(scene, value); }
    });
  }

  function openDeleteModal(scene) {
    showModal({
      title: '移除这幅全景？',
      icon: 'trash',
      danger: true,
      bodyHtml: '<p>确定移除 <b>《' + escapeHtml(scene.title) + '》</b> 吗？它只会从本地图库中删除，你设备里的原始图片不受影响。</p>',
      confirmLabel: '移除',
      onConfirm: () => { deleteScene(scene); }
    });
  }

  async function renameScene(scene, rawTitle) {
    const title = String(rawTitle || '').trim().slice(0, 48);
    if (!title || title === scene.title) return;
    scene.title = title;
    const ok = await persistScene(scene);
    renderGallery();
    if (state.viewerOpen) { updateViewerMeta(); renderDrawer(); }
    if (ok) toast('名称已更新', 'success');
    else toast('名称已更新，但仅本次会话有效', 'warn');
  }

  async function deleteScene(scene) {
    const idx = state.scenes.findIndex((s) => s.id === scene.id);
    if (idx < 0) return;
    state.scenes.splice(idx, 1);
    releaseSceneUrls(scene);
    if (engine) engine.dropScene(scene.id);
    let ok = true;
    if (db) {
      try { await dbDeleteScene(scene.id); }
      catch (err) { console.warn('[全景影像] 删除本地记录失败', err); ok = false; markMemoryMode(); }
    }
    renderGallery();
    if (state.viewerOpen) {
      renderDrawer();
      if (state.currentId === scene.id) {
        if (state.scenes.length) openScene(state.scenes[Math.min(idx, state.scenes.length - 1)].id);
        else closeViewer();
      }
    }
    if (ok) toast('已移除《' + scene.title + '》', 'success');
    else toast('已移除《' + scene.title + '》，但本地记录清理失败', 'warn');
  }

  /* ---------------- 图库渲染 ---------------- */
  function renderGallery() {
    updateStorageChip();
    const n = state.scenes.length;
    if (n === 0) {
      els.emptyState.hidden = false;
      els.library.hidden = true;
      els.cardGrid.replaceChildren();
      return;
    }
    els.emptyState.hidden = true;
    els.library.hidden = false;
    renderCards();
    updateRestoreButton();
  }

  function renderCards() {
    const frag = document.createDocumentFragment();
    state.scenes.forEach((scene, index) => {
      const card = document.createElement('article');
      card.className = 'pano-card';
      card.tabIndex = 0;
      card.dataset.id = scene.id;
      card.setAttribute('role', 'button');
      card.setAttribute('aria-label', '进入全景：' + scene.title);
      card.style.animationDelay = Math.min(index * 55, 380) + 'ms';
      const ratio = scene.width / Math.max(1, scene.height);
      const ratioOk = scene.ratioOk !== false;
      const ratioText = ratioOk ? '2:1 标准全景' : ratio.toFixed(2) + ' : 1 非标准';
      const thumb = getThumbUrl(scene);
      card.innerHTML =
        '<div class="card-media">' +
          (thumb ? '<img src="' + escapeHtml(thumb) + '" alt="' + escapeHtml(scene.title) + ' 的全景预览" loading="lazy" draggable="false">' : '') +
          '<div class="card-badges">' +
            (scene.sampleKey ? '<span class="pill pill--sample">示例</span>' : '') +
            '<span class="pill' + (ratioOk ? '' : ' pill--warn') + '">' + ratioText + '</span>' +
          '</div>' +
          '<span class="card-open">' + icon('orbit') + '进入全景</span>' +
        '</div>' +
        '<div class="card-body">' +
          '<div class="card-info">' +
            '<h3 class="card-title">' + escapeHtml(scene.title) + '</h3>' +
            '<div class="card-meta"><span>' + scene.width + ' × ' + scene.height + '</span><i class="sep"></i><span>' + fmtBytes(scene.size) + '</span></div>' +
          '</div>' +
          '<div class="card-actions">' +
            '<button class="icon-btn" type="button" data-action="rename" title="重命名" aria-label="重命名 ' + escapeHtml(scene.title) + '">' + icon('edit') + '</button>' +
            '<button class="icon-btn icon-btn--danger" type="button" data-action="delete" title="移除" aria-label="移除 ' + escapeHtml(scene.title) + '">' + icon('trash') + '</button>' +
          '</div>' +
        '</div>';

      const img = card.querySelector('img');
      if (img) img.addEventListener('error', () => { img.style.opacity = '0'; });

      card.addEventListener('click', (e) => {
        const actionBtn = e.target.closest('[data-action]');
        if (actionBtn) {
          e.stopPropagation();
          if (actionBtn.dataset.action === 'rename') openRenameModal(scene);
          else if (actionBtn.dataset.action === 'delete') openDeleteModal(scene);
          return;
        }
        openViewer(scene.id);
      });
      card.addEventListener('keydown', (e) => {
        if (e.target !== card) return;
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openViewer(scene.id); }
      });
      frag.appendChild(card);
    });

    const add = document.createElement('button');
    add.type = 'button';
    add.className = 'add-card';
    add.style.animationDelay = Math.min(state.scenes.length * 55, 380) + 'ms';
    add.innerHTML = '<span class="add-card-plus">' + icon('plus') + '</span><span>添加全景图</span><small>JPG / PNG / WebP · 推荐 2:1</small>';
    add.addEventListener('click', () => pickFiles(false));
    frag.appendChild(add);

    els.cardGrid.replaceChildren(frag);
  }

  function updateRestoreButton() {
    const defs = Array.isArray(window.__PANO_SAMPLES__) ? window.__PANO_SAMPLES__ : [];
    const have = new Set(state.scenes.map((s) => s.sampleKey).filter(Boolean));
    const missing = defs.filter((d) => !have.has(d.key)).length;
    if (!missing) { els.btnRestoreSamples.hidden = true; return; }
    els.btnRestoreSamples.hidden = false;
    els.btnRestoreSamples.innerHTML = icon('refresh') + '<span>恢复示例 · ' + missing + '</span>';
  }

  async function restoreSamples(options) {
    const opts = options || {};
    const have = new Set(state.scenes.map((s) => s.sampleKey).filter(Boolean));
    const fresh = await buildSampleScenes(have);
    if (!fresh.length) return [];
    for (const s of fresh) {
      state.scenes.push(s);
      await persistScene(s);
    }
    renderGallery();
    if (state.viewerOpen) renderDrawer();
    if (!opts.silent) toast('已恢复 ' + fresh.length + ' 个示例场景', 'success');
    return fresh;
  }

  async function handleHeroDemo() {
    const fresh = await restoreSamples({ silent: true });
    if (fresh.length) { renderGallery(); openViewer(fresh[0].id); }
    else if (state.scenes.length) openViewer(state.scenes[0].id);
  }

  /* ---------------- 上传导入 ---------------- */
  function pickFiles(fromViewer) {
    if (state.importing) { toast('正在导入中，请稍候…', 'info'); return; }
    state.uploadContext.fromViewer = !!fromViewer;
    els.fileInput.value = '';
    els.fileInput.click();
  }

  function makeThumbBlob(img, w, h, tw, th) {
    return new Promise((resolve, reject) => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = tw;
        canvas.height = th;
        const ctx = canvas.getContext('2d');
        if (!ctx) { reject(new Error('Canvas 不可用')); return; }
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        let sx = 0, sy = 0, sw = w, sh = h;
        const ratio = w / h;
        if (ratio > 2) { sw = h * 2; sx = (w - sw) / 2; }
        else if (ratio < 2) { sh = w / 2; sy = (h - sh) / 2; }
        ctx.drawImage(img, sx, sy, sw, sh, 0, 0, tw, th);
        canvas.toBlob((blob) => {
          if (blob) resolve(blob);
          else reject(new Error('生成预览失败'));
        }, 'image/jpeg', 0.82);
      } catch (err) { reject(err); }
    });
  }

  async function importOneFile(file) {
    const name = file && file.name ? file.name : '未命名文件';
    const looksImage = (file.type && file.type.indexOf('image/') === 0) || ALLOWED_EXT.test(name);
    if (!looksImage) return { error: '《' + name + '》不是支持的图片格式' };
    if (file.size > MAX_FILE_BYTES) return { error: '《' + name + '》超过 60 MB，请压缩后再上传' };
    if (file.size === 0) return { error: '《' + name + '》是空文件，无法读取' };

    let img;
    try { img = await loadImageFromBlob(file); }
    catch (err) { return { error: '无法读取《' + name + '》，请确认它是有效的图片文件' }; }

    const width = img.naturalWidth || img.width || 0;
    const height = img.naturalHeight || img.height || 0;
    if (!width || !height) return { error: '无法读取《' + name + '》的图片尺寸' };

    const ratio = width / height;
    const ratioOk = Math.abs(ratio - 2) / 2 <= RATIO_TOLERANCE;

    let thumbBlob;
    try { thumbBlob = await makeThumbBlob(img, width, height, 640, 320); }
    catch (err) { console.warn('[全景影像] 生成缩略图失败', err); return { error: '无法为《' + name + '》生成预览，请换一张图片试试' }; }

    const scene = makeRuntime({
      id: uid('p'),
      title: makeUniqueTitle(cleanTitle(name)),
      blob: file,
      thumbBlob,
      width,
      height,
      size: file.size,
      ratioOk,
      sampleKey: null,
      createdAt: Date.now(),
      order: nextOrder()
    });
    return { scene, ratioOk };
  }

  async function handleFiles(fileList, options) {
    const opts = options || {};
    const files = Array.from(fileList || []);
    if (!files.length || state.importing) return;
    state.importing = true;
    const added = [];
    const errors = [];
    const warnings = [];
    const fromViewer = !!opts.fromViewer && state.viewerOpen;
    const wasEmpty = state.scenes.length === 0;
    let processed = 0;

    setImportProgress(1, files.length, files[0].name || '');
    for (const file of files) {
      processed++;
      setImportProgress(processed, files.length, file.name || '');
      const res = await importOneFile(file);
      if (res && res.scene) {
        state.scenes.push(res.scene);
        added.push(res.scene);
        const ok = await persistScene(res.scene);
        if (!res.ratioOk) warnings.push('《' + res.scene.title + '》不是标准 2:1 全景图，画面可能会有拉伸');
        if (!ok) warnings.push('本地存储不可用，新增场景仅本次会话有效');
      } else if (res && res.error) {
        errors.push(res.error);
      }
    }

    state.importing = false;
    hideImportProgress();
    renderGallery();
    if (state.viewerOpen) renderDrawer();

    if (added.length) {
      toast('已添加 ' + added.length + ' 个全景场景', 'success');
      const uniqueWarnings = Array.from(new Set(warnings));
      uniqueWarnings.slice(0, 2).forEach((w) => toast(w, 'warn', 5000));
      if (errors.length) toast(errors[0] + (errors.length > 1 ? ' 等 ' + errors.length + ' 个文件未导入' : ''), 'error', 5000);
      if (fromViewer) {
        if (state.viewerOpen) {
          if (state.drawerOpen) closeDrawer();
          openScene(added[0].id);
        }
      } else if (wasEmpty && added.length === 1 && !state.viewerOpen) {
        openViewer(added[0].id);
      }
    } else if (errors.length) {
      toast(errors[0] + (errors.length > 1 ? ' 等 ' + errors.length + ' 个文件未导入' : ''), 'error', 5200);
    }
  }

  function isFileDrag(e) {
    const dt = e.dataTransfer;
    if (!dt || !dt.types) return false;
    for (let i = 0; i < dt.types.length; i++) {
      if (dt.types[i] === 'Files') return true;
    }
    return false;
  }

  function showDropOverlay() {
    if (!els.dropOverlay.hidden) return;
    els.dropOverlay.hidden = false;
  }

  function hideDropOverlay() {
    dragDepth = 0;
    if (!els.dropOverlay.hidden) els.dropOverlay.hidden = true;
  }

  /* ---------------- Three.js 全景引擎 ---------------- */
  class PanoramaEngine {
    constructor(container) {
      if (typeof THREE === 'undefined') throw new Error('Three.js 未加载');
      this.container = container;
      this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' });
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      this.renderer.setClearColor(0x01060d, 1);
      if ('outputEncoding' in this.renderer) this.renderer.outputEncoding = THREE.sRGBEncoding;
      this.canvas = this.renderer.domElement;
      this.canvas.setAttribute('role', 'img');
      this.canvas.setAttribute('aria-label', '360 度全景画面，可拖动环视');
      container.appendChild(this.canvas);

      this.scene = new THREE.Scene();
      this.camera = new THREE.PerspectiveCamera(75, 1, 0.1, 1200);
      this.camera.position.set(0, 0, 0);
      this.camera.rotation.order = 'YXZ';

      this.geometry = new THREE.SphereGeometry(500, 72, 48);
      this.geometry.scale(-1, 1, 1);
      this.material = new THREE.MeshBasicMaterial({ color: 0xffffff });
      this.sphere = new THREE.Mesh(this.geometry, this.material);
      this.sphere.visible = false;
      this.scene.add(this.sphere);

      this.maxTextureSize = this.renderer.capabilities.maxTextureSize || 4096;
      this.maxAniso = Math.min(8, this.renderer.capabilities.getMaxAnisotropy ? this.renderer.capabilities.getMaxAnisotropy() : 1);

      this.yaw = 0;
      this.pitch = 0;
      this.fov = 75;
      this.targetFov = 75;
      this.velYaw = 0;
      this.velPitch = 0;
      this.dragging = false;
      this.pointers = new Map();
      this.pinch = null;
      this.resetAnim = null;
      this.autoRotate = true;
      this.autoRotateSpeed = 2.1;
      this.active = false;
      this.currentId = null;
      this.cache = new Map();
      this.orphanTexture = null;
      this.onViewChange = null;
      this.onInteract = null;
      this.onDoubleClick = null;
      this._resumeAt = 0;
      this._lastMove = { x: 0, y: 0, t: 0 };
      this._recentVel = 0;
      this._recentVelPitch = 0;
      this._last = performance.now();
      this._lastHud = 0;

      this._loop = this._loop.bind(this);
      this._onPointerDown = this._onPointerDown.bind(this);
      this._onPointerMove = this._onPointerMove.bind(this);
      this._onPointerUp = this._onPointerUp.bind(this);
      this._onWheel = this._onWheel.bind(this);
      this._onDblClick = this._onDblClick.bind(this);
      this._bindControls();

      this._resizeObserver = new ResizeObserver(() => this.resize());
      this._resizeObserver.observe(container);
      this.resize();
      this._raf = requestAnimationFrame(this._loop);
    }

    _bindControls() {
      const c = this.canvas;
      c.addEventListener('pointerdown', this._onPointerDown);
      c.addEventListener('pointermove', this._onPointerMove);
      c.addEventListener('pointerup', this._onPointerUp);
      c.addEventListener('pointercancel', this._onPointerUp);
      c.addEventListener('lostpointercapture', this._onPointerUp);
      c.addEventListener('wheel', this._onWheel, { passive: false });
      c.addEventListener('dblclick', this._onDblClick);
      c.addEventListener('contextmenu', (e) => e.preventDefault());
    }

    _onDblClick(e) {
      e.preventDefault();
      if (this.onDoubleClick) this.onDoubleClick();
    }

    getDefaultFov() {
      const w = this.container.clientWidth || 1;
      const h = this.container.clientHeight || 1;
      return w / h < 0.8 ? 85 : 75;
    }

    resize() {
      const w = this.container.clientWidth;
      const h = this.container.clientHeight;
      if (!w || !h) return;
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      this.renderer.setSize(w, h, false);
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
    }

    setActive(active) {
      const next = !!active;
      if (next === this.active) return;
      this.active = next;
      if (next) {
        this._last = performance.now();
        this.resize();
      } else {
        for (const id of Array.from(this.pointers.keys())) {
          try { if (this.canvas.hasPointerCapture(id)) this.canvas.releasePointerCapture(id); } catch (err) { /* ignore */ }
        }
        this.pointers.clear();
        this.dragging = false;
        this.pinch = null;
        this.velYaw = 0;
        this.velPitch = 0;
        this.resetAnim = null;
        this.canvas.classList.remove('is-dragging');
      }
    }

    setAutoRotate(enabled) {
      this.autoRotate = !!enabled;
    }

    hasCached(id) { return this.cache.has(id); }
    hasTexture() { return !!this.material.map; }

    getView() {
      return { yaw: this.yaw, pitch: this.pitch, fov: this.fov, targetFov: this.targetFov };
    }

    resetView(options) {
      const opts = options || {};
      const targetFov = this.getDefaultFov();
      this.velYaw = 0;
      this.velPitch = 0;
      this.pointers.clear();
      this.dragging = false;
      this.pinch = null;
      this.canvas.classList.remove('is-dragging');
      this._resumeAt = performance.now() + 600;
      if (!opts.animate) {
        this.yaw = 0;
        this.pitch = 0;
        this.fov = targetFov;
        this.targetFov = targetFov;
        this.resetAnim = null;
        this._applyCamera();
        return;
      }
      const deltaYaw = ((0 - this.yaw + 540) % 360) - 180;
      this.resetAnim = {
        t: 0,
        dur: 0.7,
        fromYaw: this.yaw,
        fromPitch: this.pitch,
        fromFov: this.fov,
        dYaw: deltaYaw,
        toPitch: 0,
        toFov: targetFov
      };
    }

    nudge(dYaw, dPitch) {
      this.resetAnim = null;
      this.velYaw = 0;
      this.velPitch = 0;
      this.yaw += dYaw;
      this.pitch = clamp(this.pitch + dPitch, -PITCH_LIMIT, PITCH_LIMIT);
      this._resumeAt = performance.now() + 1300;
    }

    zoomBy(deltaFov) {
      this.resetAnim = null;
      this.targetFov = clamp(this.targetFov + deltaFov, MIN_FOV, MAX_FOV);
    }

    _applyCamera() {
      this.camera.rotation.y = THREE.MathUtils.degToRad(this.yaw);
      this.camera.rotation.x = THREE.MathUtils.degToRad(this.pitch);
      this.camera.fov = this.fov;
      this.camera.updateProjectionMatrix();
    }

    _onPointerDown(e) {
      if (!this.active) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      e.preventDefault();
      this.resetAnim = null;
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      try { this.canvas.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      if (this.pointers.size === 1) {
        this.dragging = true;
        this.pinch = null;
        this.velYaw = 0;
        this.velPitch = 0;
        this._recentVel = 0;
        this._recentVelPitch = 0;
        this._lastMove = { x: e.clientX, y: e.clientY, t: performance.now() };
        this.canvas.classList.add('is-dragging');
      } else if (this.pointers.size === 2) {
        const pts = Array.from(this.pointers.values());
        this.dragging = false;
        this.velYaw = 0;
        this.velPitch = 0;
        this.pinch = {
          dist: Math.max(10, Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y)),
          fov: this.targetFov
        };
      }
      if (this.onInteract) this.onInteract();
    }

    _onPointerMove(e) {
      const p = this.pointers.get(e.pointerId);
      if (!p) return;
      p.x = e.clientX;
      p.y = e.clientY;

      if (this.pointers.size === 2 && this.pinch) {
        const pts = Array.from(this.pointers.values());
        const dist = Math.max(10, Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y));
        this.targetFov = clamp(this.pinch.fov * (this.pinch.dist / dist), MIN_FOV, MAX_FOV);
        return;
      }
      if (!this.dragging || this.pointers.size !== 1) return;

      const now = performance.now();
      const dt = Math.max(8, Math.min(64, now - this._lastMove.t)) / 1000;
      const dx = e.clientX - this._lastMove.x;
      const dy = e.clientY - this._lastMove.y;
      const k = this.fov / Math.max(320, this.container.clientHeight);
      const dYaw = -dx * k;
      const dPitch = dy * k;
      this.yaw += dYaw;
      this.pitch = clamp(this.pitch + dPitch, -PITCH_LIMIT, PITCH_LIMIT);
      this._recentVel = this._recentVel * 0.62 + (dYaw / dt) * 0.38;
      this._recentVelPitch = this._recentVelPitch * 0.62 + (dPitch / dt) * 0.38;
      this._lastMove = { x: e.clientX, y: e.clientY, t: now };
    }

    _onPointerUp(e) {
      if (!this.pointers.has(e.pointerId)) return;
      this.pointers.delete(e.pointerId);
      try { if (this.canvas.hasPointerCapture(e.pointerId)) this.canvas.releasePointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      if (this.pointers.size === 1) {
        const rest = Array.from(this.pointers.values())[0];
        this._lastMove = { x: rest.x, y: rest.y, t: performance.now() };
        this._recentVel = 0;
        this._recentVelPitch = 0;
        this.dragging = true;
        this.pinch = null;
      } else if (this.pointers.size === 0) {
        this.dragging = false;
        this.pinch = null;
        this.canvas.classList.remove('is-dragging');
        const idle = performance.now() - this._lastMove.t;
        if (idle < 90) {
          this.velYaw = clamp(this._recentVel, -190, 190);
          this.velPitch = clamp(this._recentVelPitch, -120, 120);
        } else {
          this.velYaw = 0;
          this.velPitch = 0;
        }
        this._resumeAt = performance.now() + 700;
      }
    }

    _onWheel(e) {
      if (!this.active) return;
      e.preventDefault();
      const unit = e.deltaMode === 1 ? 32 : (e.deltaMode === 2 ? 400 : 1);
      const delta = clamp(e.deltaY * unit, -240, 240);
      this.resetAnim = null;
      this.targetFov = clamp(this.targetFov + delta * 0.036, MIN_FOV, MAX_FOV);
      if (this.onInteract) this.onInteract();
    }

    async loadTexture(scene) {
      const cached = this.cache.get(scene.id);
      if (cached) {
        this.cache.delete(scene.id);
        this.cache.set(scene.id, cached);
        return cached.texture;
      }
      const img = await loadImageFromBlob(scene.blob);
      let source = img;
      const iw = img.naturalWidth || img.width;
      const ih = img.naturalHeight || img.height;
      if (iw > this.maxTextureSize || ih > this.maxTextureSize) {
        const scale = Math.min(this.maxTextureSize / iw, this.maxTextureSize / ih);
        const cw = Math.max(1, Math.floor(iw * scale));
        const ch = Math.max(1, Math.floor(ih * scale));
        const canvas = document.createElement('canvas');
        canvas.width = cw;
        canvas.height = ch;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.imageSmoothingEnabled = true;
          ctx.imageSmoothingQuality = 'high';
          ctx.drawImage(img, 0, 0, cw, ch);
          source = canvas;
        }
      }
      const texture = new THREE.Texture(source);
      texture.wrapS = THREE.RepeatWrapping;
      texture.wrapT = THREE.ClampToEdgeWrapping;
      texture.minFilter = THREE.LinearFilter;
      texture.magFilter = THREE.LinearFilter;
      texture.generateMipmaps = false;
      if ('encoding' in texture && THREE.sRGBEncoding) texture.encoding = THREE.sRGBEncoding;
      texture.anisotropy = this.maxAniso;
      texture.needsUpdate = true;
      this.cache.set(scene.id, { texture });
      this._trimCache();
      return texture;
    }

    _trimCache() {
      let guard = 0;
      while (this.cache.size > TEXTURE_CACHE_LIMIT && guard++ < 12) {
        const oldestKey = this.cache.keys().next().value;
        if (oldestKey === this.currentId) {
          const cur = this.cache.get(oldestKey);
          this.cache.delete(oldestKey);
          this.cache.set(oldestKey, cur);
          continue;
        }
        const entry = this.cache.get(oldestKey);
        this.cache.delete(oldestKey);
        if (entry && entry.texture) { try { entry.texture.dispose(); } catch (err) { /* ignore */ } }
      }
    }

    applyTexture(texture, id) {
      if (this.orphanTexture && this.orphanTexture !== texture) {
        try { this.orphanTexture.dispose(); } catch (err) { /* ignore */ }
      }
      this.orphanTexture = null;
      this.material.map = texture;
      this.material.needsUpdate = true;
      this.sphere.visible = true;
      this.currentId = id;
    }

    dropScene(id) {
      const entry = this.cache.get(id);
      if (!entry) return;
      this.cache.delete(id);
      if (id === this.currentId) this.orphanTexture = entry.texture;
      else { try { entry.texture.dispose(); } catch (err) { /* ignore */ } }
    }

    _loop(now) {
      this._raf = requestAnimationFrame(this._loop);
      if (!this.active) { this._last = now; return; }
      const dt = Math.min(0.05, Math.max(0.001, (now - this._last) / 1000));
      this._last = now;

      if (this.resetAnim) {
        const a = this.resetAnim;
        a.t += dt;
        const p = Math.min(1, a.t / a.dur);
        const e = p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2;
        this.yaw = a.fromYaw + a.dYaw * e;
        this.pitch = a.fromPitch + (a.toPitch - a.fromPitch) * e;
        this.fov = a.fromFov + (a.toFov - a.fromFov) * e;
        this.targetFov = a.toFov;
        if (p >= 1) {
          this.resetAnim = null;
          this.yaw = 0;
          this.pitch = 0;
          this.fov = a.toFov;
          this.targetFov = a.toFov;
        }
      } else {
        const inertia = Math.abs(this.velYaw) > 0.05 || Math.abs(this.velPitch) > 0.05;
        if (!this.dragging && inertia) {
          this.yaw += this.velYaw * dt;
          this.pitch = clamp(this.pitch + this.velPitch * dt, -PITCH_LIMIT, PITCH_LIMIT);
          const decay = Math.exp(-dt * 4.2);
          this.velYaw *= decay;
          this.velPitch *= decay;
          if (Math.abs(this.velYaw) < 0.05) this.velYaw = 0;
          if (Math.abs(this.velPitch) < 0.05) this.velPitch = 0;
        } else if (this.autoRotate && !this.dragging && now >= this._resumeAt) {
          this.yaw -= this.autoRotateSpeed * dt;
        }
        if (Math.abs(this.targetFov - this.fov) > 0.012) {
          this.fov += (this.targetFov - this.fov) * (1 - Math.exp(-dt * 13));
          if (Math.abs(this.targetFov - this.fov) < 0.008) this.fov = this.targetFov;
        } else {
          this.fov = this.targetFov;
        }
      }

      this._applyCamera();
      if (this.sphere.visible) this.renderer.render(this.scene, this.camera);

      if (now - this._lastHud > 90) {
        this._lastHud = now;
        if (this.onViewChange) this.onViewChange(this.getView());
      }
    }
  }

  function ensureEngine() {
    if (engine) return engine;
    if (engineInitFailed) return null;
    try {
      engine = new PanoramaEngine(els.panoStage);
      engine.autoRotate = state.autoRotate;
      engine.onInteract = hideHint;
      engine.onDoubleClick = toggleFullscreen;
      engine.onViewChange = updateHud;
      return engine;
    } catch (err) {
      console.error('[全景影像] 初始化 WebGL 失败', err);
      engineInitFailed = true;
      engine = null;
      return null;
    }
  }

  /* ---------------- 查看器逻辑 ---------------- */
  function updateViewerMeta() {
    const scene = findScene(state.currentId);
    const idx = state.scenes.findIndex((s) => s.id === state.currentId);
    els.viewerTitle.textContent = scene ? scene.title : '';
    els.viewerTitle.title = scene ? scene.title : '';
    els.viewerIndex.textContent = idx >= 0 ? (idx + 1) + ' / ' + state.scenes.length : '';
  }

  function updateHud(view) {
    if (!els) return;
    const yaw = Math.round(normalizeYaw(view.yaw)) % 360;
    const pitch = Math.round(view.pitch);
    const fov = Math.round(view.fov);
    const key = yaw + '|' + pitch + '|' + fov;
    if (key === lastHudKey) return;
    lastHudKey = key;
    els.hudYaw.textContent = pad(yaw, 3) + '°';
    els.hudPitch.textContent = (pitch >= 0 ? '+' : '') + pitch + '°';
    els.hudFov.textContent = fov + '°';
  }

  function showViewerLoading(title) {
    els.viewerLoadingName.textContent = title ? '《' + title + '》' : '请稍候…';
    els.viewerLoading.classList.add('is-on');
    els.viewerLoading.setAttribute('aria-hidden', 'false');
  }

  function hideViewerLoading() {
    els.viewerLoading.classList.remove('is-on');
    els.viewerLoading.setAttribute('aria-hidden', 'true');
  }

  function showHint() {
    clearTimeout(hintTimer);
    els.viewerHint.classList.remove('is-hidden');
    els.viewerMobileHint.classList.remove('is-hidden');
  }

  function hideHint() {
    clearTimeout(hintTimer);
    els.viewerHint.classList.add('is-hidden');
    els.viewerMobileHint.classList.add('is-hidden');
  }

  function hideHintSoon(ms) {
    clearTimeout(hintTimer);
    hintTimer = setTimeout(hideHint, typeof ms === 'number' ? ms : 6000);
  }

  async function openViewer(id) {
    const scene = findScene(id);
    if (!scene) return;
    const eng = ensureEngine();
    if (!eng) {
      toast('当前浏览器无法启用 WebGL，暂时不能显示全景。请更新浏览器或开启硬件加速后重试。', 'error', 6000);
      return;
    }
    const firstOpen = !state.viewerOpen;
    if (firstOpen) {
      state.viewerOpen = true;
      els.viewer.hidden = false;
      document.body.classList.add('viewer-open');
      updateFullscreenUI();
      eng.setActive(true);
      eng.resize();
      showHint();
      setTimeout(() => { if (state.viewerOpen && engine) engine.resize(); }, 80);
    }
    try { els.viewer.focus({ preventScroll: true }); } catch (err) { /* ignore */ }
    await openScene(id, { initial: firstOpen });
  }

  async function openScene(id, options) {
    const opts = options || {};
    const scene = findScene(id);
    if (!scene || !engine) return;
    const seq = ++loadSeq;
    const cached = engine.hasCached(id);

    els.viewerFade.classList.add('is-on');
    if (cached) hideViewerLoading();
    else showViewerLoading(scene.title);

    await wait(cached ? 150 : 190);
    if (seq !== loadSeq) return;

    let texture;
    try {
      texture = await engine.loadTexture(scene);
    } catch (err) {
      console.error('[全景影像] 加载全景图失败', err);
      if (seq !== loadSeq) return;
      hideViewerLoading();
      els.viewerFade.classList.remove('is-on');
      toast('无法打开《' + scene.title + '》，请重新上传该图片', 'error', 5000);
      if (opts.initial && !engine.hasTexture()) closeViewer();
      return;
    }
    if (seq !== loadSeq) return;

    engine.applyTexture(texture, id);
    engine.resetView({ animate: false });
    state.currentId = id;
    lastHudKey = '';
    updateViewerMeta();
    markActiveDrawer();

    await nextPaint();
    if (seq !== loadSeq) return;
    els.viewerFade.classList.remove('is-on');
    hideViewerLoading();
    if (opts.initial) hideHintSoon(6500);
  }

  function closeViewer() {
    if (!state.viewerOpen) return;
    loadSeq++;
    if (state.drawerOpen) closeDrawer();
    state.viewerOpen = false;
    state.currentId = null;
    if (engine) engine.setActive(false);
    const fsEl = document.fullscreenElement || document.webkitFullscreenElement;
    if (fsEl) {
      const exit = document.exitFullscreen || document.webkitExitFullscreen;
      if (exit) { try { Promise.resolve(exit.call(document)).catch(() => {}); } catch (err) { /* ignore */ } }
    }
    els.viewer.hidden = true;
    document.body.classList.remove('viewer-open');
    hideViewerLoading();
    els.viewerFade.classList.remove('is-on');
    hideHint();
    renderGallery();
  }

  function updateFullscreenUI() {
    const fsEl = document.fullscreenElement || document.webkitFullscreenElement;
    const isFs = !!fsEl && (fsEl === els.viewer || els.viewer.contains(fsEl));
    state.isFullscreen = isFs;
    els.viewer.classList.toggle('is-fullscreen', isFs);
    els.btnFullscreen.classList.toggle('active', isFs);
    els.btnFullscreen.title = isFs ? '退出全屏（Esc）' : '全屏（F）';
    els.btnFullscreen.setAttribute('aria-label', isFs ? '退出全屏' : '全屏');
    const normal = els.btnFullscreen.querySelector('.when-normal');
    const full = els.btnFullscreen.querySelector('.when-full');
    if (normal) normal.hidden = isFs;
    if (full) full.hidden = !isFs;
  }

  async function toggleFullscreen() {
    const fsEl = document.fullscreenElement || document.webkitFullscreenElement;
    if (fsEl) {
      const exit = document.exitFullscreen || document.webkitExitFullscreen;
      if (!exit) return;
      try { await exit.call(document); }
      catch (err) { toast('退出全屏失败，请按 Esc 再试一次', 'warn'); }
      return;
    }
    const req = els.viewer.requestFullscreen || els.viewer.webkitRequestFullscreen;
    if (!req) { toast('当前浏览器不支持网页全屏，横屏也可以获得更宽的视野', 'info'); return; }
    try { await req.call(els.viewer); }
    catch (err) { toast('进入全屏失败，请再试一次', 'warn'); }
  }

  function syncAutoRotateUI() {
    const on = !!state.autoRotate;
    els.btnAutoRotate.classList.toggle('active', on);
    els.btnAutoRotate.title = on ? '自动旋转：开' : '自动旋转：关';
    els.btnAutoRotate.setAttribute('aria-pressed', String(on));
    els.btnAutoRotate.setAttribute('aria-label', on ? '关闭自动旋转' : '开启自动旋转');
    const ico = els.btnAutoRotate.querySelector('.ico-rotate');
    if (ico) ico.classList.toggle('is-spinning', on);
  }

  function toggleAutoRotate(force) {
    state.autoRotate = typeof force === 'boolean' ? force : !state.autoRotate;
    if (engine) engine.setAutoRotate(state.autoRotate);
    syncAutoRotateUI();
    if (state.viewerOpen) toast(state.autoRotate ? '自动旋转已开启' : '自动旋转已暂停', 'info', 1700);
  }

  function resetViewWithFeedback() {
    if (!engine) return;
    engine.resetView({ animate: true });
    hideHint();
    els.btnReset.classList.remove('is-spin-once');
    void els.btnReset.offsetWidth;
    els.btnReset.classList.add('is-spin-once');
    setTimeout(() => els.btnReset.classList.remove('is-spin-once'), 660);
  }

  /* ---------------- 场景抽屉 ---------------- */
  function renderDrawer() {
    els.drawerCount.textContent = state.scenes.length + ' 个场景';
    const cards = state.scenes.map((scene) => {
      const active = scene.id === state.currentId;
      const thumb = getThumbUrl(scene);
      return (
        '<button class="drawer-card' + (active ? ' active' : '') + '" type="button" data-id="' + escapeHtml(scene.id) + '" aria-label="切换到 ' + escapeHtml(scene.title) + '" aria-current="' + (active ? 'true' : 'false') + '">' +
          '<span class="drawer-thumb">' +
            (thumb ? '<img src="' + escapeHtml(thumb) + '" alt="" draggable="false">' : '') +
            '<span class="drawer-check">' + icon('check') + '</span>' +
          '</span>' +
          '<span class="drawer-name">' + escapeHtml(scene.title) + '</span>' +
        '</button>'
      );
    }).join('');
    els.drawerGrid.innerHTML = cards +
      '<button class="drawer-add" type="button" data-drawer-add aria-label="添加全景图">' + icon('plus') + '<span>添加全景</span></button>';
  }

  function markActiveDrawer() {
    $$('.drawer-card', els.drawerGrid).forEach((card) => {
      const active = card.dataset.id === state.currentId;
      card.classList.toggle('active', active);
      card.setAttribute('aria-current', active ? 'true' : 'false');
    });
  }

  function setNavIcon(open) {
    const use = els.btnSceneList.querySelector('use');
    if (use) use.setAttribute('href', open ? '#i-x' : '#i-menu');
    els.btnSceneList.classList.toggle('is-open', open);
    els.btnSceneList.title = open ? '收起场景列表' : '场景列表';
    els.btnSceneList.setAttribute('aria-label', open ? '收起场景列表' : '打开场景列表');
    els.btnSceneList.setAttribute('aria-expanded', open ? 'true' : 'false');
  }

  function openDrawer() {
    if (state.drawerOpen) return;
    state.drawerOpen = true;
    renderDrawer();
    els.sceneDrawerMask.hidden = false;
    requestAnimationFrame(() => els.sceneDrawerMask.classList.add('is-open'));
    setNavIcon(true);
    hideHint();
  }

  function closeDrawer() {
    if (!state.drawerOpen) return;
    state.drawerOpen = false;
    els.sceneDrawerMask.classList.remove('is-open');
    setNavIcon(false);
    setTimeout(() => { if (!state.drawerOpen) els.sceneDrawerMask.hidden = true; }, 330);
  }

  function toggleDrawer() {
    if (state.drawerOpen) closeDrawer();
    else openDrawer();
  }

  /* ---------------- 事件绑定 ---------------- */
  function onKeyDown(e) {
    if (e.key === 'Escape') {
      if (state.activeModal) { e.preventDefault(); closeModal(); return; }
      if (state.drawerOpen) { e.preventDefault(); closeDrawer(); return; }
      if (state.viewerOpen && !state.isFullscreen) { e.preventDefault(); closeViewer(); return; }
      return;
    }
    if (state.activeModal) {
      if (e.key === 'Tab') {
        const focusables = $$('button:not([disabled]), input:not([disabled])', els.modalHost);
        if (!focusables.length) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        const activeEl = document.activeElement;
        if (e.shiftKey && (activeEl === first || !els.modalHost.contains(activeEl))) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && activeEl === last) { e.preventDefault(); first.focus(); }
      }
      return;
    }
    if (!state.viewerOpen || !engine) return;
    const target = e.target;
    const tag = (target && target.tagName ? target.tagName : '').toLowerCase();
    if (tag === 'input' || tag === 'textarea' || (target && target.isContentEditable)) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;

    if (e.key === 'm' || e.key === 'M') { e.preventDefault(); toggleDrawer(); return; }
    if (state.drawerOpen) return;

    switch (e.key) {
      case 'ArrowLeft': e.preventDefault(); engine.nudge(-4, 0); hideHint(); break;
      case 'ArrowRight': e.preventDefault(); engine.nudge(4, 0); hideHint(); break;
      case 'ArrowUp': e.preventDefault(); engine.nudge(0, 3); hideHint(); break;
      case 'ArrowDown': e.preventDefault(); engine.nudge(0, -3); hideHint(); break;
      case '+': case '=': e.preventDefault(); engine.zoomBy(-5); hideHint(); break;
      case '-': case '_': e.preventDefault(); engine.zoomBy(5); hideHint(); break;
      case 'r': case 'R': e.preventDefault(); resetViewWithFeedback(); break;
      case ' ': if (tag === 'button') return; e.preventDefault(); toggleAutoRotate(); break;
      case 'f': case 'F': e.preventDefault(); toggleFullscreen(); break;
      default: break;
    }
  }

  function bindEvents() {
    els.btnUploadTop.addEventListener('click', () => pickFiles(false));
    els.btnHeroUpload.addEventListener('click', () => pickFiles(false));
    els.btnHeroDemo.addEventListener('click', handleHeroDemo);
    els.dropStrip.addEventListener('click', () => pickFiles(false));
    els.btnRestoreSamples.addEventListener('click', () => restoreSamples());
    els.btnViewerUpload.addEventListener('click', () => pickFiles(true));
    els.fileInput.addEventListener('change', () => {
      const files = Array.from(els.fileInput.files || []);
      els.fileInput.value = '';
      if (files.length) handleFiles(files, { fromViewer: state.uploadContext.fromViewer });
    });

    els.btnBack.addEventListener('click', closeViewer);
    els.btnFullscreen.addEventListener('click', toggleFullscreen);
    els.btnAutoRotate.addEventListener('click', () => toggleAutoRotate());
    els.btnReset.addEventListener('click', resetViewWithFeedback);
    els.btnSceneList.addEventListener('click', toggleDrawer);
    els.sceneDrawerMask.addEventListener('mousedown', (e) => { if (e.target === els.sceneDrawerMask) closeDrawer(); });
    els.drawerGrid.addEventListener('click', (e) => {
      const add = e.target.closest('[data-drawer-add]');
      if (add) { pickFiles(true); return; }
      const card = e.target.closest('.drawer-card');
      if (!card) return;
      const id = card.dataset.id;
      if (!id || id === state.currentId) return;
      openScene(id);
    });

    document.addEventListener('fullscreenchange', updateFullscreenUI);
    document.addEventListener('webkitfullscreenchange', updateFullscreenUI);
    window.addEventListener('keydown', onKeyDown);

    // 拖拽导入
    window.addEventListener('dragenter', (e) => {
      if (!isFileDrag(e)) return;
      e.preventDefault();
      dragDepth++;
      if (!state.importing) showDropOverlay();
    });
    window.addEventListener('dragover', (e) => {
      if (!isFileDrag(e)) return;
      e.preventDefault();
      if (e.dataTransfer) { try { e.dataTransfer.dropEffect = 'copy'; } catch (err) { /* ignore */ } }
    });
    window.addEventListener('dragleave', (e) => {
      if (dragDepth <= 0) return;
      e.preventDefault();
      dragDepth--;
      if (dragDepth === 0) hideDropOverlay();
    });
    window.addEventListener('drop', (e) => {
      if (!isFileDrag(e)) return;
      e.preventDefault();
      hideDropOverlay();
      if (state.importing) { toast('正在导入中，请稍候…', 'info'); return; }
      const files = e.dataTransfer ? Array.from(e.dataTransfer.files || []) : [];
      if (files.length) handleFiles(files, { fromViewer: state.viewerOpen });
    });
    window.addEventListener('blur', () => { if (!els.dropOverlay.hidden) hideDropOverlay(); });
    window.addEventListener('dragend', () => { if (!els.dropOverlay.hidden) hideDropOverlay(); });
  }

  /* ---------------- 启动 ---------------- */
  function cacheEls() {
    els = {
      storageChip: $('#storageChip'),
      storageText: $('#storageText'),
      btnUploadTop: $('#btnUploadTop'),
      emptyState: $('#emptyState'),
      btnHeroUpload: $('#btnHeroUpload'),
      btnHeroDemo: $('#btnHeroDemo'),
      library: $('#library'),
      btnRestoreSamples: $('#btnRestoreSamples'),
      cardGrid: $('#cardGrid'),
      dropStrip: $('#dropStrip'),
      viewer: $('#viewer'),
      panoStage: $('#panoStage'),
      viewerFade: $('#viewerFade'),
      viewerLoading: $('#viewerLoading'),
      viewerLoadingName: $('#viewerLoadingName'),
      btnBack: $('#btnBack'),
      viewerHint: $('#viewerHint'),
      viewerMobileHint: $('#viewerMobileHint'),
      btnFullscreen: $('#btnFullscreen'),
      btnAutoRotate: $('#btnAutoRotate'),
      btnReset: $('#btnReset'),
      btnViewerUpload: $('#btnViewerUpload'),
      viewerHud: $('#viewerHud'),
      viewerTitle: $('#viewerTitle'),
      viewerIndex: $('#viewerIndex'),
      btnSceneList: $('#btnSceneList'),
      sceneDrawerMask: $('#sceneDrawerMask'),
      drawerCount: $('#drawerCount'),
      drawerGrid: $('#drawerGrid'),
      dropOverlay: $('#dropOverlay'),
      importPill: $('#importPill'),
      importPillText: $('#importPillText'),
      toastHost: $('#toastHost'),
      modalHost: $('#modalHost'),
      fileInput: $('#fileInput'),
      hudYaw: $('[data-hud="yaw"]'),
      hudPitch: $('[data-hud="pitch"]'),
      hudFov: $('[data-hud="fov"]')
    };
  }

  async function initGallery() {
    try {
      db = await openDB();
      state.storageMode = 'local';
    } catch (err) {
      console.warn('[全景影像] 本地数据库不可用，切换为本次会话模式', err);
      db = null;
      state.storageMode = 'memory';
    }

    let records = [];
    let seeded = false;
    if (db) {
      try {
        records = await dbGetAllScenes();
        seeded = !!(await dbGetMeta('seeded'));
      } catch (err) {
        console.warn('[全景影像] 读取本地图库失败，切换为本次会话模式', err);
        db = null;
        state.storageMode = 'memory';
        records = [];
        seeded = false;
      }
    }

    records.sort((a, b) => (a.order || 0) - (b.order || 0) || (a.createdAt || 0) - (b.createdAt || 0));
    records.forEach((rec) => {
      if (rec && rec.blob && rec.id) state.scenes.push(makeRuntime(rec));
    });

    if (!seeded) {
      if (state.scenes.length === 0) {
        const fresh = await buildSampleScenes(new Set());
        for (const s of fresh) {
          state.scenes.push(s);
          await persistScene(s);
        }
      }
      state.seeded = true;
      if (db) {
        try { await dbSetMeta('seeded', true); }
        catch (err) { console.warn('[全景影像] 写入初始化标记失败', err); markMemoryMode(); }
      }
    }

    updateStorageChip();
    renderGallery();
  }

  function boot() {
    cacheEls();
    syncAutoRotateUI();
    bindEvents();
    initGallery().catch((err) => {
      console.error('[全景影像] 启动失败', err);
      state.storageMode = 'memory';
      updateStorageChip();
      renderGallery();
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
