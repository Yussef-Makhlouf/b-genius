(() => {
  const $ = (selector, root = document) => root.querySelector(selector);
  const app = $('#app');
  const dialog = $('#dialog');
  const PAGE = 50;
  const EMPTY = { q: '', status: '', interest: '', gender: '', from: '', to: '', read: '', mail: '', sort: 'newest' };

  const remember = (key, value) => { try { localStorage.setItem(key, value); } catch { /* private mode */ } };
  const recall = (key) => { try { return localStorage.getItem(key); } catch { return null; } };

  const state = {
    lang: recall('bgenius_admin_lang') === 'en' ? 'en' : 'ar',
    user: null, labels: null, view: 'inbox',
    filters: { ...EMPTY }, limit: PAGE, panel: window.innerWidth >= 1400, scroll: 0,
    data: null, item: null, users: [], failed: '',
  };
  let t = window.I18N[state.lang];

  /* ── Helpers ─────────────────────────────────── */

  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const ICONS = {
    inbox: '<path d="M3 13l3-8h12l3 8v6H3z"/><path d="M3 13h5l1.5 3h5L16 13h5"/>',
    users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6M16 4.8a3.5 3.5 0 010 6.4M18 14.5c2.200.8 3.500 2.800 3.500 5.500"/>',
    account: '<circle cx="12" cy="8" r="4"/><path d="M4.500 20.500c0-4 3.300-6.500 7.500-6.500s7.500 2.500 7.500 6.500"/>',
    globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18"/>',
    out: '<path d="M10 4H5v16h5M14 8l4 4-4 4M18 12H9"/>',
    search: '<circle cx="11" cy="11" r="6.500"/><path d="M16 16l4.500 4.500"/>',
    filter: '<path d="M4 7h16M7 12h10M10 17h4"/>',
    down: '<path d="M12 4v11M7.500 11l4.500 4.500 4.500-4.500M4 20h16"/>',
    chat: '<path d="M4 20l1.300-4A8 8 0 1112 20a8 8 0 01-3.800-1z"/>',
    phone: '<path d="M5 4h4l1.500 4.500L8.300 10a12 12 0 005.700 5.700l1.500-2.200L20 15v4c0 1-1 1.500-2 1.500C10.500 20 4 13.500 3.500 6 3.500 5 4 4 5 4z"/>',
    mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3.500 7l8.500 6 8.500-6"/>',
    x: '<path d="M7 7l10 10M17 7L7 17"/>',
    prev: '<path class="flip" d="M15 5l-7 7 7 7"/>',
    next: '<path class="flip" d="M9 5l7 7-7 7"/>',
    copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15H4V4h11v1"/>',
    trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
    file: '<path d="M6 3h8l4 4v14H6zM14 3v4h4M9 12h6M9 16h6"/>',
  };
  const icon = (name) => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${ICONS[name]}</svg>`;
  const label = (group, key) => state.labels?.[group]?.[key]?.[state.lang] || key;
  const errorText = (error) => t.err[error.code] || t.err.error;

  // Latin digits everywhere, so dates and phone numbers read the same way.
  const locale = () => (state.lang === 'ar' ? 'ar-KW-u-nu-latn-ca-gregory' : 'en-GB');
  const inKuwait = (options) => (iso) => new Intl.DateTimeFormat(locale(), { timeZone: 'Asia/Kuwait', ...options }).format(new Date(iso));
  const fmtTime = (iso) => inKuwait({ hour: 'numeric', minute: '2-digit', hour12: true })(iso);
  const fmtFull = (iso) => inKuwait({ day: 'numeric', month: 'long', year: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true })(iso);
  const dayKey = (iso) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kuwait' }).format(new Date(iso));
  function fmtDay(iso) {
    if (dayKey(iso) === dayKey(Date.now())) return t.today;
    if (dayKey(iso) === dayKey(Date.now() - 864e5)) return t.yesterday;
    return inKuwait({ weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })(iso);
  }
  function ageOf(dob) {
    const [y, m, d] = String(dob).split('-').map(Number);
    if (!y) return null;
    const now = new Date();
    return now.getFullYear() - y - (now.getMonth() + 1 < m || (now.getMonth() + 1 === m && now.getDate() < d) ? 1 : 0);
  }
  function waNumber(phone) {
    let digits = String(phone).replace(/[٠-٩]/g, (c) => '٠١٢٣٤٥٦٧٨٩'.indexOf(c)).replace(/\D/g, '').replace(/^00/, '');
    if (digits.length === 8) digits = `965${digits}`; // local Kuwaiti number
    return digits;
  }

  function toast(text, bad) {
    const el = document.createElement('div');
    el.className = `toast${bad ? ' bad-t' : ''}`;
    el.textContent = text;
    $('#toasts').append(el);
    setTimeout(() => el.remove(), bad ? 6000 : 3000);
  }

  async function request(method, url, body) {
    let response;
    try {
      response = await fetch(`/api/admin${url}`, {
        method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body && JSON.stringify(body),
      });
    } catch { throw Object.assign(new Error('network'), { code: 'network' }); }
    if (response.ok) return response;
    const info = await response.json().catch(() => ({}));
    if (response.status === 401 && info.code === 'unauthorized' && state.user) {
      state.user = null;
      state.data = null;
      if (dialog.open) dialog.close();
      gate('login', { error: t.err.unauthorized });
    }
    throw Object.assign(new Error(info.code), { code: info.code || 'error' });
  }
  const api = async (method, url, body) => (await request(method, url, body)).json();

  const passwordField = (name, text, auto, hint = '') => `
    <div class="field"><label for="f-${name}">${text}</label>
      <div class="pass" dir="ltr"><input class="input" id="f-${name}" name="${name}" type="password" dir="ltr" autocomplete="${auto}">
      <button type="button" data-act="peek">${t.show}</button></div>${hint && `<small>${hint}</small>`}</div>`;

  // Runs a submit handler with the button locked and errors shown in the form.
  function onSubmit(form, handler) {
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      const button = $('[type=submit]', form);
      const error = $('.form-error', form);
      error.textContent = '';
      button.disabled = true;
      try { await handler(Object.fromEntries(new FormData(form))); } catch (e) { error.textContent = errorText(e); }
      button.disabled = false;
    });
  }

  function setLang(lang) {
    state.lang = lang;
    t = window.I18N[lang];
    remember('bgenius_admin_lang', lang);
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
    setTitle();
  }
  function setTitle() {
    const n = state.user && state.data?.unread;
    document.title = `${n ? `(${n}) ` : ''}${t.app} | BGenius Center`;
  }

  /* ── Sign in, forgot, reset ──────────────────── */

  let gateMode = 'login';
  let resetToken = '';

  function gate(mode, { error = '', ok = '' } = {}) {
    gateMode = mode;
    setTitle();
    const views = {
      login: `<h1>${t.login}</h1><p>${t.loginSub}</p>${ok && `<p class="form-ok">${ok}</p>`}
        <div class="field"><label for="f-login">${t.loginField}</label><input class="input" id="f-login" name="login" dir="ltr" autocomplete="username" autocapitalize="none" spellcheck="false" required></div>
        ${passwordField('password', t.password, 'current-password')}
        <p class="form-error" role="alert">${error}</p>
        <button class="btn primary wide" type="submit">${t.signIn}</button>
        <button class="link" type="button" data-act="gate-forgot">${t.forgot}</button>`,
      forgot: ok ? `<h1>${t.forgotTitle}</h1><p class="form-ok" role="status">${ok}</p><button class="link" type="button" data-act="gate-login">${t.back}</button>`
        : `<h1>${t.forgotTitle}</h1><p>${t.forgotSub}</p>
        <div class="field"><label for="f-login">${t.loginField}</label><input class="input" id="f-login" name="login" dir="ltr" autocomplete="username" autocapitalize="none" spellcheck="false" required></div>
        <p class="form-error" role="alert"></p>
        <button class="btn primary wide" type="submit">${t.sendLink}</button>
        <button class="link" type="button" data-act="gate-login">${t.back}</button>`,
      reset: `<h1>${t.resetTitle}</h1><p>${t.resetSub}</p>
        ${passwordField('password', t.newPassword, 'new-password')}
        <p class="form-error" role="alert"></p>
        <button class="btn primary wide" type="submit">${t.savePassword}</button>
        <button class="link" type="button" data-act="gate-login">${t.back}</button>`,
    };
    app.innerHTML = `<div class="gate"><div class="gate-brand"><img class="mark" src="/images/sign-white-sm.png" alt=""><img class="logo" src="/images/logo-white-sm.png" alt="BGenius Center"><p>Act to Impact</p></div>
      <div class="gate-form"><button class="link lang" data-act="lang">${t.otherLang}</button><form novalidate>${views[mode]}</form></div></div>`;
    const form = $('form', app);
    $('input', form)?.focus();
    onSubmit(form, async (values) => {
      if (mode === 'login') {
        enter(await api('POST', '/login', values));
      } else if (mode === 'forgot') {
        await api('POST', '/forgot', values);
        gate('forgot', { ok: t.forgotDone });
      } else {
        await api('POST', '/reset', { token: resetToken, password: values.password });
        resetToken = '';
        gate('login', { ok: t.resetDone });
      }
    });
  }

  function enter({ user, labels }) {
    state.user = user;
    state.labels = labels;
    shell();
  }

  /* ── Shell and pages ─────────────────────────── */

  // Every page has its own address, so Back, refresh and shared links work.
  const go = (hash) => { if (location.hash === hash) route(); else location.hash = hash; };

  function shell() {
    const nav = (view, name) => `<a class="nav" href="#${view === 'inbox' ? 'requests' : view}" data-view="${view}" title="${t[name]}">${icon(view)}<span class="t">${t[name]}</span>${view === 'inbox' ? '<span class="n" id="unread" hidden></span>' : ''}</a>`;
    app.innerHTML = `<div class="shell">
      <nav class="side" aria-label="${t.app}"><a class="home" href="#requests" tabindex="-1"><img class="logo" src="/images/logo-white-sm.png" alt="BGenius Center"><img class="logo-mark" src="/images/sign-white-sm.png" alt=""></a>
        ${nav('inbox', 'inbox')}${state.user.role === 'admin' ? nav('users', 'users') : ''}${nav('account', 'account')}
        <button class="nav push" data-act="lang" title="${t.otherLang}">${icon('globe')}<span class="t">${t.otherLang}</span></button>
        <button class="nav" data-act="logout" title="${t.logout}">${icon('out')}<span class="t">${t.logout}</span></button>
        <div class="who"><b>${esc(state.user.name)}</b>${t[state.user.role]}</div></nav>
      <main id="main" tabindex="-1"></main></div>`;
    paintUnread();
    route();
  }

  function route() {
    keepNotes();
    if (state.view === 'inbox' && $('#list')) state.scroll = $('#main').scrollTop;
    const id = location.hash.match(/^#request=([\w-]+)$/)?.[1];
    if (id) state.view = 'request';
    else if (location.hash === '#users' && state.user.role === 'admin') state.view = 'users';
    else if (location.hash === '#account') state.view = 'account';
    else state.view = 'inbox';
    const section = state.view === 'request' ? 'inbox' : state.view;
    document.querySelectorAll('.nav[data-view]').forEach((el) => {
      if (el.dataset.view === section) el.setAttribute('aria-current', 'page'); else el.removeAttribute('aria-current');
    });
    $('#main').scrollTop = 0;
    if (id) showRequest(id);
    else ({ inbox: showInbox, users: showUsers, account: showAccount })[state.view]();
  }

  function paintUnread() {
    const n = state.data?.unread || 0;
    const el = $('#unread');
    if (el) { el.hidden = !n; el.textContent = n; }
    setTitle();
  }

  /* ── Requests page ───────────────────────────── */

  const params = (extra = {}) => new URLSearchParams(Object.entries({ ...state.filters, ...extra }).filter(([, v]) => v !== ''));
  const PANEL_KEYS = ['interest', 'gender', 'from', 'to', 'read', 'mail'];
  const activeFilters = () => PANEL_KEYS.filter((k) => state.filters[k]);
  const joinInterests = (r) => (r.interests || []).map((i) => label('interest', i));

  function showInbox() {
    const f = state.filters;
    const options = (entries, value) => entries.map(([v, text]) => `<option value="${esc(v)}" ${v === value ? 'selected' : ''}>${esc(text)}</option>`).join('');
    const fromLabels = (group) => [['', t.all], ...Object.keys(state.labels[group]).map((k) => [k, label(group, k)])];
    const select = (name, text, entries, cls = '') => `<div class="field ${cls}"><label for="x-${name}">${text}</label><select class="input" id="x-${name}" data-filter="${name}">${options(entries, f[name])}</select></div>`;
    $('#main').innerHTML = `<div class="page requests">
      <header class="page-head"><h1>${t.inbox}</h1><div class="menu-wrap"><button class="btn line" data-act="menu" aria-haspopup="true" aria-expanded="false" id="menu-btn">${icon('down')}${t.export}</button>
        <div class="menu" id="menu" hidden><p id="export-note"></p><button data-act="export" data-type="xlsx">${icon('file')}${t.excel}</button><button data-act="export" data-type="pdf">${icon('file')}${t.pdf}</button></div></div></header>
      <section class="board">
        <div class="tabs" id="tabs"></div>
        <div class="tools"><div class="search">${icon('search')}<input class="input" type="search" id="q" value="${esc(f.q)}" placeholder="${t.search}" aria-label="${t.search}"></div>
          <button class="btn line filter" data-act="panel" id="panel-btn" aria-expanded="${state.panel}" aria-controls="panel">${icon('filter')}<span>${t.filters}</span><span class="n" id="filter-n" hidden></span></button></div>
        <div class="panel" id="panel" ${state.panel ? '' : 'hidden'}>
          ${select('interest', t.interest, fromLabels('interest'), 'wide')}
          ${select('gender', t.gender, fromLabels('gender'))}
          <div class="field"><label for="x-from">${t.from}</label><input class="input" type="date" id="x-from" data-filter="from" data-empty="${t.anyDate}" value="${f.from}" max="${f.to}"></div>
          <div class="field"><label for="x-to">${t.to}</label><input class="input" type="date" id="x-to" data-filter="to" data-empty="${t.anyDate}" value="${f.to}" min="${f.from}"></div>
          ${select('read', t.reading, [['', t.all], ['unread', t.unreadOnly]])}
          ${select('mail', t.mail, [['', t.all], ['failed', t.mailFailed]])}
          ${select('sort', t.sort, [['newest', t.newest], ['oldest', t.oldest], ['name', t.byName]])}</div>
        <div class="active" id="active" hidden></div>
        <div class="cols" aria-hidden="true"><span></span><span>${t.name}</span><span>${t.interest}</span><span>${t.phone}</span><span>${t.received}</span><span>${t.status}</span><span></span></div>
        <div id="list" aria-busy="true"></div>
      </section></div>`;
    if (state.data) {
      paintList();
      $('#main').scrollTop = state.scroll;
    } else {
      $('#list').innerHTML = '<div class="ghost"></div>'.repeat(6);
    }
    load();
  }

  let loadNo = 0;
  let edits = 0;
  async function load({ quiet = false } = {}) {
    loadNo += 1;
    const mine = loadNo;
    const editsBefore = edits;
    try {
      const data = await api('GET', `/requests?${params({ limit: state.limit })}`);
      if (mine !== loadNo || !state.user) return; // a newer search already ran
      if (edits !== editsBefore) return load({ quiet }); // this answer may predate an edit
      if (quiet && state.data && data.unread > state.data.unread) toast(t.newArrived);
      state.data = data;
      state.failed = '';
    } catch (error) {
      if (!state.user || mine !== loadNo || quiet) return;
      state.failed = errorText(error);
    }
    paintUnread();
    if (state.view === 'inbox') paintList();
    if (state.view === 'request') paintPager();
  }

  function paintList() {
    const list = $('#list');
    if (!list) return;
    list.removeAttribute('aria-busy');
    const { counts = {}, items = [], total = 0 } = state.data || {};
    $('#tabs').innerHTML = [['', t.all], ...Object.keys(state.labels.status).map((k) => [k, label('status', k)])]
      .map(([k, text]) => `<button class="tab" data-act="tab" data-status="${k}" aria-pressed="${state.filters.status === k}">${text}<span>${counts[k || 'all'] ?? 0}</span></button>`).join('');
    $('#export-note').textContent = t.exportNote(total);

    const keys = activeFilters();
    $('#filter-n').hidden = !keys.length;
    $('#filter-n').textContent = keys.length;
    const shown = { interest: (v) => label('interest', v), gender: (v) => label('gender', v), from: (v) => `${t.from} ${v}`, to: (v) => `${t.to} ${v}`, read: () => t.unreadOnly, mail: () => `${t.mail}: ${t.mailFailed}` };
    $('#active').hidden = !keys.length;
    $('#active').innerHTML = keys.map((k) => `<button class="pill" data-act="unfilter" data-key="${k}" aria-label="${t.removeFilter}: ${esc(shown[k](state.filters[k]))}">${esc(shown[k](state.filters[k]))}${icon('x')}</button>`).join('') + `<button class="link" data-act="clear">${t.clear}</button>`;

    if (state.failed) {
      list.innerHTML = `<div class="blank"><h2>${state.failed}</h2><button class="btn line" data-act="reload">${t.retry}</button></div>`;
      return;
    }
    if (!items.length) {
      const filtered = keys.length || state.filters.q || state.filters.status;
      list.innerHTML = `<div class="blank"><img src="/images/sign-orange-sm.png" alt=""><h2>${filtered ? t.noMatch : t.empty}</h2><p>${filtered ? t.noMatchSub : t.emptySub}</p>${filtered ? `<button class="btn line" data-act="clear">${t.clear}</button>` : ''}</div>`;
      return;
    }
    let day = '';
    list.innerHTML = items.map((r) => {
      const thisDay = state.filters.sort === 'name' ? '' : dayKey(r.createdAt);
      const head = thisDay !== day ? `<h2 class="day">${fmtDay(r.createdAt)}</h2>` : '';
      day = thisDay;
      const age = ageOf(r.dob);
      const about = [age !== null && `${age} ${t.years}`, label('gender', r.gender), r.nationality].filter(Boolean);
      const mailBad = r.mail?.customer === 'failed' || r.mail?.admin === 'failed';
      const when = state.filters.sort === 'name' ? inKuwait({ day: 'numeric', month: 'short', year: 'numeric' })(r.createdAt) : fmtTime(r.createdAt);
      return `${head}<article class="item ${r.read ? '' : 'unread'}">
        <span class="dot" ${r.read ? '' : `title="${t.unread}"`}></span>
        <div class="c-name"><a class="nm" href="#request=${r.id}"><bdi>${esc(r.fullname)}</bdi></a><p>${about.map((m) => `<bdi>${esc(m)}</bdi>`).join(' · ')}</p>${mailBad ? `<p class="warn">${t.mailNotSent}</p>` : ''}</div>
        <p class="c-int">${esc(joinInterests(r).join(state.lang === 'ar' ? '، ' : ', '))}</p>
        <span class="c-tel ltr">${esc(r.contact_no)}</span>
        <time class="c-time">${when}</time>
        <span class="c-st"><span class="chip s-${r.status}">${label('status', r.status)}</span></span>
        <span class="c-act"><a class="ico" href="https://wa.me/${waNumber(r.contact_no)}" target="_blank" rel="noopener" title="${t.whatsapp}" aria-label="${t.whatsapp}: ${esc(r.fullname)}">${icon('chat')}</a><a class="ico" href="tel:${telNumber(r.contact_no)}" title="${t.call}" aria-label="${t.call}: ${esc(r.fullname)}">${icon('phone')}</a></span></article>`;
    }).join('') + (total > items.length ? `<div class="more"><button class="btn line" data-act="more">${t.more}</button></div>` : '');
  }

  // The two dates limit each other, so the range can't be reversed.
  function limitDates() {
    $('#x-from').max = state.filters.to;
    $('#x-to').min = state.filters.from;
  }

  function refilter() {
    state.limit = PAGE;
    state.scroll = 0;
    load();
  }

  /* ── One request ─────────────────────────────── */

  const telNumber = (phone) => esc(String(phone).replace(/[^\d+]/g, ''));

  async function showRequest(id) {
    state.item = state.data?.items.find((r) => r.id === id) || (state.item?.id === id ? state.item : null);
    if (!state.item) {
      $('#main').innerHTML = `<div class="page"><div class="ghost tall"></div></div>`;
      let error = '';
      try { state.item = (await api('GET', `/requests?id=${id}`)).items[0] || null; } catch (e) { error = errorText(e); }
      if (!state.user || state.view !== 'request' || location.hash !== `#request=${id}`) return;
      if (!state.item) {
        $('#main').innerHTML = `<div class="page"><div class="blank"><h2>${error || t.err.not_found}</h2><a class="btn line" href="#requests">${t.close}</a></div></div>`;
        return;
      }
    }
    paintRequest();
    if (!state.data) load();
    if (!state.item.read) patch(id, { read: true }).catch(() => {});
  }

  function apply(saved) {
    const index = state.data ? state.data.items.findIndex((r) => r.id === saved.id) : -1;
    if (index >= 0) state.data.items[index] = saved;
    if (state.item?.id === saved.id) state.item = saved;
  }

  async function patch(id, change) {
    const before = state.item?.id === id ? state.item : null;
    const saved = await api('PATCH', `/requests/${id}`, change);
    edits += 1;
    if (before && state.data) {
      if (before.read !== saved.read) state.data.unread += saved.read ? -1 : 1;
      if (before.status !== saved.status) {
        state.data.counts[before.status] -= 1;
        state.data.counts[saved.status] += 1;
      }
    }
    apply(saved);
    paintUnread();
    return saved;
  }

  function paintPager() {
    const box = $('#pager');
    if (!box) return;
    const items = state.data?.items || [];
    const at = items.findIndex((r) => r.id === state.item?.id);
    if (at < 0) { box.innerHTML = ''; return; }
    const step = (to, name, text) => (items[to] ? `<a class="ico" href="#request=${items[to].id}" title="${text}" aria-label="${text}">${icon(name)}</a>` : `<span class="ico off">${icon(name)}</span>`);
    box.innerHTML = `${step(at - 1, 'prev', t.prev)}<span>${t.position(at + 1, state.data.total)}</span>${step(at + 1, 'next', t.next)}`;
  }

  function paintRequest() {
    const r = state.item;
    const age = ageOf(r.dob);
    const fact = (name, value, cls = '') => `<div class="${cls}"><dt>${name}</dt><dd>${value}</dd></div>`;
    const ltr = (v) => `<span class="ltr">${esc(v)}</span>`;
    const copy = (v) => `<span class="copy">${ltr(v)}<button type="button" class="ico sm" data-act="copy" data-value="${esc(v)}" title="${t.copy}" aria-label="${t.copy}">${icon('copy')}</button></span>`;
    const mailRow = (name, key) => `<div><span>${name}</span><span class="${{ sent: 'ok', failed: 'bad' }[r.mail?.[key]] || 'muted'}">${t[`mail_${r.mail?.[key] || 'none'}`]}</span></div>`;
    $('#main').innerHTML = `<div class="page one">
      <div class="bar"><a class="btn quiet back" href="#requests">${icon('prev')}${t.close}</a><div class="pager" id="pager"></div></div>
      <header class="one-head"><h1><bdi>${esc(r.fullname)}</bdi></h1><p>${fmtFull(r.createdAt)}</p></header>
      <div class="cols2">
        <div class="a-side">
          <section class="card"><h2>${t.status}</h2><div class="seg" role="group" aria-label="${t.status}">${Object.keys(state.labels.status).map((k) => `<button class="s-${k}" data-act="status" data-status="${k}" aria-pressed="${r.status === k}">${label('status', k)}</button>`).join('')}</div></section>
          <section class="card contact"><h2>${t.contact}</h2><div class="actions">
            <a class="btn primary" target="_blank" rel="noopener" href="https://wa.me/${waNumber(r.contact_no)}">${icon('chat')}${t.whatsapp}</a>
            <a class="btn line" href="tel:${telNumber(r.contact_no)}">${icon('phone')}${t.call}</a>
            <a class="btn line" href="mailto:${esc(encodeURIComponent(r.email).replace('%40', '@'))}">${icon('mail')}${t.email}</a></div></section>
        </div>
        <div class="a-main">
          <section class="card"><h2>${t.details}</h2><dl class="facts">
            ${fact(t.phone, copy(r.contact_no))}${fact(t.emailField, copy(r.email))}
            ${fact(t.dob, ltr(r.dob))}${fact(t.age, age === null ? '—' : `${age} ${t.years}`)}
            ${fact(t.gender, esc(label('gender', r.gender)))}${fact(t.nationality, `<bdi>${esc(r.nationality)}</bdi>`)}
            ${fact(t.formLang, { ar: t.arabic, en: t.english }[r.lang] || '—')}${fact(t.terms, r.terms ? t.accepted : t.notAccepted)}
            ${fact(t.interest, `<div class="tags">${joinInterests(r).map((i) => `<span>${esc(i)}</span>`).join('')}</div>`, 'full')}</dl></section>
          <section class="card"><h2>${t.message}</h2>${r.message ? `<p class="msg" dir="auto">${esc(r.message)}</p>` : `<p class="muted">${t.noMessage}</p>`}</section>
          <section class="card"><form class="notes" id="notes"><h2><label for="f-notes">${t.notes}</label></h2><textarea class="input" id="f-notes" name="notes" dir="auto" maxlength="5000" placeholder="${t.notesPh}">${esc(r.notes)}</textarea>
            <p class="form-error" role="alert"></p><div class="row"><button class="btn line" type="submit">${t.saveNotes}</button><span class="muted" id="updated"></span></div></form></section>
        </div>
        <div class="a-end">
          <section class="card mails"><h2>${t.mail}</h2>${mailRow(t.mailCustomer, 'customer')}${mailRow(t.mailAdmin, 'admin')}<button class="btn line" data-act="resend">${t.resend}</button></section>
          <div class="foot"><button class="btn quiet" data-act="export" data-type="pdf" data-one="1">${icon('file')}${t.printOne}</button><button class="btn quiet" data-act="unread">${icon('mail')}${t.markUnread}</button>
            ${state.user.role === 'admin' ? `<button class="btn quiet del" data-act="delete">${icon('trash')}${t.del}</button>` : ''}</div>
        </div></div></div>`;
    paintPager();
    paintStatus();
    onSubmit($('#notes'), async ({ notes }) => { await patch(r.id, { notes }); paintStatus(); toast(t.saved); });
  }

  // Leaving with unsaved notes saves them instead of losing them.
  function keepNotes() {
    const field = $('#f-notes');
    if (!field || !state.item || field.value === (state.item.notes || '')) return;
    patch(state.item.id, { notes: field.value }).then(() => toast(t.notesKept), (error) => { if (state.user) toast(errorText(error), true); });
  }

  // Updates only what an edit changes, so half-written notes stay put.
  function paintStatus(status = state.item?.status) {
    document.querySelectorAll('.seg button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.status === status)));
    const r = state.item;
    if ($('#updated')) $('#updated').textContent = r.updatedAt ? t.updated(r.updatedBy, fmtFull(r.updatedAt)) : '';
  }

  async function download(type, one) {
    toast(t.exporting);
    const query = one ? new URLSearchParams({ id: state.item.id }) : params();
    query.set('lang', state.lang);
    const response = await request('GET', `/export.${type}?${query}`);
    const url = URL.createObjectURL(await response.blob());
    const link = document.createElement('a');
    link.href = url;
    link.download = (response.headers.get('Content-Disposition') || '').match(/filename="([^"]+)"/)?.[1] || `requests.${type}`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
    toast(t.exported);
  }

  /* ── Users and account ───────────────────────── */

  async function showUsers() {
    const main = $('#main');
    try { state.users = await api('GET', '/users'); } catch (error) {
      if (state.user) main.innerHTML = `<div class="blank"><h2>${errorText(error)}</h2></div>`;
      return;
    }
    if (state.view !== 'users') return;
    main.innerHTML = `<div class="page"><div class="page-in"><header class="page-head"><div><h1>${t.users}</h1><p class="muted">${t.usersSub}</p></div><button class="btn primary" data-act="user-add">${t.addUser}</button></header>
      <div class="ulist">${state.users.map((u) => `<div class="urow"><div><b><bdi>${esc(u.name)}</bdi></b>${u.id === state.user.id ? ` <span class="muted">(${t.you})</span>` : ''}<div class="sub"><span class="ltr">${esc(u.username)}</span> · <span class="ltr">${esc(u.email)}</span></div></div>
        <span><span class="chip ${!u.active ? 's-closed' : u.role === 'admin' ? 's-contacted' : 's-enrolled'}">${u.active ? t[u.role] : t.inactive}</span></span>
        <div class="sub">${t.lastLogin}: ${u.lastLoginAt ? fmtFull(u.lastLoginAt) : t.never}</div>
        <div><button class="btn line" data-act="user-edit" data-id="${u.id}">${t.edit}</button></div></div>`).join('')}</div></div></div>`;
  }

  function openDialog(html) {
    dialog.innerHTML = `<form novalidate>${html}</form>`;
    dialog.showModal();
    return $('form', dialog);
  }

  function confirmDelete(title, text, run) {
    const form = openDialog(`<h2>${title}</h2><p>${esc(text)}</p><p class="form-error" role="alert"></p><div class="end"><button class="btn line" type="button" data-act="dismiss" autofocus>${t.cancel}</button><button class="btn danger" type="submit">${t.del}</button></div>`);
    onSubmit(form, async () => { await run(); dialog.close(); toast(t.deleted); });
  }

  function editUser(user) {
    const field = (name, text, value, extra = '', hint = '') => `<div class="field"><label for="f-${name}">${text}</label><input class="input" id="f-${name}" name="${name}" value="${esc(value)}" ${extra}>${hint && `<small>${hint}</small>`}</div>`;
    const form = openDialog(`<h2>${user ? t.editUser : t.addUser}</h2>
      ${field('name', t.name, user?.name, 'dir="auto" autocomplete="off"')}
      ${field('username', t.username, user?.username, 'dir="ltr" autocomplete="off" autocapitalize="none" spellcheck="false"', t.usernameHint)}
      ${field('email', t.emailField, user?.email, 'type="email" dir="ltr" autocomplete="off"')}
      ${passwordField('password', user ? t.newPassword : t.password, 'new-password', user ? t.passKeep : t.passHint)}
      <div class="field"><label for="f-role">${t.role}</label><select class="input" id="f-role" name="role"><option value="staff">${t.staff}</option><option value="admin" ${user?.role === 'admin' ? 'selected' : ''}>${t.admin}</option></select><small>${t.adminHint}</small></div>
      ${user ? `<label class="check"><input type="checkbox" name="active" ${user.active ? 'checked' : ''}>${t.active}</label>` : ''}
      <p class="form-error" role="alert"></p>
      <div class="end">${user && user.id !== state.user.id ? `<button class="btn quiet del" type="button" data-act="user-delete" data-id="${user.id}">${t.del}</button>` : ''}<button class="btn line" type="button" data-act="dismiss">${t.cancel}</button><button class="btn primary" type="submit">${user ? t.save : t.create}</button></div>`);
    onSubmit(form, async (values) => {
      const body = { ...values, active: user ? values.active === 'on' : true };
      const saved = await api(user ? 'PUT' : 'POST', user ? `/users/${user.id}` : '/users', body);
      dialog.close();
      toast(t.saved);
      if (saved.id === state.user.id) {
        state.user = saved;
        shell();
      } else showUsers();
    });
  }

  function showAccount() {
    $('#main').innerHTML = `<div class="page"><div class="page-in"><header class="page-head"><div><h1>${t.account}</h1><p class="muted">${t.accountSub}</p></div></header>
      <dl class="card facts"><div><dt>${t.name}</dt><dd><bdi>${esc(state.user.name)}</bdi></dd></div><div><dt>${t.role}</dt><dd>${t[state.user.role]}</dd></div><div><dt>${t.username}</dt><dd><span class="ltr">${esc(state.user.username)}</span></dd></div><div><dt>${t.emailField}</dt><dd><span class="ltr">${esc(state.user.email)}</span></dd></div></dl>
      <form class="card narrow" novalidate><h2>${t.changePassword}</h2>${passwordField('current', t.current, 'current-password')}${passwordField('password', t.newPassword, 'new-password', t.passHint)}<p class="form-error" role="alert"></p><div><button class="btn primary" type="submit">${t.savePassword}</button></div></form></div></div>`;
    const form = $('#main form');
    onSubmit(form, async (values) => { await api('PUT', '/me/password', values); form.reset(); toast(t.passwordChanged); });
  }

  /* ── Events ──────────────────────────────────── */

  const actions = {
    lang() {
      setLang(state.lang === 'ar' ? 'en' : 'ar');
      if (state.user) shell(); else gate(gateMode);
    },
    peek(el) {
      const input = el.previousElementSibling;
      const show = input.type === 'password';
      input.type = show ? 'text' : 'password';
      el.textContent = show ? t.hide : t.show;
    },
    'gate-login': () => gate('login'),
    'gate-forgot': () => gate('forgot'),
    async logout() {
      keepNotes();
      await api('POST', '/logout', {});
      Object.assign(state, { user: null, data: null, item: null, filters: { ...EMPTY }, scroll: 0 });
      history.replaceState(null, '', location.pathname);
      gate('login');
    },
    menu() { toggleMenu($('#menu').hidden); },
    panel(el) { state.panel = !state.panel; $('#panel').hidden = !state.panel; el.setAttribute('aria-expanded', state.panel); },
    clear() { state.filters = { ...EMPTY }; state.limit = PAGE; showInbox(); },
    unfilter(el) { state.filters[el.dataset.key] = ''; $(`#x-${el.dataset.key}`).value = ''; limitDates(); refilter(); },
    async copy(el) { await navigator.clipboard.writeText(el.dataset.value); toast(t.copied); },
    tab(el) { state.filters.status = el.dataset.status; refilter(); },
    more() { state.limit += PAGE; load(); },
    reload: () => load(),
    async status(el) {
      paintStatus(el.dataset.status); // respond at once; the finally puts back the real value if saving fails
      try { await patch(state.item.id, { status: el.dataset.status }); } finally { paintStatus(); }
    },
    async unread() { await patch(state.item.id, { read: false }); go('#requests'); },
    async resend(el) {
      el.disabled = true;
      try {
        const saved = await api('POST', `/requests/${state.item.id}/resend`, {});
        edits += 1;
        apply(saved);
        keepNotes();
        paintRequest();
        const good = saved.mail.customer === 'sent';
        toast(good ? t.resent : t.resendFailed, !good);
      } finally { el.disabled = false; }
    },
    async export(el) { toggleMenu(false); el.disabled = true; try { await download(el.dataset.type, el.dataset.one); } finally { el.disabled = false; } },
    delete() {
      const r = state.item;
      confirmDelete(t.delTitle, t.delText(r.fullname), async () => {
        await api('DELETE', `/requests/${r.id}`);
        edits += 1;
        state.item = null;
        state.data = null;
        go('#requests');
      });
    },
    dismiss: () => dialog.close(),
    'user-add': () => editUser(null),
    'user-edit': (el) => editUser(state.users.find((u) => u.id === el.dataset.id)),
    'user-delete'(el) {
      const user = state.users.find((u) => u.id === el.dataset.id);
      dialog.close();
      confirmDelete(t.delUserTitle, t.delUserText(user.name), async () => { await api('DELETE', `/users/${user.id}`); showUsers(); });
    },
  };

  function toggleMenu(show) {
    const menu = $('#menu');
    if (!menu) return;
    menu.hidden = !show;
    $('#menu-btn').setAttribute('aria-expanded', show);
  }

  document.addEventListener('click', async (event) => {
    if (!event.target.closest('.menu-wrap')) toggleMenu(false);
    const el = event.target.closest('[data-act]');
    if (!el) return;
    try { await actions[el.dataset.act](el); } catch (error) { if (state.user) toast(errorText(error), true); }
  });

  let typing;
  document.addEventListener('input', (event) => {
    if (event.target.id !== 'q') return;
    clearTimeout(typing);
    typing = setTimeout(() => { state.filters.q = event.target.value.trim(); refilter(); }, 250);
  });
  document.addEventListener('change', (event) => {
    const name = event.target.dataset?.filter;
    if (name) { state.filters[name] = event.target.value; limitDates(); refilter(); }
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') toggleMenu(false);
  });
  window.addEventListener('hashchange', () => {
    if (openReset()) return;
    if (state.user) { if (dialog.open) dialog.close(); route(); }
  });

  // Pick up new requests without a refresh.
  setInterval(() => { if (state.user && !document.hidden) load({ quiet: true }); }, 30000);

  /* ── Start ───────────────────────────────────── */

  // Password links from email: #reset=<token>
  function openReset() {
    const token = location.hash.match(/^#reset=([a-f0-9]{64})$/)?.[1];
    if (!token) return false;
    resetToken = token;
    state.user = null;
    history.replaceState(null, '', location.pathname);
    gate('reset');
    return true;
  }

  setLang(state.lang);
  if (!openReset()) api('GET', '/me').then(enter, () => gate('login'));
})();
