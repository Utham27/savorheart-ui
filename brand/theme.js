/*!
 * SavorHeart API Flagship UI — 6-Theme Design System Controller
 * Copyright (C) 2026 SavorHeart / Utham27 (https://www.savorheart.com)
 * Licensed under GNU AGPL-3.0. See LICENSE for details.
 */
(function () {
  'use strict';
  var KEY_MODE = 'savorheart:theme:mode';
  var KEY_PAL = 'savorheart:theme:palette';
  var PALETTES = ['default', 'gemini', 'claude'];
  var root = document.documentElement;
  var media = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
  var listeners = [];
  root.classList.add('js');

  function get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }

  // Support optional URL query overrides (?palette=claude&mode=dark) for live previews
  var qs = {};
  try {
    var sp = new URLSearchParams(location.search);
    if (sp.get('palette')) qs.pal = sp.get('palette');
    if (sp.get('theme')) qs.pal = sp.get('theme');
    if (sp.get('mode')) qs.mode = sp.get('mode');
  } catch (e) {}

  function storedMode() {
    if (qs.mode === 'light' || qs.mode === 'dark') return qs.mode;
    var m = get(KEY_MODE);
    return m === 'light' || m === 'dark' || m === 'system' ? m : 'dark';
  }
  function resolve(m) {
    if (m === 'system') return media && media.matches ? 'dark' : 'light';
    return m;
  }
  function storedPalette() {
    if (PALETTES.indexOf(qs.pal) >= 0) return qs.pal;
    var p = get(KEY_PAL);
    return PALETTES.indexOf(p) >= 0 ? p : 'default';
  }

  var themeColor = null;
  function syncMeta() {
    if (!themeColor) {
      themeColor = document.querySelector('meta[name="theme-color"]');
      if (!themeColor && document.head) {
        themeColor = document.createElement('meta');
        themeColor.name = 'theme-color';
        document.head.appendChild(themeColor);
      }
    }
    if (themeColor) {
      var bg = getComputedStyle(root).getPropertyValue('--bg').trim();
      if (bg) themeColor.content = bg;
    }
  }

  var last = '';
  function notify() {
    var state = { mode: current(), palette: storedPalette() };
    var sig = state.mode + '|' + state.palette;
    if (sig === last) return;
    last = sig;
    syncMeta();
    updateSwitches();
    for (var i = 0; i < listeners.length; i++) { try { listeners[i](state); } catch (e) {} }
  }

  function current() { return root.classList.contains('dark') ? 'dark' : 'light'; }

  var animTimer = 0;
  function withAnim(fn) {
    var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!reduce) {
      root.classList.add('theme-anim');
      clearTimeout(animTimer);
      animTimer = setTimeout(function () { root.classList.remove('theme-anim'); }, 420);
    }
    fn();
  }

  function apply() {
    var m = resolve(storedMode());
    root.classList.toggle('dark', m === 'dark');
    root.classList.toggle('light', m !== 'dark');
    root.setAttribute('data-palette', storedPalette());
    root.style.colorScheme = m;
    notify();
  }

  function setMode(m) {
    if (m !== 'light' && m !== 'dark' && m !== 'system') return;
    qs.mode = null;
    set(KEY_MODE, m);
    withAnim(apply);
  }
  function toggleMode() { setMode(current() === 'dark' ? 'light' : 'dark'); }
  function setPalette(p) {
    if (PALETTES.indexOf(p) < 0) return;
    qs.pal = null;
    set(KEY_PAL, p);
    withAnim(apply);
  }

  var SUN = '<svg class="ic-sun" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>';
  var MOON = '<svg class="ic-moon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>';
  var switches = [];

  function mountSwitch(el) {
    if (!el) return;
    el.classList.add('brand-switch');
    el.innerHTML =
      '<button type="button" data-act="mode" title="日间 / 夜间">' + SUN + MOON + '</button>' +
      '<button type="button" data-act="pal" data-pal="default" title="澄明 · 默认" aria-label="澄明默认配色"><span class="sw default"></span></button>' +
      '<button type="button" data-act="pal" data-pal="gemini" title="Gemini 彩" aria-label="Gemini 彩配色"><span class="sw gemini"></span></button>' +
      '<button type="button" data-act="pal" data-pal="claude" title="Claude 橙" aria-label="Claude 橙配色"><span class="sw claude"></span></button>';
    el.addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('button') : null;
      if (!b) return;
      if (b.getAttribute('data-act') === 'mode') toggleMode();
      else setPalette(b.getAttribute('data-pal'));
    });
    switches.push(el);
    updateSwitches();
  }
  function updateSwitches() {
    var dark = current() === 'dark', pal = storedPalette();
    for (var i = 0; i < switches.length; i++) {
      var el = switches[i];
      var mb = el.querySelector('[data-act="mode"]');
      if (mb) mb.setAttribute('aria-label', dark ? '切换到日间' : '切换到夜间');
      var pbs = el.querySelectorAll('[data-act="pal"]');
      for (var j = 0; j < pbs.length; j++) pbs[j].setAttribute('aria-pressed', String(pbs[j].getAttribute('data-pal') === pal));
    }
  }

  window.addEventListener('storage', function (e) {
    if (e.key === KEY_MODE || e.key === KEY_PAL) apply();
  });
  if (media) {
    var onSys = function () { if (storedMode() === 'system') withAnim(apply); };
    if (media.addEventListener) media.addEventListener('change', onSys);
    else if (media.addListener) media.addListener(onSys);
  }

  apply();

  window.Brand = {
    mode: current,
    palette: storedPalette,
    setMode: setMode,
    toggleMode: toggleMode,
    setPalette: setPalette,
    onChange: function (fn) { if (typeof fn === 'function') listeners.push(fn); },
    mountSwitch: mountSwitch
  };
})();
