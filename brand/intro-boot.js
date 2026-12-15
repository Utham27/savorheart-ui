/*!
 * SavorHeart API Flagship UI — Supernova Black Hole Opening Bootloader
 * Copyright (C) 2026 SavorHeart / Utham27 (https://www.savorheart.com)
 * Licensed under GNU AGPL-3.0. See LICENSE for details.
 */
(function () {
  'use strict';
  try {
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    if (location.hash && location.hash.length > 1) return;
    var force = /[?&]intro=1(?:&|$)/.test(location.search);
    if (!force) return;
    var d = new Date();
    var today = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    document.documentElement.classList.add('bh-intro-lock');
    window.__SH_BH_INTRO = { play: true, today: today, force: true };
    setTimeout(function () {
      if (!window.__SH_BH_INTRO_STARTED) document.documentElement.classList.remove('bh-intro-lock');
    }, 4000);
  } catch (_) {}
})();
