(() => {
  'use strict';

  /* ------------------------------------------------------------------ *
   * Constants
   * ------------------------------------------------------------------ */

  const MAX_SIZE = 10 * 1024 * 1024;
  const ALLOWED_EXT = ['jpg', 'jpeg', 'png', 'gif', 'webp', 'avif'];
  const THEME_KEY = 'gallery-theme';
  const NETWORK_MESSAGE = "Can't reach the server. Check that it is running and try again.";

  const SORTS = {
    newest: (a, b) => b.mtime - a.mtime || compareNames(a, b),
    oldest: (a, b) => a.mtime - b.mtime || compareNames(a, b),
    name: (a, b) => compareNames(a, b),
    largest: (a, b) => b.size - a.size || compareNames(a, b),
  };

  /* ------------------------------------------------------------------ *
   * Elements
   * ------------------------------------------------------------------ */

  const $ = (id) => document.getElementById(id);

  const els = {
    app: $('app'),
    main: $('main'),
    count: $('count'),
    search: $('search'),
    sort: $('sort'),
    themeToggle: $('theme-toggle'),
    uploadBtn: $('upload-btn'),
    fileInput: $('file-input'),
    skeleton: $('skeleton'),
    grid: $('grid'),
    stateEmpty: $('state-empty'),
    emptyUploadBtn: $('empty-upload-btn'),
    stateNoMatch: $('state-nomatch'),
    noMatchText: $('nomatch-text'),
    clearSearch: $('clear-search'),
    stateError: $('state-error'),
    errorText: $('error-text'),
    retryBtn: $('retry-btn'),
    dropOverlay: $('drop-overlay'),
    uploadStatus: $('upload-status'),
    uploadStatusText: $('upload-status-text'),
    uploadBar: $('upload-bar'),
    lightbox: $('lightbox'),
    lightboxStage: $('lightbox-stage'),
    lightboxImg: $('lightbox-img'),
    lightboxName: $('lightbox-name'),
    lightboxMeta: $('lightbox-meta'),
    lightboxCounter: $('lightbox-counter'),
    lightboxDownload: $('lightbox-download'),
    lightboxClose: $('lightbox-close'),
    lightboxPrev: $('lightbox-prev'),
    lightboxNext: $('lightbox-next'),
    confirm: $('confirm'),
    confirmMessage: $('confirm-message'),
    confirmCancel: $('confirm-cancel'),
    confirmOk: $('confirm-ok'),
    toasts: $('toasts'),
    cardTemplate: $('card-template'),
    toastTemplate: $('toast-template'),
  };

  /* ------------------------------------------------------------------ *
   * State
   * ------------------------------------------------------------------ */

  const state = {
    status: 'loading', // 'loading' | 'ready' | 'error'
    images: [],
    view: [], // filtered + sorted list currently shown
    query: '',
    sort: 'newest',
  };

  const cards = new Map(); // image name -> card element

  const lightbox = { open: false, name: null, opener: null };
  const upload = { queue: [], total: 0, done: 0, succeeded: 0, running: false };
  let confirmResolve = null;
  let confirmOpener = null;
  let dragDepth = 0;

  /* ------------------------------------------------------------------ *
   * Helpers
   * ------------------------------------------------------------------ */

  function compareNames(a, b) {
    return a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });
  }

  function extensionOf(name) {
    const dot = name.lastIndexOf('.');
    return dot === -1 ? '' : name.slice(dot + 1).toLowerCase();
  }

  function prettifyName(name) {
    const dot = name.lastIndexOf('.');
    const base = (dot > 0 ? name.slice(0, dot) : name).replace(/[-_.]+/g, ' ').replace(/\s+/g, ' ').trim();
    if (!base) return name;
    return base.charAt(0).toUpperCase() + base.slice(1);
  }

  function formatSize(bytes) {
    if (!Number.isFinite(bytes) || bytes < 0) return '';
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(bytes < 10 * 1024 ? 1 : 0) + ' KB';
    return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
  }

  function formatDate(ms) {
    const date = new Date(ms);
    if (Number.isNaN(date.getTime())) return '';
    try {
      return date.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
    } catch (err) {
      return date.toLocaleString();
    }
  }

  function plural(n, word) {
    return n + ' ' + word + (n === 1 ? '' : 's');
  }

  /** fetch wrapper: resolves with parsed JSON, rejects with a user-presentable Error. */
  async function api(path, options) {
    let response;
    try {
      response = await fetch(path, options);
    } catch (err) {
      const error = new Error(NETWORK_MESSAGE);
      error.network = true;
      throw error;
    }
    let data = null;
    try {
      data = await response.json();
    } catch (err) {
      data = null;
    }
    if (!response.ok) {
      const message = data && typeof data.error === 'string' && data.error
        ? data.error
        : 'Request failed (' + response.status + ')';
      throw new Error(message);
    }
    return data;
  }

  /* ------------------------------------------------------------------ *
   * Toasts
   * ------------------------------------------------------------------ */

  function toast(message, type) {
    const kind = type || 'info';
    const node = els.toastTemplate.content.firstElementChild.cloneNode(true);
    node.classList.add('toast-' + kind);
    node.setAttribute('role', kind === 'error' ? 'alert' : 'status');
    node.querySelector('.toast-message').textContent = message;

    let timer = 0;
    const dismiss = () => {
      window.clearTimeout(timer);
      if (!node.isConnected || node.classList.contains('is-leaving')) return;
      node.classList.add('is-leaving');
      window.setTimeout(() => node.remove(), 280);
    };
    node.querySelector('.toast-close').addEventListener('click', dismiss);
    timer = window.setTimeout(dismiss, kind === 'error' ? 7000 : 4000);

    els.toasts.appendChild(node);
    while (els.toasts.children.length > 4) els.toasts.firstElementChild.remove();
  }

  /* ------------------------------------------------------------------ *
   * Theme
   * ------------------------------------------------------------------ */

  const darkQuery = window.matchMedia('(prefers-color-scheme: dark)');

  function readStoredTheme() {
    try {
      const value = window.localStorage.getItem(THEME_KEY);
      return value === 'light' || value === 'dark' ? value : null;
    } catch (err) {
      return null;
    }
  }

  function storeTheme(theme) {
    try {
      window.localStorage.setItem(THEME_KEY, theme);
    } catch (err) {
      /* storage unavailable: the choice just won't persist */
    }
  }

  function applyTheme(theme) {
    document.documentElement.dataset.theme = theme;
    const next = theme === 'dark' ? 'light' : 'dark';
    els.themeToggle.setAttribute('aria-label', 'Switch to ' + next + ' theme');
    els.themeToggle.title = 'Switch to ' + next + ' theme';
  }

  function initTheme() {
    applyTheme(readStoredTheme() || (darkQuery.matches ? 'dark' : 'light'));

    els.themeToggle.addEventListener('click', () => {
      const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
      applyTheme(next);
      storeTheme(next);
    });

    // Follow the system until the user has made an explicit choice.
    const onSystemChange = (event) => {
      if (!readStoredTheme()) applyTheme(event.matches ? 'dark' : 'light');
    };
    if (darkQuery.addEventListener) darkQuery.addEventListener('change', onSystemChange);
    else if (darkQuery.addListener) darkQuery.addListener(onSystemChange);
  }

  /* ------------------------------------------------------------------ *
   * Rendering
   * ------------------------------------------------------------------ */

  function findImage(name) {
    return state.images.find((image) => image.name === name) || null;
  }

  function computeView() {
    const query = state.query.trim().toLowerCase();
    const list = query
      ? state.images.filter((image) => image.name.toLowerCase().includes(query))
      : state.images.slice();
    list.sort(SORTS[state.sort] || SORTS.newest);
    return list;
  }

  function createCard(image) {
    const card = els.cardTemplate.content.firstElementChild.cloneNode(true);
    const pretty = prettifyName(image.name);
    const openBtn = card.querySelector('.card-open');
    const img = card.querySelector('.card-img');

    card.dataset.name = image.name;
    openBtn.setAttribute('aria-label', 'Open ' + image.name);
    card.querySelector('.card-name').textContent = image.name;
    card.querySelector('.card-size').textContent = formatSize(image.size);
    card.querySelector('.card-delete').setAttribute('aria-label', 'Delete ' + image.name);

    img.addEventListener('load', () => {
      card.classList.remove('is-broken');
      card.classList.add('is-loaded');
    });
    img.addEventListener('error', () => card.classList.add('is-broken'));
    img.alt = pretty;
    img.src = image.url;

    return card;
  }

  function getCard(image) {
    let card = cards.get(image.name);
    if (!card) {
      card = createCard(image);
      cards.set(image.name, card);
    }
    return card;
  }

  function updateCount(total, shown) {
    let text;
    if (state.status === 'loading') text = 'Loading…';
    else if (state.status === 'error') text = 'Unavailable';
    else if (total === 0) text = 'No images';
    else if (shown !== total) text = shown + ' of ' + plural(total, 'image');
    else text = plural(total, 'image');
    if (els.count.textContent !== text) els.count.textContent = text;
  }

  function render() {
    const loading = state.status === 'loading';
    const failed = state.status === 'error';
    const view = loading || failed ? [] : computeView();
    const total = state.images.length;
    state.view = view;

    // Reconcile the grid: reuse existing cards, only move the ones out of place.
    view.forEach((image, index) => {
      const card = getCard(image);
      const current = els.grid.children[index];
      if (current !== card) els.grid.insertBefore(card, current || null);
    });
    while (els.grid.children.length > view.length) els.grid.lastElementChild.remove();

    els.main.setAttribute('aria-busy', loading ? 'true' : 'false');
    els.skeleton.hidden = !loading;
    els.stateError.hidden = !failed;
    els.stateEmpty.hidden = loading || failed || total > 0;
    els.stateNoMatch.hidden = loading || failed || total === 0 || view.length > 0;
    els.grid.hidden = view.length === 0;

    if (!els.stateNoMatch.hidden) {
      els.noMatchText.textContent = 'No images match “' + state.query.trim() + '”.';
    }

    updateCount(total, view.length);
    syncLightbox();
  }

  /* ------------------------------------------------------------------ *
   * Loading
   * ------------------------------------------------------------------ */

  async function loadImages() {
    state.status = 'loading';
    render();
    try {
      const data = await api('/api/images');
      const list = data && Array.isArray(data.images) ? data.images : [];
      state.images = list.filter((image) => image && typeof image.name === 'string' && typeof image.url === 'string');
      state.status = 'ready';
    } catch (err) {
      state.images = [];
      state.status = 'error';
      els.errorText.textContent = err.message;
      toast(err.message, 'error');
    }
    render();
  }

  /* ------------------------------------------------------------------ *
   * Modal plumbing (shared by lightbox + confirm)
   * ------------------------------------------------------------------ */

  function updateModalState() {
    const anyOpen = !els.lightbox.hidden || !els.confirm.hidden;
    document.body.classList.toggle('modal-open', anyOpen);
    els.app.inert = anyOpen;
    // The lightbox sits behind the confirm dialog when both are open.
    els.lightbox.inert = !els.confirm.hidden;
  }

  function focusableIn(container) {
    return Array.from(container.querySelectorAll('a[href], button:not([disabled]), input, select, [tabindex]:not([tabindex="-1"])'))
      .filter((node) => !node.hidden && node.offsetParent !== null);
  }

  function trapTab(event, container) {
    const items = focusableIn(container);
    if (!items.length) {
      event.preventDefault();
      return;
    }
    const first = items[0];
    const last = items[items.length - 1];
    const active = document.activeElement;
    if (!container.contains(active)) {
      event.preventDefault();
      first.focus();
    } else if (event.shiftKey && active === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && active === last) {
      event.preventDefault();
      first.focus();
    }
  }

  /* ------------------------------------------------------------------ *
   * Lightbox
   * ------------------------------------------------------------------ */

  function showInLightbox(index) {
    const view = state.view;
    const count = view.length;
    if (!count) {
      closeLightbox();
      return;
    }
    const i = ((index % count) + count) % count;
    const image = view[i];
    lightbox.name = image.name;

    if (els.lightboxImg.getAttribute('src') !== image.url) {
      els.lightboxStage.classList.add('is-loading');
      els.lightboxImg.src = image.url;
    }
    els.lightboxImg.alt = prettifyName(image.name);
    els.lightboxName.textContent = image.name;
    els.lightboxMeta.textContent = [formatSize(image.size), formatDate(image.mtime)].filter(Boolean).join(' · ');
    els.lightboxCounter.textContent = (i + 1) + ' / ' + count;
    els.lightboxDownload.href = image.url;
    els.lightboxDownload.setAttribute('download', image.name);
    els.lightboxDownload.setAttribute('aria-label', 'Download ' + image.name);

    const single = count < 2;
    els.lightboxPrev.hidden = single;
    els.lightboxNext.hidden = single;

    // Warm the cache for the neighbours so navigation feels instant.
    if (!single) {
      [view[(i + 1) % count], view[(i - 1 + count) % count]].forEach((neighbour) => {
        const preload = new Image();
        preload.src = neighbour.url;
      });
    }
  }

  function openLightbox(name, opener) {
    const index = state.view.findIndex((image) => image.name === name);
    if (index === -1) return;
    lightbox.open = true;
    lightbox.opener = opener || null;
    els.lightbox.hidden = false;
    updateModalState();
    showInLightbox(index);
    els.lightboxClose.focus();
  }

  function closeLightbox() {
    if (!lightbox.open) return;
    const lastName = lightbox.name;
    const opener = lightbox.opener;
    lightbox.open = false;
    lightbox.name = null;
    lightbox.opener = null;
    els.lightbox.hidden = true;
    els.lightboxStage.classList.remove('is-loading');
    els.lightboxImg.removeAttribute('src');
    updateModalState();

    // Return focus to the thumbnail that opened the viewer (or the last one viewed).
    let target = opener && opener.isConnected ? opener : null;
    if (!target && lastName) {
      const card = cards.get(lastName);
      if (card && card.isConnected) target = card.querySelector('.card-open');
    }
    (target || els.search).focus();
  }

  function stepLightbox(delta) {
    if (!lightbox.open || state.view.length < 2) return;
    const index = state.view.findIndex((image) => image.name === lightbox.name);
    showInLightbox((index === -1 ? 0 : index) + delta);
  }

  /** Keep the open lightbox consistent when the list changes underneath it. */
  function syncLightbox() {
    if (!lightbox.open) return;
    const index = state.view.findIndex((image) => image.name === lightbox.name);
    if (index === -1) closeLightbox();
    else showInLightbox(index);
  }

  function initLightbox() {
    els.lightboxClose.addEventListener('click', closeLightbox);
    els.lightboxPrev.addEventListener('click', () => stepLightbox(-1));
    els.lightboxNext.addEventListener('click', () => stepLightbox(1));

    // Clicking the backdrop (anything that is not the image or a control) closes.
    els.lightbox.addEventListener('click', (event) => {
      if (event.target === els.lightbox || event.target === els.lightboxStage) closeLightbox();
    });

    const doneLoading = () => els.lightboxStage.classList.remove('is-loading');
    els.lightboxImg.addEventListener('load', doneLoading);
    els.lightboxImg.addEventListener('error', doneLoading);
  }

  /* ------------------------------------------------------------------ *
   * Confirm dialog
   * ------------------------------------------------------------------ */

  function confirmDialog(message, opener) {
    if (confirmResolve) settleConfirm(false);
    confirmOpener = opener || null;
    els.confirmMessage.textContent = message;
    els.confirm.hidden = false;
    updateModalState();
    els.confirmCancel.focus();
    return new Promise((resolve) => {
      confirmResolve = resolve;
    });
  }

  function settleConfirm(result) {
    if (!confirmResolve) return;
    const resolve = confirmResolve;
    const opener = confirmOpener;
    confirmResolve = null;
    confirmOpener = null;
    els.confirm.hidden = true;
    updateModalState();
    if (opener && opener.isConnected) opener.focus();
    resolve(result);
  }

  function initConfirm() {
    els.confirmCancel.addEventListener('click', () => settleConfirm(false));
    els.confirmOk.addEventListener('click', () => settleConfirm(true));
    els.confirm.addEventListener('click', (event) => {
      if (event.target === els.confirm) settleConfirm(false);
    });
  }

  /* ------------------------------------------------------------------ *
   * Delete
   * ------------------------------------------------------------------ */

  async function deleteImage(name, trigger) {
    const confirmed = await confirmDialog('“' + name + '” will be permanently removed. This can’t be undone.', trigger);
    if (!confirmed) return;

    const card = cards.get(name);
    if (card) card.classList.add('is-deleting');

    try {
      await api('/api/images/' + encodeURIComponent(name), { method: 'DELETE' });
    } catch (err) {
      if (card) card.classList.remove('is-deleting');
      toast('Couldn’t delete ' + name + ': ' + err.message, 'error');
      return;
    }

    const position = state.view.findIndex((image) => image.name === name);
    const hadFocus = card ? card.contains(document.activeElement) : false;
    state.images = state.images.filter((image) => image.name !== name);
    cards.delete(name);
    render();
    toast('Deleted ' + name, 'success');

    // Keep keyboard users in place: move focus to the neighbouring card.
    if (hadFocus || document.activeElement === document.body) {
      const next = state.view[Math.min(Math.max(position, 0), state.view.length - 1)];
      const nextCard = next ? cards.get(next.name) : null;
      const target = nextCard ? nextCard.querySelector('.card-open') : els.uploadBtn;
      target.focus({ preventScroll: true });
    }
  }

  /* ------------------------------------------------------------------ *
   * Upload
   * ------------------------------------------------------------------ */

  function validateFile(file) {
    const ext = extensionOf(file.name);
    if (!ALLOWED_EXT.includes(ext) || (file.type && !file.type.startsWith('image/'))) {
      return 'unsupported file type (allowed: ' + ALLOWED_EXT.join(', ') + ')';
    }
    if (file.size > MAX_SIZE) {
      return 'too large (' + formatSize(file.size) + ', the limit is 10 MB)';
    }
    return null;
  }

  function updateUploadStatus() {
    const current = Math.min(upload.done + 1, upload.total);
    els.uploadStatusText.textContent = 'Uploading ' + current + ' of ' + upload.total + '…';
    els.uploadBar.style.width = (upload.total ? (upload.done / upload.total) * 100 : 0) + '%';
    els.uploadStatus.hidden = false;
  }

  function addImage(image) {
    if (!image || typeof image.name !== 'string' || typeof image.url !== 'string') return;
    // A re-upload of the same name replaces the existing entry.
    state.images = state.images.filter((existing) => existing.name !== image.name);
    cards.delete(image.name);
    state.images.unshift(image);
    if (state.status !== 'ready') state.status = 'ready';
    render();
  }

  function enqueueFiles(fileList) {
    const files = Array.from(fileList || []);
    if (!files.length) return;

    const valid = [];
    files.forEach((file) => {
      const problem = validateFile(file);
      if (problem) toast(file.name + ': ' + problem, 'error');
      else valid.push(file);
    });
    if (!valid.length) return;

    upload.queue.push(...valid);
    upload.total += valid.length;
    if (upload.running) updateUploadStatus();
    else processUploads();
  }

  async function processUploads() {
    upload.running = true;
    let skipped = 0;

    while (upload.queue.length) {
      const file = upload.queue.shift();
      updateUploadStatus();
      try {
        const data = await api('/api/upload', {
          method: 'POST',
          headers: {
            'X-Filename': encodeURIComponent(file.name),
            'Content-Type': file.type || 'application/octet-stream',
          },
          body: file,
        });
        addImage(data && data.image);
        upload.succeeded += 1;
      } catch (err) {
        if (err.network) {
          // Server is unreachable: no point hammering it with the rest of the queue.
          skipped = upload.queue.length;
          upload.queue.length = 0;
          toast(err.message, 'error');
        } else {
          toast(file.name + ': ' + err.message, 'error');
        }
      }
      upload.done += 1;
      els.uploadBar.style.width = (upload.done / upload.total) * 100 + '%';
    }

    const succeeded = upload.succeeded;
    upload.running = false;
    upload.total = 0;
    upload.done = 0;
    upload.succeeded = 0;
    els.uploadStatus.hidden = true;
    els.uploadBar.style.width = '0%';

    if (succeeded > 0) toast(plural(succeeded, 'image') + ' uploaded', 'success');
    if (skipped > 0) toast(plural(skipped, 'upload') + ' cancelled', 'error');
  }

  function initUpload() {
    const pick = () => els.fileInput.click();
    els.uploadBtn.addEventListener('click', pick);
    els.emptyUploadBtn.addEventListener('click', pick);
    els.fileInput.addEventListener('change', () => {
      enqueueFiles(els.fileInput.files);
      els.fileInput.value = ''; // allow picking the same file again
    });
  }

  /* ------------------------------------------------------------------ *
   * Drag and drop
   * ------------------------------------------------------------------ */

  function hasFiles(event) {
    const types = event.dataTransfer && event.dataTransfer.types;
    return !!types && Array.from(types).includes('Files');
  }

  function hideDropOverlay() {
    dragDepth = 0;
    els.dropOverlay.hidden = true;
  }

  function initDragAndDrop() {
    window.addEventListener('dragenter', (event) => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      dragDepth += 1;
      els.dropOverlay.hidden = false;
    });

    window.addEventListener('dragover', (event) => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = 'copy';
    });

    window.addEventListener('dragleave', (event) => {
      if (!hasFiles(event)) return;
      dragDepth = Math.max(0, dragDepth - 1);
      if (dragDepth === 0) els.dropOverlay.hidden = true;
    });

    window.addEventListener('drop', (event) => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      hideDropOverlay();
      enqueueFiles(event.dataTransfer.files);
    });

    window.addEventListener('blur', hideDropOverlay);
  }

  /* ------------------------------------------------------------------ *
   * Controls + global keyboard
   * ------------------------------------------------------------------ */

  function initControls() {
    els.search.addEventListener('input', () => {
      state.query = els.search.value;
      render();
    });

    els.sort.addEventListener('change', () => {
      state.sort = els.sort.value;
      render();
    });

    els.clearSearch.addEventListener('click', () => {
      els.search.value = '';
      state.query = '';
      render();
      els.search.focus();
    });

    els.retryBtn.addEventListener('click', loadImages);

    // One delegated listener handles every card.
    els.grid.addEventListener('click', (event) => {
      const card = event.target.closest('.card');
      if (!card || !els.grid.contains(card)) return;
      const name = card.dataset.name;
      if (!findImage(name)) return;

      const deleteBtn = event.target.closest('.card-delete');
      if (deleteBtn) {
        deleteImage(name, deleteBtn);
        return;
      }
      const openBtn = event.target.closest('.card-open');
      if (openBtn) openLightbox(name, openBtn);
    });

    document.addEventListener('keydown', (event) => {
      if (!els.confirm.hidden) {
        if (event.key === 'Escape') {
          event.preventDefault();
          settleConfirm(false);
        } else if (event.key === 'Tab') {
          trapTab(event, els.confirm);
        }
        return;
      }

      if (lightbox.open) {
        if (event.key === 'Escape') {
          event.preventDefault();
          closeLightbox();
        } else if (event.key === 'ArrowLeft') {
          event.preventDefault();
          stepLightbox(-1);
        } else if (event.key === 'ArrowRight') {
          event.preventDefault();
          stepLightbox(1);
        } else if (event.key === 'Tab') {
          trapTab(event, els.lightbox);
        }
        return;
      }

      // "/" jumps to search when not already typing somewhere.
      if (event.key === '/' && !event.ctrlKey && !event.metaKey && !event.altKey) {
        const tag = document.activeElement ? document.activeElement.tagName : '';
        if (tag !== 'INPUT' && tag !== 'SELECT' && tag !== 'TEXTAREA') {
          event.preventDefault();
          els.search.focus();
        }
      }
    });
  }

  /* ------------------------------------------------------------------ *
   * Boot
   * ------------------------------------------------------------------ */

  initTheme();
  initControls();
  initLightbox();
  initConfirm();
  initUpload();
  initDragAndDrop();

  // Browsers may restore form values on reload; start from what the controls show.
  state.query = els.search.value;
  state.sort = SORTS[els.sort.value] ? els.sort.value : 'newest';

  loadImages();
})();
