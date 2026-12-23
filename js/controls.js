/* BGenius dropdowns and date pickers, shared by the landing page and the dashboard.
   Every <select> and <input type="date"> gets a branded button and panel, including ones added later.
   The original field stays in the page and keeps the value, so forms read and set it as usual.
   Browsers without the Popover API keep their built-in controls.

   Date field options: data-picker="birth" opens on the year list; data-empty is the text shown with no date. */
(() => {
  'use strict';
  if (!('popover' in HTMLElement.prototype)) return;

  const TEXT = {
    ar: { choose: 'اختر التاريخ', today: 'اليوم', clear: 'مسح', prev: 'السابق', next: 'التالي', close: 'إغلاق', year: 'اختر السنة', month: 'اختر الشهر' },
    en: { choose: 'Choose a date', today: 'Today', clear: 'Clear', prev: 'Previous', next: 'Next', close: 'Close', year: 'Choose a year', month: 'Choose a month' },
  };
  const ICON = {
    down: '<path d="M6 9.5l6 6 6-6"/>',
    date: '<rect x="4" y="5.5" width="16" height="14.5" rx="3"/><path d="M4 10.5h16M8.5 3v4M15.5 3v4"/>',
    prev: '<path class="bgc-flip" d="M15 5l-7 7 7 7"/>',
    next: '<path class="bgc-flip" d="M9 5l7 7-7 7"/>',
    check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
    close: '<path d="M7 7l10 10M17 7L7 17"/>',
  };
  const icon = (name) => `<svg class="bgc-i" viewBox="0 0 24 24" aria-hidden="true">${ICON[name]}</svg>`;
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const lang = () => (document.documentElement.lang === 'ar' ? 'ar' : 'en');
  const text = () => TEXT[lang()];
  const isRtl = (el) => getComputedStyle(el).direction === 'rtl';
  const isSheet = () => matchMedia('(max-width: 560px)').matches; // CSS turns the panel into a bottom sheet

  const controls = new Set();
  let count = 0;

  /* ── Shared shell: button + panel around the original field ── */

  function build(native, type) {
    count += 1;
    const wrap = document.createElement('div');
    wrap.className = 'bgc';
    const button = document.createElement('button');
    button.type = 'button';
    button.id = `bgc-${count}`;
    button.className = `${native.className} bgc-btn`;
    button.innerHTML = `<span class="bgc-value"></span>${icon(type === 'date' ? 'date' : 'down')}`;
    button.setAttribute('aria-haspopup', type === 'date' ? 'dialog' : 'listbox');
    button.setAttribute('aria-expanded', 'false');
    const panel = document.createElement('div');
    panel.className = `bgc-pop bgc-${type}`;
    panel.popover = 'auto';

    const label = native.labels?.[0];
    if (label) {
      label.id ||= `bgc-label-${count}`;
      button.setAttribute('aria-labelledby', `${label.id} ${button.id}`);
      panel.setAttribute('aria-labelledby', label.id);
    }
    if (native.getAttribute('aria-describedby')) button.setAttribute('aria-describedby', native.getAttribute('aria-describedby'));

    native.replaceWith(wrap);
    wrap.append(native, button, panel);
    native.classList.add('bgc-native');
    native.tabIndex = -1;
    native.setAttribute('aria-hidden', 'true');
    native.addEventListener('focus', () => button.focus()); // clicking the label lands here

    const control = { native, button, panel, label, open: false };

    // field.value = '...' from other code must refresh the button too.
    const value = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(native), 'value');
    Object.defineProperty(native, 'value', {
      configurable: true,
      get: () => value.get.call(native),
      set: (v) => { value.set.call(native, v); control.sync(); },
    });
    control.pick = (v) => {
      const changed = native.value !== v;
      native.value = v;
      panel.hidePopover();
      button.focus();
      if (!changed) return;
      native.dispatchEvent(new Event('input', { bubbles: true }));
      native.dispatchEvent(new Event('change', { bubbles: true }));
    };
    control.show = () => {
      if (control.open) return;
      button.focus();
      control.fill();
      panel.showPopover();
      place(control);
      control.focus();
    };
    control.title = () => `<div class="bgc-title"><b>${esc(label?.textContent.trim() || '')}</b><button type="button" class="bgc-x" data-close aria-label="${text().close}">${icon('close')}</button></div>`;

    // Pressing the button closes an open panel before the click arrives, so remember how it was.
    let wasOpen = false;
    button.addEventListener('pointerdown', () => { wasOpen = control.open; });
    button.addEventListener('click', () => {
      if (wasOpen) panel.hidePopover(); else control.show();
      wasOpen = false;
    });
    button.addEventListener('keydown', (event) => {
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') { event.preventDefault(); control.show(); }
    });
    panel.addEventListener('beforetoggle', (event) => {
      control.open = event.newState === 'open';
      button.setAttribute('aria-expanded', String(control.open));
    });
    panel.addEventListener('click', (event) => { if (event.target.closest('[data-close]')) { panel.hidePopover(); button.focus(); } });
    controls.add(control);
    return control;
  }

  function place({ button, panel }) {
    panel.style.cssText = '';
    if (isSheet()) return;
    const b = button.getBoundingClientRect();
    panel.style.minWidth = `${b.width}px`;
    const width = panel.offsetWidth;
    const height = panel.offsetHeight;
    const below = innerHeight - b.bottom - 14;
    const above = b.top - 14;
    const up = height > below && above > below;
    panel.style.maxHeight = `${Math.max(up ? above : below, 200)}px`;
    const shown = Math.min(height, panel.offsetHeight);
    const top = up ? b.top - shown - 6 : b.bottom + 6;
    const left = isRtl(button) ? b.right - width : b.left;
    panel.style.top = `${Math.max(8, Math.min(top, innerHeight - shown - 8))}px`;
    panel.style.left = `${Math.max(8, Math.min(left, document.documentElement.clientWidth - width - 8))}px`;
  }

  /* ── Dropdown ────────────────────────────────────── */

  function select(native) {
    const control = build(native, 'list');
    const { button, panel } = control;
    panel.setAttribute('role', 'listbox');
    // In a required field the empty option is only the prompt, not a choice.
    const choices = () => [...native.options].filter((o) => !(native.required && o.value === ''));
    const items = () => [...panel.querySelectorAll('[role=option]')];

    control.sync = () => {
      const option = native.selectedOptions[0];
      button.firstElementChild.textContent = option ? option.textContent.trim() : '';
      button.classList.toggle('bgc-empty', native.required && !native.value);
      button.disabled = native.disabled;
    };
    control.fill = () => {
      panel.innerHTML = control.title() + choices().map((o) => `<div role="option" tabindex="-1" class="bgc-opt" data-value="${esc(o.value)}" aria-selected="${o.selected}"><span>${esc(o.textContent.trim())}</span>${icon('check')}</div>`).join('');
    };
    control.focus = () => (panel.querySelector('[aria-selected=true]') || items()[0])?.focus();

    panel.addEventListener('click', (event) => {
      const option = event.target.closest('[role=option]');
      if (option) control.pick(option.dataset.value);
    });
    let typed = '';
    let timer;
    panel.addEventListener('keydown', (event) => {
      const list = items();
      const at = list.indexOf(document.activeElement);
      if (at < 0) return;
      const to = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: list.length - 1 }[event.key];
      if (to !== undefined) {
        event.preventDefault();
        list[Math.max(0, Math.min(to, list.length - 1))].focus();
      } else if (event.key === 'Enter' || (event.key === ' ' && !typed)) {
        event.preventDefault();
        control.pick(list[at].dataset.value);
      } else if (event.key === 'Tab') {
        panel.hidePopover();
        button.focus();
      } else if (event.key.length === 1 && !event.ctrlKey && !event.metaKey) {
        event.preventDefault();
        clearTimeout(timer);
        timer = setTimeout(() => { typed = ''; }, 700);
        typed += event.key.toLowerCase();
        list.find((o) => o.textContent.trim().toLowerCase().startsWith(typed))?.focus();
      }
    });
    control.sync();
  }

  /* ── Date picker ─────────────────────────────────── */

  // Dates are handled as UTC midnight, so no time zone can shift the day.
  const utc = (y, m, d) => new Date(Date.UTC(y, m, d));
  const iso = (date) => date.toISOString().slice(0, 10);
  const parse = (v) => (/^\d{4}-\d\d-\d\d$/.test(v) ? new Date(`${v}T00:00:00Z`) : null);
  const now = () => { const d = new Date(); return utc(d.getFullYear(), d.getMonth(), d.getDate()); };
  const format = (options) => {
    const f = new Intl.DateTimeFormat(lang() === 'ar' ? 'ar-u-ca-gregory-nu-latn' : 'en-GB', { ...options, timeZone: 'UTC' });
    return (date) => f.format(date);
  };
  function addMonths(date, n) {
    const y = date.getUTCFullYear();
    const m = date.getUTCMonth() + n;
    return utc(y, m, Math.min(date.getUTCDate(), utc(y, m + 1, 0).getUTCDate()));
  }

  function datePicker(native) {
    const control = build(native, 'date');
    const { button, panel } = control;
    const birth = native.dataset.picker === 'birth';
    panel.setAttribute('role', 'dialog');
    let view = 'day';
    let cursor = now();

    const limits = () => [native.min || '1900-01-01', native.max || (birth ? iso(now()) : '2100-12-31')];
    const clamp = (date) => { const [min, max] = limits(); const v = iso(date); return v < min ? parse(min) : v > max ? parse(max) : date; };
    const allowed = (first, last) => { const [min, max] = limits(); return iso(last) >= min && iso(first) <= max; };
    // Pages of 12 years, the last one ending with the newest year that makes sense.
    const yearPage = () => {
      const start = (native.max ? parse(native.max) : now()).getUTCFullYear() - 11;
      return start + 12 * Math.floor((cursor.getUTCFullYear() - start) / 12);
    };
    const move = { day: (n) => addMonths(cursor, n), month: (n) => addMonths(cursor, 12 * n), year: (n) => addMonths(cursor, 144 * n) };

    control.sync = () => {
      const date = parse(native.value);
      button.firstElementChild.textContent = date
        ? format(birth ? { day: 'numeric', month: 'long', year: 'numeric' } : { day: '2-digit', month: '2-digit', year: 'numeric' })(date)
        : native.dataset.empty || text().choose;
      button.classList.toggle('bgc-empty', !date);
      button.disabled = native.disabled;
    };

    control.fill = () => {
      cursor = clamp(parse(native.value) || now());
      view = birth && !native.value ? 'year' : 'day';
      draw();
    };
    control.focus = () => panel.querySelector('[data-at]')?.focus();

    function cells() {
      const y = cursor.getUTCFullYear();
      const m = cursor.getUTCMonth();
      const chosen = parse(native.value);
      const cell = (first, last, body, name, on, today) => `<button type="button" class="bgc-cell" data-date="${iso(first)}" ${name ? `aria-label="${name}"` : ''} aria-pressed="${!!on}" ${today ? 'aria-current="date"' : ''} tabindex="-1" ${allowed(first, last) ? '' : 'disabled'}>${body}</button>`;
      if (view === 'year') {
        const start = yearPage();
        return Array.from({ length: 12 }, (_, i) => start + i)
          .map((year) => cell(utc(year, 0, 1), utc(year, 11, 31), year, '', chosen?.getUTCFullYear() === year, now().getUTCFullYear() === year)).join('');
      }
      if (view === 'month') {
        const name = format({ month: 'long' });
        return Array.from({ length: 12 }, (_, i) => cell(utc(y, i, 1), utc(y, i + 1, 0), name(utc(y, i, 1)), '', chosen && iso(chosen).slice(0, 7) === iso(utc(y, i, 1)).slice(0, 7))).join('');
      }
      const weekday = format({ weekday: lang() === 'ar' ? 'narrow' : 'short' });
      const full = format({ weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
      const head = Array.from({ length: 7 }, (_, i) => `<span class="bgc-wd" aria-hidden="true">${weekday(utc(2023, 0, 1 + i)).slice(0, 2)}</span>`).join(''); // 1 Jan 2023 is a Sunday
      const blanks = '<span></span>'.repeat(utc(y, m, 1).getUTCDay());
      const days = Array.from({ length: utc(y, m + 1, 0).getUTCDate() }, (_, i) => {
        const date = utc(y, m, i + 1);
        return cell(date, date, i + 1, full(date), iso(date) === native.value, iso(date) === iso(now()));
      }).join('');
      return head + blanks + days;
    }

    function draw() {
      const t = text();
      const y = cursor.getUTCFullYear();
      const start = yearPage();
      const edge = (n) => { // first and last day of the neighbouring page
        if (view === 'day') return [utc(y, cursor.getUTCMonth() + n, 1), utc(y, cursor.getUTCMonth() + n + 1, 0)];
        if (view === 'month') return [utc(y + n, 0, 1), utc(y + n, 11, 31)];
        return [utc(start + 12 * n, 0, 1), utc(start + 12 * n + 11, 11, 31)];
      };
      const arrow = (n, name) => `<button type="button" class="bgc-arrow" data-step="${n}" aria-label="${t[name]}" ${allowed(...edge(n)) ? '' : 'disabled'}>${icon(name)}</button>`;
      const month = `<button type="button" data-view="month">${format({ month: 'long' })(cursor)}</button>`;
      const year = `<button type="button" data-view="year">${y}</button>`;
      const heading = { day: month + year, month: `<span>${t.month}</span>${year}`, year: `<span>${t.year}</span>` }[view];
      panel.innerHTML = `${control.title()}<div class="bgc-head">${arrow(-1, 'prev')}<div class="bgc-when" aria-live="polite">${heading}</div>${arrow(1, 'next')}</div>
        <div class="bgc-grid bgc-by-${view}">${cells()}</div>
        <div class="bgc-foot">${birth ? '' : `<button type="button" data-today ${allowed(now(), now()) ? '' : 'disabled'}>${t.today}</button>`}${native.value ? `<button type="button" data-clear>${t.clear}</button>` : ''}</div>`;
      const v = iso(cursor);
      const key = { day: v, month: `${v.slice(0, 7)}-01`, year: `${v.slice(0, 4)}-01-01` }[view];
      const at = panel.querySelector(`[data-date="${key}"]`);
      if (at) { at.tabIndex = 0; at.dataset.at = ''; }
    }

    const redraw = (next, focus = true) => { cursor = clamp(next); draw(); if (focus) control.focus(); };

    panel.addEventListener('click', (event) => {
      const el = event.target.closest('button');
      if (!el) return;
      if (el.dataset.step) {
        const step = el.dataset.step;
        redraw(move[view](Number(step)), false);
        const again = panel.querySelector(`[data-step="${step}"]`);
        if (again.disabled) control.focus(); else again.focus();
      } else if (el.dataset.view) {
        view = el.dataset.view;
        redraw(cursor);
      } else if ('today' in el.dataset) {
        control.pick(iso(now()));
      } else if ('clear' in el.dataset) {
        control.pick('');
      } else if (el.dataset.date) {
        const date = parse(el.dataset.date);
        if (view === 'day') { control.pick(el.dataset.date); return; }
        // Keep the day of the month while moving through years and months.
        const months = (date.getUTCFullYear() - cursor.getUTCFullYear()) * 12 + (view === 'month' ? date.getUTCMonth() - cursor.getUTCMonth() : 0);
        view = view === 'year' ? 'month' : 'day';
        redraw(addMonths(cursor, months));
      }
    });
    panel.addEventListener('keydown', (event) => {
      if (!document.activeElement.classList.contains('bgc-cell')) return;
      const side = isRtl(panel) ? -1 : 1;
      const row = view === 'day' ? 7 : 3;
      const by = { ArrowRight: side, ArrowLeft: -side, ArrowDown: row, ArrowUp: -row }[event.key];
      let next;
      if (by) {
        next = view === 'day' ? new Date(cursor.getTime() + by * 864e5) : addMonths(cursor, by * (view === 'month' ? 1 : 12));
      } else if (event.key === 'PageDown') next = move[view](1);
      else if (event.key === 'PageUp') next = move[view](-1);
      if (!next) return;
      event.preventDefault();
      redraw(next);
    });
    control.sync();
  }

  /* ── Wire up ─────────────────────────────────────── */

  function enhance(root) {
    root.querySelectorAll('select:not(.bgc-native):not([multiple]), input[type="date"]:not(.bgc-native)')
      .forEach((el) => (el.tagName === 'SELECT' ? select(el) : datePicker(el)));
  }
  const each = (fn) => controls.forEach((c) => (c.native.isConnected ? fn(c) : controls.delete(c)));

  enhance(document);
  new MutationObserver((changes) => {
    if (changes.some((c) => [...c.addedNodes].some((n) => n.nodeType === 1 && !n.closest('.bgc')))) enhance(document);
  }).observe(document.body, { childList: true, subtree: true });
  // Runs after the page has finished swapping its own texts.
  new MutationObserver(() => each((c) => c.sync())).observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] });
  document.addEventListener('reset', () => setTimeout(() => each((c) => c.sync())));
  const follow = () => each((c) => { if (c.open) place(c); });
  addEventListener('resize', follow);
  document.addEventListener('scroll', (event) => { if (!event.target.closest?.('.bgc-pop')) follow(); }, { capture: true, passive: true });
})();
