/* ======================================================================
   Gradacus: dialog focus restoration (Cycle 7).

   Why this exists
     Every dialog used to remember document.activeElement and call .focus() on it when it closed. That
     silently failed in four common cases, leaving keyboard and screen-reader users at the top of the page:
       1. the opener was inside a menu that had closed (account menu -> Settings),
       2. the opener was a plain element the pointer had clicked, which never takes focus (a deadline card),
       3. the opener was replaced by a re-render before the dialog closed (a dashboard button after Save),
       4. the opener was hidden by the change itself (the "Set up my profile" invitation after saving).

   What it does
     capture(hint)   -> an anchor describing the opener: the element, plus a selector that can find its
                        replacement after a re-render. `hint` (optional) names the element focus should come
                        back to when the real opener is a transient one (a menu item).
     restore(anchor) -> puts focus back, in this order: the opener, its replacement, the nearest visible
                        container that is part of the same screen, the heading of the current page.
                        It runs once now and again shortly after, because saving usually triggers a re-render
                        that can replace the button that was just focused. It never takes focus away from
                        something the person has already moved on to.
     toHeading()     -> focus the current page's heading (used after onboarding).
     trap(event, box)-> Tab / Shift+Tab wrap inside `box`, counting only controls that can really take focus.

   Pure helpers (buildSelector, escapeIdent, escapeAttr) have no DOM access and are unit-tested in
   src/focus-restore.test.js.
   ====================================================================== */
