(() => {
  'use strict';

  /* ------------------------------------------------------------------ *
   * Constants
   * ------------------------------------------------------------------ */

  const MAX_SIZE = 10 * 1024 * 1024;
  const ALLOWED_EXT = ['jpg', 'jpeg', 'png', 'gif', 'webp', 'avif'];
  const THEME_KEY = 'gallery-theme';
  const NETWORK_MESSAGE = "Can't reach the server. Check that it is running and try again.";
  const EMPTY_TITLES = {
    all: 'No images yet — upload some',
    none: 'No images outside albums',
    album: 'This album is empty.',
  };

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
    albumBar: $('album-bar'),
    albumList: $('album-list'),
    albumNew: $('album-new'),
    emptyTitle: $('empty-title'),
    albumDialog: $('album-dialog'),
    albumForm: $('album-form'),
    albumName: $('album-name'),
    albumError: $('album-error'),
    albumCancel: $('album-cancel'),
    albumCreate: $('album-create'),
    lightboxMove: $('lightbox-move'),
    moveDialog: $('move-dialog'),
    moveMessage: $('move-message'),
    moveOptions: $('move-options'),
    moveCancel: $('move-cancel'),
  };

  /* ------------------------------------------------------------------ *
   * State
   * ------------------------------------------------------------------ */

  const state = {
    status: 'loading', // 'loading' | 'ready' | 'error'
    images: [],
    albums: [], // album names known from the server, including empty albums
    filter: { kind: 'all', album: null }, // kind: 'all' | 'none' | 'album'
    view: [], // filtered + sorted list currently shown
    query: '',
    sort: 'newest',
  };

  const cards = new Map(); // image key -> card element

  const lightbox = { open: false, key: null, opener: null };
  const upload = { queue: [], total: 0, done: 0, succeeded: 0, running: false };
  let confirmResolve = null;
  let confirmOpener = null;
  let dragDepth = 0;
  let albumDialogOpener = null;
  let moveKey = null; // key of the image the move dialog is open for
  let moveOpener = null;

  /* ------------------------------------------------------------------ *
   * Helpers
   * ------------------------------------------------------------------ */

  function compareNames(a, b) {
    return a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });
  }

  function compareText(a, b) {
    return a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });
  }

  /** An image is identified by album + name; neither part can contain "/". */
  function imageKey(image) {
    return (image.album === null ? '' : image.album) + '/' + image.name;
  }

  function imageApiPath(image) {
    const album = image.album === null ? '' : encodeURIComponent(image.album) + '/';
    return '/api/images/' + album + encodeURIComponent(image.name);
  }

  /** Returns a clean image object, or null when the server sent something unusable. */
  function normalizeImage(image) {
    if (!image || typeof image.name !== 'string' || typeof image.url !== 'string') return null;
    return {
      name: image.name,
      album: typeof image.album === 'string' ? image.album : null,
      url: image.url,
      size: image.size,
      mtime: image.mtime,
    };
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

  function findImage(key) {
    return state.images.find((image) => imageKey(image) === key) || null;
  }

  /** Whether an image belongs to the entry selected in the album bar. */
  function inScope(image) {
    if (state.filter.kind === 'none') return image.album === null;
    if (state.filter.kind === 'album') return image.album === state.filter.album;
    return true;
  }

  /** Every album name: the ones the server listed plus any seen on an image. */
  function albumNames() {
    const names = new Set(state.albums);
    state.images.forEach((image) => {
      if (image.album !== null) names.add(image.album);
    });
    return Array.from(names).sort(compareText);
  }

  /** The album new uploads go to, or null for "no album". */
  function uploadAlbum() {
    return state.filter.kind === 'album' ? state.filter.album : null;
  }

  function computeView() {
    const query = state.query.trim().toLowerCase();
    const list = state.images.filter(
      (image) => inScope(image) && (!query || image.name.toLowerCase().includes(query))
    );
    list.sort(SORTS[state.sort] || SORTS.newest);
    return list;
  }

  function createCard(image) {
    const card = els.cardTemplate.content.firstElementChild.cloneNode(true);
    const pretty = prettifyName(image.name);
    const openBtn = card.querySelector('.card-open');
    const img = card.querySelector('.card-img');

    card.dataset.key = imageKey(image);
    openBtn.setAttribute('aria-label', 'Open ' + image.name);
    card.querySelector('.card-album').textContent = image.album === null ? '' : image.album;
    card.querySelector('.card-name').textContent = image.name;
    card.querySelector('.card-size').textContent = formatSize(image.size);
    card.querySelector('.card-move').setAttribute('aria-label', 'Move ' + image.name + ' to an album');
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
    const key = imageKey(image);
    let card = cards.get(key);
    if (!card) {
      card = createCard(image);
      cards.set(key, card);
    }
    return card;
  }

  function renderAlbumBar() {
    const counts = new Map(albumNames().map((name) => [name, 0]));
    let outside = 0;
    state.images.forEach((image) => {
      if (image.album === null) outside += 1;
      else counts.set(image.album, counts.get(image.album) + 1);
    });

    const entries = [
      { kind: 'all', album: '', label: 'All', count: state.images.length },
      { kind: 'none', album: '', label: 'No album', count: outside },
    ];
    counts.forEach((count, name) => entries.push({ kind: 'album', album: name, label: name, count }));

    // The chips are rebuilt on every render; put focus back where it was.
    const active = document.activeElement;
    const focusedId = active && els.albumList.contains(active) ? active.dataset.id : null;

    els.albumList.textContent = '';
    entries.forEach((entry) => {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'album-chip';
      chip.dataset.kind = entry.kind;
      chip.dataset.album = entry.album;
      chip.dataset.id = entry.kind + ':' + entry.album;
      const selected = entry.kind === state.filter.kind &&
        (entry.kind !== 'album' || entry.album === state.filter.album);
      chip.setAttribute('aria-pressed', selected ? 'true' : 'false');

      const label = document.createElement('span');
      label.textContent = entry.label;
      const count = document.createElement('span');
      count.className = 'album-chip-count';
      count.textContent = String(entry.count);
      chip.append(label, count);

      els.albumList.appendChild(chip);
      if (chip.dataset.id === focusedId) chip.focus({ preventScroll: true });
    });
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
    const total = loading || failed ? 0 : state.images.filter(inScope).length;
    state.view = view;

    // Reconcile the grid: reuse existing cards, only move the ones out of place.
    view.forEach((image, index) => {
      const card = getCard(image);
      const current = els.grid.children[index];
      if (current !== card) els.grid.insertBefore(card, current || null);
    });
    while (els.grid.children.length > view.length) els.grid.lastElementChild.remove();
    els.grid.classList.toggle('show-albums', state.filter.kind === 'all');

    els.main.setAttribute('aria-busy', loading ? 'true' : 'false');
    els.skeleton.hidden = !loading;
    els.stateError.hidden = !failed;
    els.stateEmpty.hidden = loading || failed || total > 0;
    els.stateNoMatch.hidden = loading || failed || total === 0 || view.length > 0;
    els.grid.hidden = view.length === 0;
    els.albumBar.hidden = loading || failed;

    if (!els.stateEmpty.hidden) {
      els.emptyTitle.textContent = EMPTY_TITLES[state.filter.kind];
    }
    if (!els.stateNoMatch.hidden) {
      els.noMatchText.textContent = 'No images match “' + state.query.trim() + '”.';
    }

    renderAlbumBar();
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
      const albums = data && Array.isArray(data.albums) ? data.albums : [];
      state.images = list.map(normalizeImage).filter(Boolean);
      state.albums = albums
        .map((album) => (album ? album.name : null))
        .filter((name) => typeof name === 'string');
      // The selected album may have been removed on disk since the last load.
      if (state.filter.kind === 'album' && !albumNames().includes(state.filter.album)) {
        state.filter = { kind: 'all', album: null };
      }
      state.status = 'ready';
    } catch (err) {
      state.images = [];
      state.albums = [];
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
    const dialogOpen = !els.confirm.hidden || !els.albumDialog.hidden || !els.moveDialog.hidden;
    const anyOpen = !els.lightbox.hidden || dialogOpen;
    document.body.classList.toggle('modal-open', anyOpen);
    els.app.inert = anyOpen;
    // The lightbox sits behind any dialog that is open on top of it.
    els.lightbox.inert = dialogOpen;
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
    lightbox.key = imageKey(image);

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

  function openLightbox(key, opener) {
    const index = state.view.findIndex((image) => imageKey(image) === key);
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
    const lastKey = lightbox.key;
    const opener = lightbox.opener;
    lightbox.open = false;
    lightbox.key = null;
    lightbox.opener = null;
    els.lightbox.hidden = true;
    els.lightboxStage.classList.remove('is-loading');
    els.lightboxImg.removeAttribute('src');
    updateModalState();

    // Return focus to the thumbnail that opened the viewer (or the last one viewed).
    let target = opener && opener.isConnected ? opener : null;
    if (!target && lastKey) {
      const card = cards.get(lastKey);
      if (card && card.isConnected) target = card.querySelector('.card-open');
    }
    (target || els.search).focus();
  }

  function stepLightbox(delta) {
    if (!lightbox.open || state.view.length < 2) return;
    const index = state.view.findIndex((image) => imageKey(image) === lightbox.key);
    showInLightbox((index === -1 ? 0 : index) + delta);
  }

  /** Keep the open lightbox consistent when the list changes underneath it. */
  function syncLightbox() {
    if (!lightbox.open) return;
    const index = state.view.findIndex((image) => imageKey(image) === lightbox.key);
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

  async function deleteImage(key, trigger) {
    const image = findImage(key);
    if (!image) return;
    const name = image.name;

    const confirmed = await confirmDialog('“' + name + '” will be permanently removed. This can’t be undone.', trigger);
    if (!confirmed) return;

    const card = cards.get(key);
    if (card) card.classList.add('is-deleting');

    try {
      await api(imageApiPath(image), { method: 'DELETE' });
    } catch (err) {
      if (card) card.classList.remove('is-deleting');
      toast('Couldn’t delete ' + name + ': ' + err.message, 'error');
      return;
    }

    const position = state.view.findIndex((item) => imageKey(item) === key);
    const hadFocus = card ? card.contains(document.activeElement) : false;
    state.images = state.images.filter((item) => imageKey(item) !== key);
    cards.delete(key);
    render();
    toast('Deleted ' + name, 'success');

    // Keep keyboard users in place: move focus to the neighbouring card.
    if (hadFocus || document.activeElement === document.body) {
      const next = state.view[Math.min(Math.max(position, 0), state.view.length - 1)];
      const nextCard = next ? cards.get(imageKey(next)) : null;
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

  function addImage(raw) {
    const image = normalizeImage(raw);
    if (!image) return;
    const key = imageKey(image);
    // A re-upload of the same name into the same album replaces the existing entry.
    state.images = state.images.filter((existing) => imageKey(existing) !== key);
    cards.delete(key);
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

    // The target album is fixed when the files are chosen, not when each one is sent.
    const album = uploadAlbum();
    upload.queue.push(...valid.map((file) => ({ file, album })));
    upload.total += valid.length;
    if (upload.running) updateUploadStatus();
    else processUploads();
  }

  async function processUploads() {
    upload.running = true;
    let skipped = 0;

    while (upload.queue.length) {
      const { file, album } = upload.queue.shift();
      updateUploadStatus();
      try {
        const headers = {
          'X-Filename': encodeURIComponent(file.name),
          'Content-Type': file.type || 'application/octet-stream',
        };
        if (album !== null) headers['X-Album'] = encodeURIComponent(album);
        const data = await api('/api/upload', { method: 'POST', headers, body: file });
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
   * Albums
   * ------------------------------------------------------------------ */

  function openAlbumDialog(opener) {
    albumDialogOpener = opener || null;
    els.albumName.value = '';
    els.albumError.hidden = true;
    els.albumDialog.hidden = false;
    updateModalState();
    els.albumName.focus();
  }

  function closeAlbumDialog() {
    if (els.albumDialog.hidden) return;
    const opener = albumDialogOpener;
    albumDialogOpener = null;
    els.albumDialog.hidden = true;
    updateModalState();
    if (opener && opener.isConnected) opener.focus();
  }

  async function submitAlbum(event) {
    event.preventDefault();
    if (els.albumCreate.disabled) return;
    els.albumCreate.disabled = true;
    els.albumError.hidden = true;
    try {
      const data = await api('/api/albums', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: els.albumName.value }),
      });
      const name = data && data.album && typeof data.album.name === 'string' ? data.album.name : null;
      if (!name) throw new Error('Unexpected response from the server.');

      if (!state.albums.includes(name)) state.albums.push(name);
      state.filter = { kind: 'album', album: name };
      closeAlbumDialog();
      render();
      toast('Created album ' + name, 'success');

      const chip = Array.from(els.albumList.children).find((node) => node.dataset.id === 'album:' + name);
      if (chip) chip.focus();
    } catch (err) {
      // Keep the dialog open so the name can be corrected.
      els.albumError.textContent = err.message;
      els.albumError.hidden = false;
      els.albumName.focus();
    } finally {
      els.albumCreate.disabled = false;
    }
  }

  function initAlbums() {
    els.albumList.addEventListener('click', (event) => {
      const chip = event.target.closest('.album-chip');
      if (!chip) return;
      const kind = chip.dataset.kind;
      state.filter = { kind, album: kind === 'album' ? chip.dataset.album : null };
      render();
    });

    els.albumNew.addEventListener('click', () => openAlbumDialog(els.albumNew));
    els.albumForm.addEventListener('submit', submitAlbum);
    els.albumCancel.addEventListener('click', closeAlbumDialog);
    els.albumDialog.addEventListener('click', (event) => {
      if (event.target === els.albumDialog) closeAlbumDialog();
    });
  }

  /* ------------------------------------------------------------------ *
   * Move
   * ------------------------------------------------------------------ */

  function openMoveDialog(key, opener) {
    const image = findImage(key);
    if (!image) return;
    moveKey = key;
    moveOpener = opener || null;

    // Every place the image is not already in.
    const targets = [];
    if (image.album !== null) targets.push({ album: null, label: 'No album' });
    albumNames().forEach((name) => {
      if (name !== image.album) targets.push({ album: name, label: name });
    });

    els.moveMessage.textContent = targets.length
      ? image.name
      : 'There are no albums to move “' + image.name + '” to. Create one with “+ New album” first.';
    els.moveOptions.textContent = '';
    targets.forEach((target) => {
      const option = document.createElement('button');
      option.type = 'button';
      option.className = 'btn move-option';
      option.textContent = target.label;
      // An album can never be named "", so "" safely stands for "no album".
      option.dataset.album = target.album === null ? '' : target.album;
      els.moveOptions.appendChild(option);
    });

    els.moveDialog.hidden = false;
    updateModalState();
    (els.moveOptions.firstElementChild || els.moveCancel).focus();
  }

  function closeMoveDialog() {
    if (els.moveDialog.hidden) return;
    const opener = moveOpener;
    moveKey = null;
    moveOpener = null;
    els.moveDialog.hidden = true;
    updateModalState();
    if (opener && opener.isConnected) opener.focus();
  }

  async function moveImage(key, targetAlbum) {
    const image = findImage(key);
    if (!image) return;

    const card = cards.get(key);
    if (card) card.classList.add('is-deleting'); // dimmed and unclickable while the request runs

    let moved;
    try {
      const data = await api(imageApiPath(image), {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ album: targetAlbum }),
      });
      moved = normalizeImage(data && data.image);
      if (!moved) throw new Error('Unexpected response from the server.');
    } catch (err) {
      if (card) card.classList.remove('is-deleting');
      toast('Couldn’t move ' + image.name + ': ' + err.message, 'error');
      return;
    }

    const position = state.view.findIndex((item) => imageKey(item) === key);
    const movedKey = imageKey(moved);

    // Swap the image in place; drop any stale entry that already had the new key.
    state.images = state.images
      .filter((item) => imageKey(item) === key || imageKey(item) !== movedKey)
      .map((item) => (imageKey(item) === key ? moved : item));
    cards.delete(key);
    cards.delete(movedKey);

    // Keep the lightbox on the image if it is still in view, else on its neighbour.
    if (lightbox.open && lightbox.key === key) {
      if (inScope(moved)) {
        lightbox.key = movedKey;
      } else {
        const rest = state.view.filter((item) => imageKey(item) !== key);
        lightbox.key = rest.length ? imageKey(rest[Math.min(Math.max(position, 0), rest.length - 1)]) : null;
      }
    }

    render();
    toast('Moved to ' + (moved.album === null ? 'No album' : moved.album), 'success');

    // The card that had focus may be gone: move focus to what took its place.
    if (!lightbox.open && document.activeElement === document.body) {
      const next = state.view[Math.min(Math.max(position, 0), state.view.length - 1)];
      const nextCard = next ? cards.get(imageKey(next)) : null;
      const target = nextCard ? nextCard.querySelector('.card-open') : els.uploadBtn;
      target.focus({ preventScroll: true });
    }
  }

  function initMove() {
    els.lightboxMove.addEventListener('click', () => {
      if (lightbox.key) openMoveDialog(lightbox.key, els.lightboxMove);
    });

    els.moveOptions.addEventListener('click', (event) => {
      const option = event.target.closest('.move-option');
      if (!option || !moveKey) return;
      const key = moveKey;
      const target = option.dataset.album === '' ? null : option.dataset.album;
      closeMoveDialog();
      moveImage(key, target);
    });

    els.moveCancel.addEventListener('click', closeMoveDialog);
    els.moveDialog.addEventListener('click', (event) => {
      if (event.target === els.moveDialog) closeMoveDialog();
    });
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
      const key = card.dataset.key;
      if (!findImage(key)) return;

      const deleteBtn = event.target.closest('.card-delete');
      if (deleteBtn) {
        deleteImage(key, deleteBtn);
        return;
      }
      const moveBtn = event.target.closest('.card-move');
      if (moveBtn) {
        openMoveDialog(key, moveBtn);
        return;
      }
      const openBtn = event.target.closest('.card-open');
      if (openBtn) openLightbox(key, openBtn);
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

      if (!els.albumDialog.hidden) {
        if (event.key === 'Escape') {
          event.preventDefault();
          closeAlbumDialog();
        } else if (event.key === 'Tab') {
          trapTab(event, els.albumDialog);
        }
        return;
      }

      if (!els.moveDialog.hidden) {
        if (event.key === 'Escape') {
          event.preventDefault();
          closeMoveDialog();
        } else if (event.key === 'Tab') {
          trapTab(event, els.moveDialog);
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
  initAlbums();
  initMove();
  initUpload();
  initDragAndDrop();

  // Browsers may restore form values on reload; start from what the controls show.
  state.query = els.search.value;
  state.sort = SORTS[els.sort.value] ? els.sort.value : 'newest';

  loadImages();
})();