(function (root) {
  'use strict';

  /* ---------- pure helpers ---------- */

  // Attributes that identify "the same control" across a re-render. Order = most to least specific.
  const STABLE_ATTRS = ['data-id', 'data-act', 'data-dash', 'data-goto', 'data-nudge', 'data-done', 'data-pf', 'data-ob', 'data-vday', 'data-v', 'name', 'aria-label'];

  const escapeIdent = s => String(s).replace(/[^A-Za-z0-9_\u00a0-\uffff-]/g, c => '\\' + c);
  const escapeAttr = s => String(s).replace(/["\\]/g, '\\$&').replace(/[\r\n]+/g, ' ');

  // info = { tag, id, attrs: { name: value }, scopeId }  ->  a CSS selector, or '' when nothing stable identifies it.
  function buildSelector(info) {
    const i = info || {};
    const tag = /^[a-z][a-z0-9-]*$/i.test(i.tag || '') ? i.tag.toLowerCase() : '';
    if (i.id) return '#' + escapeIdent(i.id);
    const attrs = i.attrs || {};
    const parts = [];
    for (let k = 0; k < STABLE_ATTRS.length; k++) {
      const name = STABLE_ATTRS[k];
      if (attrs[name] != null && attrs[name] !== '') parts.push('[' + name + '="' + escapeAttr(attrs[name]) + '"]');
      if (parts.length === 2) break;                       // two attributes are specific enough
    }
    if (!parts.length) return '';
    const scope = i.scopeId ? '#' + escapeIdent(i.scopeId) + ' ' : '';
    return scope + tag + parts.join('');
  }

  const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex]:not([tabindex="-1"])';

  const api = { STABLE_ATTRS, FOCUSABLE, buildSelector, escapeIdent, escapeAttr };

  /* ---------- DOM layer (browser only) ---------- */
  if (typeof document !== 'undefined') {
    const INTERACTIVE = 'button, a[href], input, select, textarea, summary, [tabindex], [data-id], [data-goto], [data-act]';
    let hinted = null;                         // set by a menu just before it opens a dialog
    let lastPress = null;                      // { el, t }: the control the pointer last pressed

    const isPage = el => el === document.body || el === document.documentElement;
    const visible = el => !!el && el.isConnected && !el.closest('[hidden]') && (el.offsetParent !== null || (el.getClientRects && el.getClientRects().length > 0));
    const usable = el => visible(el) && !el.disabled && typeof el.focus === 'function';

    // A click on a div, a card or a Safari/Firefox button never moves focus, so remember what was pressed.
    document.addEventListener('pointerdown', e => {
      const t = e.target && e.target.closest ? e.target.closest(INTERACTIVE) : null;
      lastPress = t ? { el: t, t: Date.now() } : null;
    }, true);

    function describe(el) {
      const attrs = {};
      STABLE_ATTRS.forEach(n => { const v = el.getAttribute && el.getAttribute(n); if (v) attrs[n] = v; });
      const scope = el.parentElement && el.parentElement.closest('[id]');
      return { tag: el.tagName, id: el.id || '', attrs, scopeId: scope && !isPage(scope) ? scope.id : '' };
    }

    // The element focus should return to. `explicit` beats everything (a menu says "return to my button").
    function pickOpener(explicit) {
      if (explicit && explicit.nodeType === 1) return explicit;
      if (hinted && usable(hinted)) { const h = hinted; hinted = null; return h; }
      hinted = null;
      const a = document.activeElement;
      if (a && !isPage(a) && usable(a) && !a.closest('[role="menu"], .tb-pop')) return a;   // inside a popover it is about to vanish
      if (lastPress && Date.now() - lastPress.t < 2000 && !lastPress.el.closest('[role="menu"], .tb-pop')) return lastPress.el;
      return null;
    }

    function capture(explicit) {
      const el = pickOpener(explicit);
      return { el, selector: el ? buildSelector(describe(el)) : '', at: Date.now() };
    }

    // The nearest heading of the screen that is showing right now.
    function pageHeading() {
      const page = document.querySelector('.page-section.active') || document.querySelector('main') || document.body;
      const h = Array.from(page.querySelectorAll('h1, h2')).find(visible);
      if (h && !h.hasAttribute('tabindex')) h.setAttribute('tabindex', '-1');
      return h || null;
    }

    function find(anchor) {
      if (!anchor) return null;
      if (usable(anchor.el)) return anchor.el;
      if (anchor.selector) {
        try { const c = document.querySelector(anchor.selector); if (usable(c)) return c; } catch (e) { /* bad selector: fall through */ }
      }
      return null;
    }

    // Focus is "settled" when it is on a real, visible control the person is using. Anything else (the page
    // body, or an element that has just been removed or hidden) means it was lost.
    const settled = () => { const a = document.activeElement; return !!a && !isPage(a) && visible(a); };

    function restore(anchor, opts) {
      const o = opts || {};
      const attempt = () => {
        if (settled()) return;
        const t = find(anchor) || (o.fallback && document.querySelector(o.fallback)) || pageHeading();
        if (t && typeof t.focus === 'function') t.focus({ preventScroll: true });
      };
      attempt();
      // Saving triggers a re-render (dashboard, lists) that may replace the button just focused: look again.
      setTimeout(attempt, 0);
      setTimeout(attempt, 150);
    }

    function toHeading() {
      const h = pageHeading();
      if (h) h.focus({ preventScroll: true });
      return h;
    }

    // Menus call this before they close and open a dialog: "bring focus back to my button".
    function returnTo(el) { hinted = el && el.nodeType === 1 ? el : null; setTimeout(() => { hinted = null; }, 0); }

    function trap(e, box) {
      if (e.key !== 'Tab' || !box) return false;
      const items = Array.from(box.querySelectorAll(FOCUSABLE)).filter(visible);
      if (!items.length) { e.preventDefault(); return true; }
      const first = items[0], last = items[items.length - 1], cur = document.activeElement;
      if (!box.contains(cur)) { e.preventDefault(); (e.shiftKey ? last : first).focus(); return true; }
      if (e.shiftKey && (cur === first || cur === box || cur.getAttribute('tabindex') === '-1' && items.indexOf(cur) === -1)) { e.preventDefault(); last.focus(); return true; }
      if (!e.shiftKey && cur === last) { e.preventDefault(); first.focus(); return true; }
      return false;
    }

    Object.assign(api, { capture, restore, toHeading, returnTo, trap, pageHeading });
  }

  root.GradacusFocus = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
