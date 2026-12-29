/*!
 * SavorHeart API Flagship UI (https://www.savorheart.com)
 * Copyright (C) 2026 SavorHeart / Utham27
 * Licensed under GNU AGPL-3.0. See LICENSE and NOTICE for details.
 */
/* 首页交互。没有任何第三方依赖。
 * 性能：
 *   - 首屏：黑洞是一张 WebGL canvas（/brand/blackhole.js），脚本一执行就开始画，不等任何接口；
 *     厂商、卫星都是 DOM 元素，每帧只改 transform / opacity，等 /api/pricing 回来后从黑洞里“吐”出来；
 *   - 首屏要用的接口在 <head> 里就发出去了（theme.js data-home → window.__SH_PRE），这里的 getJSON 按地址认领；
 *   - 首屏滚出视口或标签页隐藏时整个动画循环停掉；黑洞画完后的下一帧来晚了就自动降分辨率（看帧间隔，不看 render() 的 JS 耗时）；
 *   - 用户开启“减少动画”时：黑洞只画一帧、厂商不公转。 */
(function () {
  'use strict';
  var root = document.documentElement;
  var host = (location.hostname || '').toLowerCase();
  var isSubsite = false;
  // 打包后的模块地址（build-app.mjs 写在 <script> 的 data-price / data-notice 上，带内容指纹、长期缓存）；没有就用源码
  var ME = document.currentScript || {}, BUILT = ME.dataset || {};
  root.classList.add('js');
  var $ = function (s, el) { return (el || document).querySelector(s); };
  var $$ = function (s, el) { return Array.prototype.slice.call((el || document).querySelectorAll(s)); };
  var reduce = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce), (update: slow), (monochrome)').matches);
  var canHover = window.matchMedia && window.matchMedia('(hover: hover)').matches;
  // 默认首次访问采用非阻塞式原地入场（首屏 0ms 可读可点）；仅当地址栏显式携带 ?intro=1 或主动点击重播按钮时才播放全屏开场动画
  var introForced = /[?&]intro=1(?:&|$)/.test(location.search);
  var shouldAutoIntro = introForced && !reduce;
  if (!shouldAutoIntro) {
    root.classList.remove('bh-intro-active', 'bh-intro-lock', 'bh-intro-ready');
    if (window.__SH_BH_INTRO) window.__SH_BH_INTRO.play = false;
  }
  var esc = function (s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var clamp = function (v, a, b) { return v < a ? a : v > b ? b : v; };
  var lerp = function (a, b, t) { return a + (b - a) * t; };
  var easeInOut = function (t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; };
  var easeOut = function (t) { return 1 - Math.pow(1 - t, 3); };
  var idle = window.requestIdleCallback || function (f) { return setTimeout(f, 500); };

  function getJSON(url, ms) {
    // 首屏接口已经在 <head> 里提前发了（theme.js data-home），按地址认领，每个只认领一次；超时照旧
    var pre = window.__SH_PRE && window.__SH_PRE[url];
    if (pre) {
      window.__SH_PRE[url] = null;
      return new Promise(function (resolve, reject) {
        var t = setTimeout(function () { reject(new Error('timeout')); }, ms || 8000);
        pre.then(function (v) { clearTimeout(t); resolve(v); }, function (e) { clearTimeout(t); reject(e); });
      });
    }
    var ctl = 'AbortController' in window ? new AbortController() : null;
    var timer = ctl && setTimeout(function () { ctl.abort(); }, ms || 8000);
    return fetch(url, { credentials: 'same-origin', signal: ctl && ctl.signal, headers: { Accept: 'application/json' } })
      .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
      .finally(function () { clearTimeout(timer); });
  }
  /* ---------- 计价单位（默认人民币 ¥，支持随时切美元 $；严守国产/海外官方价真实口径） ---------- */
  var usdRate = 7.2;
  var bonusRaw = 0;
  var cmpState = null;
  var CN_VENDOR_RE = /deepseek|qwen|alibaba|glm|zhipu|kimi|moonshot|minimax|mimo|xiaomi|hunyuan|tencent|stepfun|doubao|bytedance|seedance|seedream|kling|kuaishou|baidu|ernie|wenxin|wan|happywan|happyhorse|vidu|spark/i;
  function curCcy() { return (window.Brand && typeof window.Brand.ccy === 'function') ? window.Brand.ccy() : 'CNY'; }
  function isCnModel(m) {
    if (!m) return false;
    var l = m.logo;
    var hay = [m.name, l && l.id, l && l.name, l && l.vendor].filter(Boolean).join(' ');
    return CN_VENDOR_RE.test(hay);
  }
  /** 金额格式化：保留 3 位有效数字（¥267、¥3.2、$40、$0.444） */
  function fmtAmount(v, ccy) {
    var c = ccy || curCcy();
    var sym = c === 'USD' ? '$' : '¥';
    if (!Number.isFinite(v)) return sym + '0';
    var abs = Math.abs(v);
    var num = abs >= 1000 ? Math.round(v) : (abs === 0 ? 0 : +v.toPrecision(3));
    return sym + num;
  }
  /** 站内实付值：CNY 模式 1 单位 = ¥1，USD 模式按真实汇率除以 usdRate */
  function ourVal(raw, ccy) {
    var c = ccy || curCcy();
    return c === 'USD' ? raw / usdRate : raw;
  }
  function fmtOur(raw, ccy) { return fmtAmount(ourVal(raw, ccy), ccy); }
  /** 官方价换算：国产模型底层 off 为人民币，海外模型底层 off 为美元 */
  function offVal(raw, m, ccy) {
    var c = ccy || curCcy();
    var cn = isCnModel(m);
    if (c === 'USD') return cn ? (raw / usdRate) : raw;
    return cn ? raw : (raw * usdRate);
  }
  function fmtSavePct(realRatio) {
    var pct = (1 - realRatio) * 100;
    if (pct <= 0) return '0%';
    if (pct >= 99.9) return '99.9%';
    var s = pct >= 90 ? pct.toFixed(1).replace(/\.0$/, '') : String(Math.round(pct));
    return s + '%';
  }
  function renderBonus() {
    if (bonusRaw > 0) $$('[data-bonus]').forEach(function (el) { el.textContent = '（送 ' + fmtOur(bonusRaw) + '）'; el.hidden = false; });
  }
  function refreshCcyUI() {
    renderBonus();
    if (cmpState) buildCompare(cmpState.vendors, cmpState.dates);
    if (galaxy && galaxy.refreshCcy) galaxy.refreshCcy();
  }
  if (window.Brand && window.Brand.onCcyChange) window.Brand.onCcyChange(refreshCcyUI);
  /** 倍率 → 折扣（0.08 → “0.8”） */
  function zhe(r) { var z = r * 10; return String(z >= 1 ? +z.toFixed(1) : +z.toFixed(2)); }
  function ago(ts) {
    var s = Math.max(0, Date.now() / 1000 - ts);
    if (s < 90) return '刚刚';
    if (s < 3600) return Math.round(s / 60) + ' 分钟前';
    if (s < 86400) return Math.round(s / 3600) + ' 小时前';
    return Math.round(s / 86400) + ' 天前';
  }

  /* ---------- 主题按钮、顶栏、站点名称 ---------- */
  if (window.Brand) { window.Brand.mountSwitch($('#themeSwitch')); if ($('#themeSwitchM')) window.Brand.mountSwitch($('#themeSwitchM')); }
  var nav = $('#nav');
  var onScroll = function () { nav.classList.toggle('stuck', window.scrollY > 8); };
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();
  $('#year').textContent = new Date().getFullYear();

  /* ---------- 窄屏菜单：顶栏放不下导航时，右上角按钮展开 ---------- */
  var menuBtn = $('#navMenu'), mnav = $('#mnav');
  function setMenu(open) {
    if (!menuBtn || !mnav) return;
    mnav.hidden = !open;
    menuBtn.setAttribute('aria-expanded', String(open));
    menuBtn.setAttribute('aria-label', open ? '关闭菜单' : '打开菜单');
    nav.classList.toggle('menu-open', open);
  }
  if (menuBtn && mnav) {
    menuBtn.addEventListener('click', function () { setMenu(mnav.hidden); });
    mnav.addEventListener('click', function (e) { if (e.target.closest('a')) setMenu(false); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !mnav.hidden) { setMenu(false); menuBtn.focus(); } });
    document.addEventListener('click', function (e) { if (!mnav.hidden && !nav.contains(e.target)) setMenu(false); });
    // 拉宽到桌面布局时自动收起（与 home.css 1121px 断点严格一致）
    if (window.matchMedia) {
      var wide = window.matchMedia('(min-width: 1121px)');
      var onWide = function () { if (wide.matches) setMenu(false); };
      if (wide.addEventListener) wide.addEventListener('change', onWide); else if (wide.addListener) wide.addListener(onWide);
    }
  }

  /* ---------- 滑块高亮：顶栏悬停、代码标签（只改 transform / width / opacity） ---------- */
  function makeGlide(box, cls) {
    var g = document.createElement('span');
    g.className = 'glide' + (cls ? ' ' + cls : '');
    g.setAttribute('aria-hidden', 'true');
    box.insertBefore(g, box.firstChild);
    box.classList.add('has-glide');
    var shown = false, cur = null;
    function move(el, snap) {
      cur = el;
      if (!el) { if (shown) { g.style.opacity = '0'; shown = false; } return; }
      var jump = snap || !shown || reduce;
      if (jump) g.classList.toggle('live', false);
      g.style.width = el.offsetWidth + 'px';
      g.style.height = el.offsetHeight + 'px';
      g.style.transform = 'translate3d(' + el.offsetLeft + 'px,' + el.offsetTop + 'px,0)';
      if (jump) { void g.offsetWidth; g.classList.toggle('live', true); }
      if (!shown) { g.style.opacity = '1'; shown = true; }
    }
    var refit = function () { if (cur) move(cur, true); };
    window.addEventListener('resize', refit, { passive: true });
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(refit);
    return move;
  }
  var links = $('.links');
  if (links && canHover) {
    var navGlide = makeGlide(links, 'nav-glide');
    links.addEventListener('pointerover', function (e) { var a = e.target.closest('a'); if (a && links.contains(a)) navGlide(a); });
    links.addEventListener('pointerleave', function () { navGlide(null); });
    links.addEventListener('focusin', function (e) { if (e.target.matches('a')) navGlide(e.target); });
    links.addEventListener('focusout', function () { navGlide(null); });
  }

  /* ---------- 进场动画（宽容触发 + 视口内与视口上方即时兜底显形，彻底杜绝滚动假隐身） ---------- */
  var revealEls = $$('.reveal');
  var revealIO = 'IntersectionObserver' in window && !reduce ? new IntersectionObserver(function (ents) {
    ents.forEach(function (e) {
      if (e.isIntersecting) {
        e.target.classList.add('in');
        revealIO.unobserve(e.target);
      }
    });
  }, { rootMargin: '80px 0px 80px 0px', threshold: 0.01 }) : null;
  function revealVisibleOrPassed() {
    var cut = window.innerHeight + 60;
    revealEls.forEach(function (el) {
      if (el.classList.contains('in')) return;
      var r = el.getBoundingClientRect();
      if (r.width === 0 && r.height === 0) return;
      if (r.top < cut) {
        el.classList.add('in');
        if (revealIO) revealIO.unobserve(el);
      }
    });
  }
  revealEls.forEach(function (el) {
    var sib = el.parentElement ? $$(':scope > .reveal', el.parentElement) : [el];
    el.style.setProperty('--d', Math.min(sib.indexOf(el), 6) * 0.06 + 's');
    if (revealIO) revealIO.observe(el); else el.classList.add('in');
  });
  if (!reduce) {
    requestAnimationFrame(revealVisibleOrPassed);
    setTimeout(revealVisibleOrPassed, 650);
    setTimeout(revealVisibleOrPassed, 1800);
    window.addEventListener('scroll', revealVisibleOrPassed, { passive: true });
    window.addEventListener('resize', revealVisibleOrPassed, { passive: true });
    window.addEventListener('load', revealVisibleOrPassed);
  }
  /** 元素第一次进入视口时执行一次（带立即检查与 2.5s 安全兜底，避免移动浏览器或 overflow-x: clip 下漏触发导致永久「正在读取……」） */
  function onceVisible(el, fn, margin) {
    if (!el) return;
    var ran = false;
    var run = function () { if (ran) return; ran = true; if (io) io.disconnect(); fn(); };
    var io = null;
    if (!('IntersectionObserver' in window)) { run(); return; }
    var r = el.getBoundingClientRect();
    var pad = parseInt(margin, 10) || 0;
    if (r.top < (window.innerHeight || 900) + Math.max(pad, 240) && r.bottom > -240) { run(); return; }
    io = new IntersectionObserver(function (ents) { if (ents[0] && ents[0].isIntersecting) run(); }, { rootMargin: margin || '0px' });
    io.observe(el);
    setTimeout(run, 2400);
  }
  /** 元素进出视口时回调 on(true/false) */
  function watchVisible(el, on, margin) {
    if (!el) return;
    if (!('IntersectionObserver' in window)) { on(true); return; }
    new IntersectionObserver(function (ents) { on(ents[0].isIntersecting); }, { rootMargin: margin || '0px' }).observe(el);
  }

  /* ---------- 数字滚动 ----------
   * 屏幕阅读器只读最终值：元素里放两份，一份是写死最终值的隐藏文字（.sr），一份是 aria-hidden 的滚动数字（只给眼睛看）。 */
  function setNum(el, finalText) {
    var sr = el.querySelector(':scope > .sr'), vis = el.querySelector(':scope > .num-vis');
    if (!sr || !vis) {
      el.textContent = '';
      sr = document.createElement('span'); sr.className = 'sr';
      vis = document.createElement('span'); vis.className = 'num-vis'; vis.setAttribute('aria-hidden', 'true');
      el.appendChild(sr); el.appendChild(vis);
    }
    sr.textContent = finalText;
    vis.textContent = finalText;
    return vis;
  }
  function countTo(el, to, opts) {
    opts = opts || {};
    var from = opts.from || 0, dur = opts.dur || 1200, fmt = opts.fmt || function (v) { return Math.round(v); };
    if (to == null || isNaN(to)) { el.textContent = '—'; return; }
    var vis = setNum(el, String(fmt(to)));
    if (reduce) return;
    var t0 = performance.now() + (opts.delay || 0);
    (function step(now) {
      var p = clamp((now - t0) / dur, 0, 1), e = easeOut(p);
      vis.textContent = fmt(from + (to - from) * e);
      if (p < 1) requestAnimationFrame(step);
    })(performance.now());
  }

  /* ---------- 数据：logo 索引、价格、检测结果 ---------- */
  var FALLBACK = ['OpenAI', 'Claude', 'Gemini', 'DeepSeek', 'Qwen', 'Grok', 'Kimi', 'GLM', 'Llama', 'Mistral', '豆包', 'MiniMax']
    .map(function (n, i) { return { id: 'f' + i, name: n, vendor: n, match: [] }; });
  // 厂商显示名：logos.json 里是英文名，用户看到的统一成中文常用名（和排行榜一致；OpenAI、Google、MiniMax 这类英文品牌本身就是常用名的保持原样）
  var VENDOR_ZH = { alibaba: '阿里巴巴', 'alibaba cloud': '阿里巴巴', bytedance: '字节跳动', kuaishou: '快手', 'moonshot ai': '月之暗面 Kimi', moonshot: '月之暗面 Kimi',
    'zhipu ai': '智谱', zhipu: '智谱', tencent: '腾讯', xiaomi: '小米', baidu: '百度', stepfun: '阶跃星辰', iflytek: '讯飞', baichuan: '百川', '01.ai': '零一万物', siliconflow: '硅基流动' };
  function vname(l) { var n = (l && (l.vendor || l.name)) || ''; return VENDOR_ZH[String(n).trim().toLowerCase()] || n; }
  function vendorOf(logos, raw) {
    // 按 logos.json 的顺序匹配，第一个命中就停；短关键字只做前缀匹配，避免误伤（和 site/server.py 一致）
    var n = String(raw).toLowerCase(), base = n.slice(n.lastIndexOf('/') + 1);
    for (var i = 0; i < logos.length; i++) {
      var ms = logos[i].match || [];
      for (var j = 0; j < ms.length; j++) if (base.indexOf(ms[j]) === 0 || (ms[j].length >= 5 && n.indexOf(ms[j]) >= 0)) return logos[i];
    }
    return null;
  }
  var demoDates = {};
  function logoUrl(file) {
    try { return new URL('./logos/' + file, document.baseURI).href; }
    catch (e) { return './logos/' + file; }
  }
  function fetchDemoCatalog() {
    var lP = getJSON('./logos/logos.json').then(function (a) { return Array.isArray(a) && a.length ? a : FALLBACK; }).catch(function () { return FALLBACK; });
    var cP = getJSON('./mock-data/catalog.json').then(function (cat) {
      var list = (cat && Array.isArray(cat.models) ? cat.models : []).map(function (m) {
        var r = m.ratio != null ? m.ratio : 0.2;
        if (m.date) demoDates[m.name] = { date: m.date };
        var o = { name: m.name, ratio: r, ultraOnly: false, prices: [] };
        if (m.offIn != null && m.offOut != null) {
          o.offIn = m.offIn; o.offOut = m.offOut; o.ourIn = m.offIn * r; o.ourOut = m.offOut * r;
          o.prices = [
            { label: '输入', unit: 'token', off: m.offIn, our: o.ourIn },
            { label: '输出', unit: 'token', off: m.offOut, our: o.ourOut }
          ];
        } else if (m.offReq != null) {
          o.offReq = m.offReq; o.ourReq = m.offReq * r;
          o.prices = [{ label: '按次', unit: 'call', off: m.offReq, our: o.ourReq }];
        }
        return o;
      });
      var usage = {
        home: (cat && cat.home_vendors) || [],
        home_models: list.map(function (x) { return x.name; })
      };
      return { list: list, usage: usage };
    }).catch(function () { return { list: [], usage: null }; });
    return Promise.all([lP, cP]).then(function (res) {
      return [res[0], res[1].list, res[1].usage];
    });
  }
  var catalogP = fetchDemoCatalog();
  function loadDates() { return Promise.resolve(demoDates); }
  var overview = null, overviewP = null;
  function loadOverview() {
    if (!overviewP) {
      overviewP = getJSON('./mock-data/overview.json').then(function (d) {
        var nowSec = Math.floor(Date.now() / 1000) - 90;
        if (d && Array.isArray(d.status)) {
          d.status.forEach(function (s) { if (s.last) s.last.ts = nowSec; });
        }
        overview = d || {};
        return overview;
      });
    }
    return overviewP;
  }
  var scoreOf = {}, uptimeOf = {};

  var hero = $('#hero');
  catalogP.then(function (r) {
    var logos = r[0], models = r[1];
    var byLogo = {}, vendors = [];
    models.forEach(function (m) {
      var l = vendorOf(logos, m.name);
      m.logo = l;
      if (!l) return;
      if (!byLogo[l.id]) { byLogo[l.id] = { logo: l, models: [] }; vendors.push(byLogo[l.id]); }
      byLogo[l.id].models.push(m);
    });
    vendors.forEach(function (v) {
      v.models.sort(function (a, b) { return (b.offOut || b.offReq || -1) - (a.offOut || a.offReq || -1) || a.name.localeCompare(b.name); });
    });
    vendors.sort(function (a, b) { return b.models.length - a.models.length; });
    var ratios = models.filter(function (m) { return !m.ultraOnly && m.ratio != null && m.ratio > 0 && m.ratio < 1; }).map(function (m) { return m.ratio; });
    var minRatio = ratios.length ? Math.min.apply(null, ratios) : null;

    onceVisible($('.stats'), function () {
      countTo($('#statModels'), models.length || null);
      countTo($('#statVendors'), vendors.length || null);
      if (minRatio != null) countTo($('#statDiscount'), minRatio * 10, { fmt: function (v) { return v >= 1 ? v.toFixed(1).replace(/\.0$/, '') : v.toFixed(1); } });
    });
    if (!models.length) $('.stats').hidden = true;
    if (minRatio == null) $('#statDiscount').parentNode.parentNode.hidden = true;
    if (minRatio != null) $('#priceHead').textContent = zhe(minRatio) + ' 折起';

    buildConstellationGlobe(logos, vendors, models, r[2]);
    onceVisible($('.marquee'), function () { idle(function () { buildMarquee(logos, models); }); }, '0px');
    onceVisible($('#price'), function () { loadDates().then(function (d) { buildCompare(vendors, d); }); }, '480px');
    onceVisible($('#docs'), function () { buildVstack(vendors); }, '300px');
    setCodeModels(vendors);
  });

  /* ======================================================================
   * 首屏：模型星系
   * 世界坐标：轨道在水平面（x-z）上，摄像机绕竖直轴自转（yaw），俯视角 pitch，画面再整体倾斜 roll。
   * 点击星球：摄像机转到让它正对屏幕、放大并平移到画面左侧，这家的模型变成绕它转的卫星，右边滑出信息卡。
   * ==================================================================== */
  function logoInner(l, mono) {
    if (!l || !l.file) return '<span class="t">' + esc(((l && l.name) || '?').slice(0, 2)) + '</span>';
    // 彩色 logo 内联成 SVG：个别 logo 有部分用 currentColor，内联后才能跟随日夜变色
    if (!mono && l.colorful) return '<span class="sv" data-src="' + esc(logoUrl(l.file)) + '"></span>';
    return '<span class="m" style="--src:url(' + esc(logoUrl(l.mono || l.file)) + ')"></span>';
  }
  var svgCache = {};
  function inlineSvgs(box) {
    // 文件来自本站 /logos/（部署前已清理过脚本和事件属性），这里再兜底检查一次
    $$('.sv[data-src]', box).forEach(function (el) {
      var src = el.getAttribute('data-src');
      el.removeAttribute('data-src');
      if (!svgCache[src]) svgCache[src] = fetch(src).then(function (r) { return r.ok ? r.text() : ''; }).catch(function () { return ''; });
      svgCache[src].then(function (t) { if (/^\s*<svg[\s>]/.test(t) && !/<script|<foreignObject|\son\w+\s*=/i.test(t)) el.innerHTML = t; });
    });
  }

  /* 首屏常驻黑洞的清晰度预算：按总像素数封顶（显卡耗时只跟总像素数成正比）。
   * 48 万像素在 AMD 核显上实测每帧约 5 毫秒（原来长边 700 封顶时 3.4～4.6 毫秒），画面放大倍数从 2.1～2.6 降到 1.7 左右。
   * 想更清晰就调大 pixels，代价按比例涨；卡了会自动一档档降到 minPixels（原来最低档的水平）。 */
  var isLite = document.documentElement.getAttribute('data-lite') === '1';
  var BH_STAGE_OPTS = isLite ? { pixels: 200000, minPixels: 110000 } : { pixels: 480000, minPixels: 162000 };

  /* ---------- 黑洞先画 ----------
   * 黑洞本身不需要任何数据：脚本一执行就开始画，厂商节点等价格接口回来后由 buildConstellationGlobe 接手同一个渲染器。
   * （原来渲染器在拿到价格之后才创建，接口慢的时候首屏右侧一直是空的。） */
  var earlyBh = (function () {
    var gx0 = $('#gx'), cv0 = $('#globeCanvas');
    if (!gx0 || !cv0 || !window.createBlackHoleRenderer) return null;
    if (shouldAutoIntro) return null;   // 主动触发全屏开屏动画时由全屏舞台接管
    var r = window.createBlackHoleRenderer(cv0, 700, BH_STAGE_OPTS);
    var st = { simTime: 2.4, rotY: 0.28, waited: 0 };   // 起始相位和星系循环的初值一致
    var raf0 = 0, last = 0, lastDraw = 0, done = false, t0 = performance.now();
    function draw() {
      var w = cv0.clientWidth || gx0.clientWidth, h = cv0.clientHeight || gx0.clientHeight;
      if (!w || !h) return;
      r.resize(w, h);
      r.render({
        diskPhase: st.simTime, yaw: st.rotY, tilt: 0.225,
        pal: root.getAttribute('data-palette') || 'default', dark: root.classList.contains('dark'),
        pulse: 0, vignette: 1.0, diskSpread: 1.0, diskDensity: 1.0, diskTemp: 1.0, igniteArc: 1.0, shockWave: 0.0, starVis: 1.0
      });
    }
    function step(now) {
      raf0 = 0;
      if (done) return;
      var dt = last ? clamp((now - last) * 0.001, 0, 0.05) : 0.016;
      last = now;
      st.rotY += dt * 0.12;   // 按时间走（60Hz 下等于原来每帧 0.0020）
      st.simTime += dt * 0.92;
      if (now - lastDraw >= 28) { lastDraw = now; draw(); }
      // 接口迟迟不回也不一直空转：15 秒后停在最后一帧
      if (now - t0 < 15000) raf0 = requestAnimationFrame(step);
    }
    draw();
    if (!reduce) raf0 = requestAnimationFrame(step);
    return {
      renderer: r,
      /** 交接：停掉这里的循环，返回当前相位（星系循环从同一帧接着画）和已经空转了多久 */
      handoff: function () {
        done = true;
        if (raf0) cancelAnimationFrame(raf0);
        raf0 = 0;
        st.waited = performance.now() - t0;
        return st;
      }
    };
  })();

  var galaxy = null;
  function buildConstellationGlobe(logos, vendors, models, usage) {
    var gx = $('#gx'), cv = $('#globeCanvas'), nodesBox = $('#globeNodes');
    var moonsBox = $('#planetMoons'), backBtn = $('#planetBack'), replayBtn = $('#introReplay');
    var gdLogo = $('#gdLogo'), gdVendor = $('#gdVendor'), gdMetrics = $('#gdMetrics');
    var gdModels = $('#gdModels'), gdActions = $('#gdActions');
    if (!gx || !cv || !nodesBox) return;

    // 球面/黑洞轨道只展示全部可调用厂商（按站内实际调用消费排序），点击厂商如行星带卫星展开该厂热门模型
    var spendList = (usage && Array.isArray(usage.home_models) && usage.home_models.length)
      ? usage.home_models
      : ((usage && Array.isArray(usage.rank)) ? usage.rank : []);
    var spendRankMap = {};
    spendList.forEach(function (nm, i) { spendRankMap[nm] = i; });

    function baseKey(name) {
      return String(name).toLowerCase()
        .replace(/-(t|eco|line\d+|value\d*|per-video(-value\d*)?|official-value\d*)$/g, '')
        .replace(/-(face|flash)-t$/g, '');
    }
    function shortModelName(name) {
      return String(name)
        .replace(/-face-per-video-value\d*$/i, '')
        .replace(/-per-video(-value\d*)?$/i, '')
        .replace(/-official-value\d*$/i, '');
    }
    function shortBadge(m) {
      if (m.ratio != null && m.ratio > 0 && m.ratio < 1 && !m.ultraOnly) {
        return zhe(m.ratio) + (window.SH_LANG === 'en' ? 'x' : ' 折');
      }
      if (m.prices && m.prices.length) return fmtOur(m.prices[0].our);
      return '';
    }

    var vOrder = {};
    if (usage && Array.isArray(usage.home)) {
      usage.home.forEach(function (id, i) { vOrder[id] = i; });
    }
    var vList = vendors.slice().sort(function (a, b) {
      var ia = vOrder[a.logo.id] != null ? vOrder[a.logo.id] : 999;
      var ib = vOrder[b.logo.id] != null ? vOrder[b.logo.id] : 999;
      if (ia !== ib) return ia - ib;
      var ra = Math.min.apply(null, a.models.map(function (m) { return spendRankMap[m.name] != null ? spendRankMap[m.name] : 9999; }));
      var rb = Math.min.apply(null, b.models.map(function (m) { return spendRankMap[m.name] != null ? spendRankMap[m.name] : 9999; }));
      return ra - rb || b.models.length - a.models.length;
    }).slice(0, window.innerWidth <= 640 ? 14 : 18);

    if (!vList.length) {
      // 没有任何厂商可展示：先画的黑洞停在当前这一帧
      if (earlyBh) { earlyBh.handoff(); earlyBh = null; }
      root.classList.remove('bh-intro-lock', 'bh-intro-ready'); hero.classList.add('ready'); return;
    }

    /* 内圈半径是外圈的几成。再小图标就压到黑洞上了，再大内外圈会挤在一起。 */
    var ORBIT_INNER = 0.72;

    var selVendor = vList[0];
    var focusedVendor = null, selMoon = null;
    var moonNodes = [], moonExpandStart = 0, moonPhase = 0;
    var vendorNodes = [];
    nodesBox.innerHTML = '';

    // 全部可调用厂商沿黑洞外围引力轨道公转：内外两条同心轨道，和吸积盘在同一个平面上。
    // 调用金额高的前一半放内圈（vList 已按金额排好）；一圈分成 N 格，内外圈一格隔一格错开，
    // 整圈一起转，相邻两家始终隔着一格（原来两条轨道上下错开，在左右两端交叉，图标会整个叠住）。
    var nV = vList.length, nInner = Math.ceil(nV / 2);
    vList.forEach(function (v, idx) {
      var inner = idx < nInner;
      var slot = inner ? idx * 2 : (idx - nInner) * 2 + 1;
      var orbitAngle = (slot / Math.max(1, nV)) * Math.PI * 2 + 0.18;
      var radiusScale = inner ? ORBIT_INNER : 1.0;

      // 该厂商下按站内真实消费排序的 Top 6 去重代表模型（供行星带卫星展开）
      var sortedMs = v.models.slice().sort(function (a, b) {
        var ra = spendRankMap[a.name] != null ? spendRankMap[a.name] : 9999;
        var rb = spendRankMap[b.name] != null ? spendRankMap[b.name] : 9999;
        return ra - rb || (b.offOut || b.offReq || -1) - (a.offOut || a.offReq || -1);
      });
      var satMs = [], seen = {};
      sortedMs.forEach(function (m) {
        if (satMs.length >= 6) return;
        var bk = baseKey(m.name);
        if (seen[bk]) return;
        seen[bk] = 1;
        satMs.push(m);
      });
      if (satMs.length < 3) {
        sortedMs.forEach(function (m) {
          if (satMs.length < 5 && satMs.indexOf(m) < 0) satMs.push(m);
        });
      }
      var minRatio = null;
      v.models.forEach(function (m) {
        if (m.ratio != null && m.ratio > 0 && m.ratio < 1 && !m.ultraOnly) {
          if (minRatio == null || m.ratio < minRatio) minRatio = m.ratio;
        }
      });

      var vb = document.createElement('button');
      vb.type = 'button';
      vb.className = 'gl-vnode';
      vb.setAttribute('data-vendor', v.logo.id);
      vb.setAttribute('aria-label', vname(v.logo) + ' · ' + v.models.length + ' 款模型');
      vb.innerHTML =
        '<span class="gl-vbadge" aria-hidden="true">' + logoInner(v.logo) + '</span>' +
        '<span class="gl-vlabel">' + esc(vname(v.logo)) + '</span>';
      vb.addEventListener('click', function () {
        if (focusedVendor && focusedVendor.logo.id === v.logo.id) {
          unfocusVendor();
        } else {
          focusVendor(v);
        }
      });
      nodesBox.appendChild(vb);
      vendorNodes.push({
        el: vb, vendor: v, topMs: satMs.slice(0, 3), satMs: satMs, minRatio: minRatio,
        angle: orbitAngle, rScale: radiusScale, rxOff: 0, ryOff: 0,
        labelLen: vname(v.logo).length
      });
    });
    inlineSvgs(nodesBox);

    var VISUAL_VENDORS = { midjourney: 1, kling: 1, doubao: 1, gemini: 1, stability: 1, flux: 1, qwen: 1, openai: 1, minimax: 1, suno: 1 };
    var VISUAL_MODEL_RE = /(?:seedance|seedream|seededit|seedvr|kling|wan\d|wan-|wanx|veo|sora|hailuo|mj[_-\d]|midjourney|niji|image|imagen|banana|dall-e|flux|suno|lyria|flow-music|seed-audio|cogview|cogvideo|kolors|stable-diffusion|sdxl|sd3|happywan|happy-horse|happyhorse|minimax-h3|video)/i;
    function isVisualTarget(v, m) {
      if (m && VISUAL_MODEL_RE.test(m.name || '')) return true;
      var id = v && v.logo && String(v.logo.id || '').toLowerCase();
      if (id && VISUAL_VENDORS[id]) {
        if (id === 'midjourney' || id === 'kling' || id === 'doubao' || id === 'gemini' || id === 'stability' || id === 'flux' || id === 'suno') return true;
        if (v && Array.isArray(v.models) && v.models.some(function (x) { return VISUAL_MODEL_RE.test(x.name || ''); })) return true;
      }
      return false;
    }

    function renderDock(v, m) {
      if (!v) return;
      var vn = vendorNodes.filter(function (x) { return x.vendor.logo.id === v.logo.id; })[0];
      var l = v.logo;
      var en = window.SH_LANG === 'en';
      var showCanvas = isVisualTarget(v, m);
      if (gdLogo) { gdLogo.innerHTML = logoInner(l); inlineSvgs(gdLogo); }

      if (m) {
        // 选中了具体模型卫星：展示实时价格、折扣、一键复制、模型广场直达，生图/视频厂商额外提供无限画布直达
        if (gdVendor) gdVendor.textContent = m.name;
        var cut = m.ratio != null && m.ratio < 1 && !m.ultraOnly;
        if (gdMetrics) {
          var mt = [];
          if (cut) mt.push('<span class="gd-save">' + (en ? (zhe(m.ratio) + 'x') : (zhe(m.ratio) + ' 折')) + '</span>');
          if (scoreOf[m.name] != null) mt.push('<span class="gd-count">' + (en ? 'IQ ' : '智商 ') + scoreOf[m.name].toFixed(1) + '</span>');
          if (uptimeOf[m.name] != null) mt.push('<span class="gd-count">' + (uptimeOf[m.name] === 100 ? '100' : uptimeOf[m.name].toFixed(1)) + '%</span>');
          gdMetrics.innerHTML = mt.join('');
        }
        if (gdModels) {
          if (m.prices && m.prices.length) {
            gdModels.innerHTML = '<div class="gd-price-row">' + m.prices.map(function (p) {
              var lab = p.unit === 'token' ? p.label + '/M' : p.label;
              var ourD = ourVal(p.our), offD = offVal(p.off, m);
              var showOff = cut || (offD > ourD * 1.02);
              return '<span class="gd-price-pill"><span>' + esc(lab) + '</span><b>' + fmtAmount(ourD) + '</b>' + (showOff ? '<s>' + fmtAmount(offD) + '</s>' : '') + '</span>';
            }).join('') + '</div>';
          } else {
            gdModels.innerHTML = '<div class="gd-price-row"><span class="gd-price-pill"><span>' + (en ? 'Pricing' : '价格') + '</span><b>' + (en ? 'See hub' : '见模型广场') + '</b></span></div>';
          }
        }
        if (gdActions) {
          gdActions.innerHTML =
            '<button type="button" class="gd-link" data-copy-model="' + esc(m.name) + '">' + (en ? 'Copy' : '复制') + '</button>' +
            '<a class="gd-link" target="_blank" rel="noopener" href="https://www.savorheart.com/pricing?m=' + encodeURIComponent(m.name) + '">' + (en ? 'Details →' : '查价 →') + '</a>' +
            (showCanvas ? '<a class="gd-link gd-link-accent" target="_blank" rel="noopener" href="https://www.savorheart.com/canvas/">' + (en ? 'Try Canvas →' : '去无限画布体验 →') + '</a>' : '');
        }
      } else {
        // 默认态：展示选中厂商概览 + Top 3 热门模型直达（生图/视频厂商同时附带去无限画布体验按钮）
        if (gdVendor) gdVendor.textContent = vname(l);
        if (gdMetrics) {
          var vmt = [];
          if (vn && vn.minRatio != null) {
            vmt.push('<span class="gd-save">' + (en ? (zhe(vn.minRatio) + 'x from') : (zhe(vn.minRatio) + ' 折起')) + '</span>');
          }
          vmt.push('<span class="gd-count">' + v.models.length + (en ? ' live models' : ' 款在售模型') + '</span>');
          gdMetrics.innerHTML = vmt.join('');
        }
        if (gdModels && vn) {
          gdModels.innerHTML = vn.topMs.map(function (tm) {
            return '<a class="gd-mchip" target="_blank" rel="noopener" href="https://www.savorheart.com/pricing?m=' + encodeURIComponent(tm.name) + '" title="' + esc(tm.name) + '">' + esc(tm.name) + '</a>';
          }).join('');
        }
        if (gdActions) {
          var qv = (l && (l.name || l.id)) || '';
          gdActions.innerHTML =
            (showCanvas ? '<a class="gd-link gd-link-accent" target="_blank" rel="noopener" href="https://www.savorheart.com/canvas/">' + (en ? 'Try Canvas →' : '去无限画布体验 →') + '</a>' : '') +
            '<a class="gd-link" target="_blank" rel="noopener" href="https://www.savorheart.com/pricing?vendor=' + encodeURIComponent(qv) + '">' +
            (en ? 'Explore →' : '查看全部 →') + '</a>';
        }
      }

      vendorNodes.forEach(function (n) {
        n.el.classList.toggle('on', n.vendor.logo.id === v.logo.id);
        n.el.classList.toggle('planet-center', !!focusedVendor && n.vendor.logo.id === focusedVendor.logo.id);
      });
      moonNodes.forEach(function (mn) {
        mn.el.classList.toggle('on', !!m && mn.model.name === m.name);
      });
    }

    if (gdActions) {
      gdActions.addEventListener('click', function (e) {
        var cp = e.target.closest('[data-copy-model]');
        if (cp) copy(cp.getAttribute('data-copy-model'), cp);
      });
    }

    function focusVendor(v) {
      var vn = vendorNodes.filter(function (x) { return x.vendor.logo.id === v.logo.id; })[0];
      if (!vn) return;
      selVendor = v;
      focusedVendor = v;
      selMoon = vn.satMs[0] || null;
      gx.classList.add('focused');
      if (backBtn) backBtn.hidden = false;
      moonExpandStart = performance.now();
      moonPhase = 0;

      // 生成绕该厂商行星公转的 5~6 颗模型卫星胶囊
      moonNodes = [];
      if (moonsBox) {
        moonsBox.innerHTML = '';
        var list = vn.satMs.slice(0, window.innerWidth <= 600 ? 4 : 6);
        list.forEach(function (m, idx) {
          var b = document.createElement('button');
          b.type = 'button';
          b.className = 'gl-moon';
          b.title = m.name;
          var bd = shortBadge(m);
          b.innerHTML =
            '<span class="gl-mdot" aria-hidden="true"></span>' +
            '<span class="gl-mname">' + esc(shortModelName(m.name)) + '</span>' +
            (bd ? '<span class="gl-mtag">' + esc(bd) + '</span>' : '');
          b.addEventListener('click', function (ev) {
            ev.stopPropagation();
            selMoon = m;
            renderDock(focusedVendor, selMoon);
          });
          moonsBox.appendChild(b);
          moonNodes.push({
            el: b,
            model: m,
            baseAngle: (idx / Math.max(1, list.length)) * Math.PI * 2 - Math.PI * 0.42,
            ringScale: idx % 2 === 0 ? 1.0 : 0.86
          });
        });
      }
      renderDock(focusedVendor, selMoon);
      kick();
    }

    function unfocusVendor() {
      if (!focusedVendor) return;
      focusedVendor = null;
      selMoon = null;
      gx.classList.remove('focused');
      if (backBtn) backBtn.hidden = true;
      moonNodes = [];
      if (moonsBox) moonsBox.innerHTML = '';
      renderDock(selVendor, null);
      kick();
    }

    if (backBtn) backBtn.addEventListener('click', function (e) { e.stopPropagation(); unfocusVendor(); });
    gx.addEventListener('click', function (e) {
      if (focusedVendor && !e.target.closest('button, a')) unfocusVendor();
    });
    window.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && focusedVendor) unfocusVendor();
    });

    // 广义相对论实时黑洞渲染器（总像素封顶 48 万，见 BH_STAGE_OPTS + 丝绸抗锯齿 + 智能帧率护航）
    // 接手脚本一开始就在画的那个渲染器（同一张 canvas 只能有一个 WebGL 上下文）；播开屏动画时没有先画，这里才创建
    var early = earlyBh ? earlyBh.handoff() : null;
    var bhRenderer = earlyBh ? earlyBh.renderer : (window.createBlackHoleRenderer ? window.createBlackHoleRenderer(cv, 700, BH_STAGE_OPTS) : null);
    earlyBh = null;
    var dockEl = $('#globeDock');
    var rotY = 0.28, rotX = 0.225, velY = 0.0022, velX = 0, simTime = 2.4;
    if (early) { rotY = early.rotY; simTime = early.simTime; }
    var bhPulse = 0, ejectWaiting = false, ejectActive = false, ejectStartTs = 0;
    var lastTs = 0, lastBhRender = 0, bhSkipTick = 0;
    // 自动降档用：上一帧的时间戳、这台屏幕的正常帧间隔（取见过的最小值）、黑洞是不是刚画过
    var prevRaf = 0, baseGap = Infinity, gapSeen = 0, bhMeasure = false;
    var dragging = false, down = null, moved = false, paused = !!reduce;
    var visible = true, running = false, raf = 0;

    function easeOutBack(u) {
      var s = 1.38, t = u - 1;
      return 1 + t * t * ((s + 1) * t + s);
    }
    function easeOutCubic(u) { return 1 - Math.pow(1 - u, 3); }
    function easeInOutCubic(u) { return u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2; }

    var toggle = $('#orbitToggle');
    function syncToggle() {
      if (!toggle) return;
      var label = paused ? '继续自转' : '暂停自转';
      toggle.title = label;
      toggle.setAttribute('aria-label', label);
      hero.classList.toggle('orbit-paused', paused);
    }
    syncToggle();
    if (toggle) {
      toggle.addEventListener('click', function () {
        paused = !paused;
        velY = paused ? 0 : 0.0022;
        velX = 0;
        syncToggle();
        kick();
      });
    }
    if (replayBtn) {
      replayBtn.addEventListener('click', function (e) {
        e.stopPropagation();
        unfocusVendor();
        stop();
        runDailyBlackHoleIntro({ play: true, force: true });
      });
    }

    function drawFrame(ts, forceBh) {
      var w = gx.clientWidth, h = gx.clientHeight;
      if (!w || !h) return;
      var now = ts || performance.now();
      var dtSec = lastTs ? clamp((now - lastTs) * 0.001, 0, 0.05) : 0.016;
      lastTs = now;

      if (!dragging && !paused) {
        // 按经过的时间走，不按帧数走：原来每帧加一个固定角度，144Hz 的屏幕会比 60Hz 的转快两倍多
        var f60 = dtSec * 60, ease = 1 - Math.pow(0.965, f60);
        rotY += velY * f60;
        rotX += velX * f60;
        velY += (0.0020 - velY) * ease;
        velX *= Math.pow(0.90, f60);
        simTime += dtSec * 0.92;
        if (focusedVendor) moonPhase += dtSec * 0.22;
      }
      if (bhPulse > 0.002) bhPulse *= Math.pow(0.14, dtSec);
      else bhPulse = 0;

      var dark = root.classList.contains('dark');
      var pal = root.getAttribute('data-palette') || 'default';

      // 1) 智能节流渲染真实黑洞（巡航 ~36fps 极低功耗护航轻薄本风扇，拖拽/脉动时自动解锁满帧，聚焦行星降至 ~9fps）
      if (bhRenderer && !ejectWaiting) {
        var minInterval = focusedVendor ? 110 : (bhRenderer.isLowPerf && bhRenderer.isLowPerf() ? 42 : 28);
        if (forceBh || dragging || bhPulse > 0.02 || (now - lastBhRender >= minInterval)) {
          lastBhRender = now;
          bhRenderer.resize(cv.clientWidth || w, cv.clientHeight || h);
          bhRenderer.render({
            diskPhase: simTime,
            yaw: rotY,
            tilt: rotX,
            pal: pal,
            dark: dark,
            pulse: bhPulse,
            vignette: 1.0,
            diskSpread: 1.0,
            diskDensity: 1.0,
            diskTemp: 1.0,
            igniteArc: 1.0,
            shockWave: 0.0,
            starVis: 1.0
          });
          bhMeasure = true;   // GPU 画不画得动，看下一帧来得晚不晚（loop 里量）
        }
      }

      var cx = w * 0.5, cy = h * 0.50;

      // 2) 若已点开某家厂商 -> 行星居中放大，具体热门模型如卫星环绕公转！
      if (focusedVendor) {
        for (var fi = 0; fi < vendorNodes.length; fi++) {
          var fvn = vendorNodes[fi];
          var isCenter = fvn.vendor.logo.id === focusedVendor.logo.id;
          if (isCenter) {
            fvn.el.style.transform = 'translate3d(' + cx.toFixed(1) + 'px,' + cy.toFixed(1) + 'px,0) translate(-50%,-50%) scale(1)';
            fvn.el.style.opacity = '1';
            fvn.el.style.setProperty('--lbl-op', '1');
            fvn.el.style.zIndex = '80';
            fvn.el.style.pointerEvents = 'auto';
          } else {
            fvn.el.style.opacity = '0';
            fvn.el.style.pointerEvents = 'none';
          }
        }
        var expSec = (now - moonExpandStart) * 0.001;
        var mRx = Math.min(w * 0.36, 206);
        var mRy = Math.min(h * 0.33, 146);
        var mProj = [];
        for (var mi = 0; mi < moonNodes.length; mi++) {
          var mn = moonNodes[mi];
          var mu = clamp((expSec - mi * 0.045) / 0.52, 0, 1);
          var me = easeOutBack(mu);
          var ang = mn.baseAngle + moonPhase;
          var mx = cx + Math.cos(ang) * mRx * mn.ringScale * me;
          var my = clamp(cy + Math.sin(ang) * mRy * mn.ringScale * me, 46, h - 38);
          mProj.push({ mn: mn, x: mx, y: my, u: mu, hw: Math.max(66, (mn.el.offsetWidth || 136) * 0.5 + 6), hh: 20 });
        }
        // 卫星间轻量防重叠
        for (var it2 = 0; it2 < 3; it2++) {
          for (var a = 0; a < mProj.length; a++) {
            for (var b = a + 1; b < mProj.length; b++) {
              var mdx = mProj[b].x - mProj[a].x, mdy = mProj[b].y - mProj[a].y;
              var mox = (mProj[a].hw + mProj[b].hw) - Math.abs(mdx);
              var moy = (mProj[a].hh + mProj[b].hh) - Math.abs(mdy);
              if (mox > 0 && moy > 0) {
                var pyShift = (moy * 0.5 + 2) * (mdy >= 0 ? 1 : -1);
                mProj[a].y = clamp(mProj[a].y - pyShift, 46, h - 38);
                mProj[b].y = clamp(mProj[b].y + pyShift, 46, h - 38);
              }
            }
          }
        }
        for (var mk = 0; mk < mProj.length; mk++) {
          var mp = mProj[mk];
          var msc = 0.25 + 0.75 * easeOutCubic(mp.u);
          mp.mn.el.style.transform = 'translate3d(' + mp.x.toFixed(1) + 'px,' + mp.y.toFixed(1) + 'px,0) translate(-50%,-50%) scale(' + msc.toFixed(3) + ')';
          mp.mn.el.style.opacity = clamp(mp.u * 2.2, 0, 1).toFixed(2);
          mp.mn.el.style.zIndex = String(mp.mn.el.classList.contains('on') ? 90 : 84);
        }
        return;
      }

      // 3) 正常巡航态：全部可调用厂商沿黑洞外缘引力轨道优雅公转（含开场吐出入轨动画）
      var orbitRx = Math.min(w * 0.45, 294);
      var orbitRy = Math.min(h * 0.36, 178);
      // 轨道压得多扁跟着俯视角走；拖到从下往上看时（sinTilt 变负）前后跟着吸积盘一起翻面，
      // 正侧面附近用一小段过渡接上，不会突然跳一下
      var sinTilt = Math.sin(rotX + 0.12);
      var squash = clamp(0.34 * clamp(sinTilt / 0.10, -1, 1) + 1.1 * sinTilt, -0.90, 0.90);
      // 整条轨道跟吸积盘朝同一边歪：WebGL 黑洞是右高左低（着色器里 roll = -0.185，那边纵轴朝上），
      // 原来这里照页面坐标（纵轴朝下）转了 +0.185，结果成了右低左高，和盘面交叉成一个 X。
      // 不支持 WebGL 时的简易黑洞本来就是右低左高，保持原样。
      var rollA = (bhRenderer && bhRenderer.mode === '2d') ? 0.185 : -0.185;
      var cosRoll = Math.cos(rollA), sinRoll = Math.sin(rollA);
      var holeShieldR = Math.min(w, h) * 0.22;

      var ejectElapsed = ejectActive ? (now - ejectStartTs) * 0.001 : 0;
      var allEjected = true;

      var proj = [];
      for (var vi = 0; vi < vendorNodes.length; vi++) {
        var vn = vendorNodes[vi];
        if (ejectWaiting) {
          vn.el.style.opacity = '0';
          vn.el.style.pointerEvents = 'none';
          continue;
        }
        var ejR = 1, ejSpin = 0, ejScale = 1, ejOp = 1;
        if (ejectActive) {
          var delay = vi * 0.042;
          var dur = 0.88;
          var u = clamp((ejectElapsed - delay) / dur, 0, 1);
          if (u < 1) allEjected = false;
          ejR = easeOutBack(u);
          ejSpin = -(1 - u) * (1 - u) * 1.55;
          ejScale = 0.14 + 0.86 * easeOutCubic(u);
          ejOp = clamp(u * 2.5, 0, 1);
        }

        // 厂商跟着镜头的自转角 rotY 一起转（前面往左、后面往右），和画面上星星飘的方向一致。
        // 12-16 试过让厂商反过来顺着盘面气流的速度方向转，用户一眼看出和别的粒子反了，改回来了，别再动这个方向。
        var a2 = vn.angle + rotY + ejSpin;
        var oz = Math.sin(a2);                       // > 0 在黑洞前面，< 0 在后面
        var ox = Math.cos(a2) * orbitRx * vn.rScale * ejR;
        var oy = oz * orbitRy * squash * vn.rScale * ejR;
        var rx = ox * cosRoll - oy * sinRoll;
        var ry = ox * sinRoll + oy * cosRoll;
        var px = cx + rx;
        var py = clamp(cy + ry, 34, h - 38);
        var vd = (oz + 1) * 0.5;
        var isSel = selVendor && vn.vendor.logo.id === selVendor.logo.id;
        var distToHole = Math.hypot(px - cx, py - cy);
        // 转到黑洞背后：越靠近黑洞越淡，整颗躲到后面才完全看不见，出来时再慢慢亮起来（原来是到线就突然消失 / 突然出现）
        var occluded = 1.0;
        if (!ejectActive && oz < 0) {
          var edge = clamp((distToHole - holeShieldR * 0.82) / (holeShieldR * 0.36), 0, 1);
          occluded = 1 - clamp(-oz / 0.10, 0, 1) * (1 - edge * edge * (3 - 2 * edge));
        }

        var sc0 = (0.70 + vd * 0.30) * ejScale;
        var baseOp0 = isSel ? 1 : clamp(0.18 + Math.pow(vd, 1.35) * 0.84, 0.16, 1);
        var op0 = baseOp0 * occluded * ejOp;
        proj.push({
          vn: vn, vd: vd, oz: oz, isSel: isSel, occluded: occluded,
          ejScale: ejScale, ejOp: ejOp, sc: sc0, op: op0,
          px: px, py: py, txOff: 0, tyOff: 0,
          hw: Math.max(38, Math.min(64, (vn.labelLen || 6) * 5.2 + 16)) * sc0,
          hh: 31 * sc0
        });
      }
      if (ejectWaiting) return;
      if (ejectActive && allEjected) ejectActive = false;

      // 轻量屏幕空间平滑防重叠排斥：只对前景可见标签做柔和推开，并经时间阻尼 lerp 消除抖动，确保文字胶囊清晰不互踩
      if (!ejectActive) {
        for (var repIt = 0; repIt < 2; repIt++) {
          for (var ra = 0; ra < proj.length; ra++) {
            var pa = proj[ra];
            if (pa.op < 0.28 && !pa.isSel) continue;
            for (var rb = ra + 1; rb < proj.length; rb++) {
              var pb = proj[rb];
              if (pb.op < 0.28 && !pb.isSel) continue;
              var ax = pa.px + pa.txOff, ay = pa.py + pa.tyOff;
              var bx = pb.px + pb.txOff, by = pb.py + pb.tyOff;
              var dxr = bx - ax, dyr = by - ay;
              var oxr = (pa.hw + pb.hw) - Math.abs(dxr);
              var oyr = (pa.hh + pb.hh) - Math.abs(dyr);
              if (oxr > 0 && oyr > 0) {
                var wA = pa.isSel ? 0.25 : (pb.isSel ? 0.75 : (pa.vd > pb.vd ? 0.38 : 0.62));
                var wB = 1 - wA;
                if (oyr < oxr * 0.9) {
                  var syPush = (oyr + 3) * 0.52 * (dyr >= 0 ? 1 : -1);
                  pa.tyOff = clamp(pa.tyOff - syPush * wA, -28, 28);
                  pb.tyOff = clamp(pb.tyOff + syPush * wB, -28, 28);
                } else {
                  var sxPush = (oxr + 4) * 0.45 * (dxr >= 0 ? 1 : -1);
                  pa.txOff = clamp(pa.txOff - sxPush * wA, -28, 28);
                  pb.txOff = clamp(pb.txOff + sxPush * wB, -28, 28);
                }
              }
            }
          }
        }
      }

      var smoothOff = 1 - Math.pow(0.08, dtSec);
      var padX = Math.min(46, w * 0.10), padY = 34;
      for (var k = 0; k < proj.length; k++) {
        var it = proj[k];
        it.vn.rxOff = lerp(it.vn.rxOff || 0, it.txOff, smoothOff);
        it.vn.ryOff = lerp(it.vn.ryOff || 0, it.tyOff, smoothOff);
        var fx = clamp(it.px + it.vn.rxOff, padX, w - padX);
        var fy = clamp(it.py + it.vn.ryOff, padY, h - 38);
        var sc = it.sc;
        var op = it.op;
        var lblOp = (it.isSel ? 1 : clamp((it.vd - 0.36) / 0.28, 0, 1)) * it.occluded * it.ejOp;

        it.vn.el.style.transform = 'translate3d(' + fx.toFixed(1) + 'px,' + fy.toFixed(1) + 'px,0) translate(-50%,-50%) scale(' + sc.toFixed(3) + ')';
        it.vn.el.style.opacity = op.toFixed(2);
        it.vn.el.style.setProperty('--lbl-op', lblOp.toFixed(2));
        it.vn.el.style.zIndex = Math.round(it.vd * 30) + (it.isSel ? 50 : 5);
        it.vn.el.style.pointerEvents = (op > 0.36 || it.isSel) ? 'auto' : 'none';
      }
    }

    function triggerVendorEject(syncState, soft) {
      if (syncState) {
        simTime = syncState.time;
        rotY = syncState.yaw;
        rotX = syncState.tilt;
      }
      ejectWaiting = false;
      ejectActive = true;
      ejectStartTs = performance.now();
      // soft：平常加载时厂商数据晚到的入场，脉动和加速都收着点；开屏动画收尾用原来的力度
      bhPulse = soft ? 0.30 : 0.82;
      velY = soft ? 0.0058 : 0.011;
      drawFrame(ejectStartTs, true);
      kick();
      setTimeout(function () {
        if (dockEl) dockEl.classList.remove('dock-hidden');
      }, 360);
    }

    // 沉浸重播 / ?intro=1 主动触发的全屏黑洞吞噬开场动画
    function runDailyBlackHoleIntro(cfg) {
      window.__SH_BH_INTRO_STARTED = true;
      root.classList.add('bh-intro-active', 'bh-intro-lock');
      try {
        var openDlgs = document.querySelectorAll('dialog.hn-dlg[open]');
        for (var di0 = 0; di0 < openDlgs.length; di0++) openDlgs[di0].close();
      } catch (_) {}
      try { if (cfg && cfg.today) localStorage.setItem('sh_bh_intro_v9_day', cfg.today); } catch (_) {}

      ejectWaiting = true;
      if (dockEl) dockEl.classList.add('dock-hidden');
      vendorNodes.forEach(function (vn) { vn.el.style.opacity = '0'; vn.el.style.pointerEvents = 'none'; });

      var en = window.SH_LANG === 'en';
      var overlay = document.createElement('div');
      overlay.className = 'bh-intro';
      overlay.setAttribute('role', 'dialog');
      overlay.setAttribute('aria-label', en ? 'Black hole opening animation' : '黑洞引力汇聚开场动画');
      overlay.innerHTML =
        '<div class="bh-intro-bg"></div>' +
        '<div class="bh-intro-stage"><canvas class="bh-intro-bh" aria-hidden="true"></canvas></div>' +
        '<canvas class="bh-intro-trails" aria-hidden="true"></canvas>' +
        '<div class="bh-intro-nodes" aria-hidden="true"></div>' +
        '<div class="bh-intro-cap">' + (en ? 'CONVERGING EVERY FRONTIER MIND' : '汇聚所有前沿心智') + '</div>' +
        '<button type="button" class="bh-intro-skip">' + (en ? 'Skip →' : '跳过动画 →') + '</button>';
      document.body.appendChild(overlay);
      root.classList.add('bh-intro-ready');

      var bgEl = $('.bh-intro-bg', overlay);
      var stageEl = $('.bh-intro-stage', overlay);
      var bhCv = $('.bh-intro-bh', overlay);
      var trailCv = $('.bh-intro-trails', overlay);
      var inNodesBox = $('.bh-intro-nodes', overlay);
      var capEl = $('.bh-intro-cap', overlay);
      var skipBtn = $('.bh-intro-skip', overlay);

      // 全屏自适应 WebGL 黑洞（高清 620px 缓冲 + 丝绸抗锯齿，轻薄本核显依旧满帧无压力）
      var introBh = window.createBlackHoleRenderer ? window.createBlackHoleRenderer(bhCv, 620) : null;
      var tctx = trailCv.getContext('2d');

      // 真随机打乱厂商顺序，从屏幕四面八方边缘外以混沌角度高速切入，进入强引力区后被吸积盘参考系拖拽卷入同向螺旋撕裂吞噬！
      var shuffled = vList.slice();
      for (var si = shuffled.length - 1; si > 0; si--) {
        var sj = Math.floor(Math.random() * (si + 1));
        var tmp = shuffled[si]; shuffled[si] = shuffled[sj]; shuffled[sj] = tmp;
      }

      var vw0 = window.innerWidth, vh0 = window.innerHeight;
      var minSide0 = Math.min(vw0, vh0);
      var cx0 = vw0 * 0.5, cy0 = vh0 * 0.5;

      function spawnFromEdge(edgeHint, speedMul) {
        var edge = edgeHint != null ? edgeHint : Math.floor(Math.random() * 4);
        var pad = 44;
        var sx, sy;
        if (edge === 0) { sx = Math.random() * vw0; sy = -pad; }
        else if (edge === 1) { sx = vw0 + pad; sy = Math.random() * vh0; }
        else if (edge === 2) { sx = Math.random() * vw0; sy = vh0 + pad; }
        else { sx = -pad; sy = Math.random() * vh0; }

        var dx = cx0 - sx, dy = cy0 - sy;
        var dist = Math.hypot(dx, dy) || 1;
        var ux = dx / dist, uy = dy / dist;
        var tx = -uy, ty = ux;
        // 边缘初速度保持四面八方混沌方向（顺逆混合、偏心大弧与直冲并存），进强引力区后再被 Kerr 旋涡卷成同向吸积流
        var dir = Math.random() > 0.35 ? 1 : -1;
        var vBase = minSide0 * (0.70 + Math.random() * 0.58) * (speedMul || 1);
        var vRad = vBase * (0.40 + Math.random() * 0.54);
        var vTan = vBase * (0.44 + Math.random() * 0.80) * dir;
        return { x: sx, y: sy, vx: ux * vRad + tx * vTan, vy: uy * vRad + ty * vTan };
      }

      var swallowItems = shuffled.map(function (v, idx) {
        var el = document.createElement('div');
        el.className = 'bh-in-node';
        el.innerHTML = logoInner(v.logo);
        inNodesBox.appendChild(el);
        var sp = spawnFromEdge((idx + Math.floor(Math.random() * 2)) % 4, 1.0);
        return {
          el: el,
          x: sp.x, y: sp.y, vx: sp.vx, vy: sp.vy,
          delay: 0.16 + Math.random() * 1.08,
          sizeMul: 0.80 + Math.random() * 0.40,
          active: false,
          swallowed: false,
          age: 0,
          trail: []
        };
      });
      inlineSvgs(inNodesBox);

      // 52 颗深空星尘流光：0.02s 率先从四面八方涌向漆黑虚空中心，先锋粒子撞击 ISCO 触发吸积盘第一缕电弧点火！
      var dustList = [];
      for (var di = 0; di < 52; di++) {
        var dsp = spawnFromEdge(di % 4, di < 12 ? 1.48 : 1.15);
        dustList.push({
          x: dsp.x, y: dsp.y, vx: dsp.vx, vy: dsp.vy,
          delay: di < 12 ? (0.01 + Math.random() * 0.14) : (0.16 + Math.random() * 1.42),
          r: 1.0 + Math.random() * 2.2,
          swallowed: false,
          age: 0,
          trail: []
        });
      }
      var sparks = [];
      var blastParticles = [];
      var detonated = false;
      var warmedSprites = false, warmedSteady = false, introBhActive = true;
      var glowPack = null, glowSpritePal = '';

      function makePinSprite(coreHex, midRGBA, outerRGBA) {
        var sc = document.createElement('canvas');
        sc.width = 28; sc.height = 28;
        var g = sc.getContext('2d');
        var gr = g.createRadialGradient(14, 14, 0, 14, 14, 14);
        gr.addColorStop(0.0, coreHex);
        gr.addColorStop(0.11, coreHex);
        gr.addColorStop(0.28, midRGBA);
        gr.addColorStop(0.62, outerRGBA);
        gr.addColorStop(1.0, 'rgba(0,0,0,0)');
        g.fillStyle = gr;
        g.fillRect(0, 0, 28, 28);
        return sc;
      }
      function makeDiamondSprite(coreHex, midRGBA, outerRGBA) {
        var sc = document.createElement('canvas');
        sc.width = 48; sc.height = 48;
        var g = sc.getContext('2d');
        var gr = g.createRadialGradient(24, 24, 0, 24, 24, 14);
        gr.addColorStop(0.0, coreHex);
        gr.addColorStop(0.20, midRGBA);
        gr.addColorStop(0.60, outerRGBA);
        gr.addColorStop(1.0, 'rgba(0,0,0,0)');
        g.fillStyle = gr;
        g.fillRect(0, 0, 48, 48);
        // 纤细菱形四芒星芒（珠宝切割感，零硬边！）
        g.save();
        g.translate(24, 24);
        var gh = g.createLinearGradient(-22, 0, 22, 0);
        gh.addColorStop(0, 'rgba(0,0,0,0)');
        gh.addColorStop(0.42, midRGBA);
        gh.addColorStop(0.50, coreHex);
        gh.addColorStop(0.58, midRGBA);
        gh.addColorStop(1, 'rgba(0,0,0,0)');
        g.fillStyle = gh;
        g.beginPath();
        g.moveTo(-22, 0); g.quadraticCurveTo(0, -1.6, 22, 0); g.quadraticCurveTo(0, 1.6, -22, 0);
        g.fill();
        var gv = g.createLinearGradient(0, -22, 0, 22);
        gv.addColorStop(0, 'rgba(0,0,0,0)');
        gv.addColorStop(0.42, midRGBA);
        gv.addColorStop(0.50, coreHex);
        gv.addColorStop(0.58, midRGBA);
        gv.addColorStop(1, 'rgba(0,0,0,0)');
        g.fillStyle = gv;
        g.beginPath();
        g.moveTo(0, -22); g.quadraticCurveTo(1.6, 0, 0, 22); g.quadraticCurveTo(-1.6, 0, 0, -22);
        g.fill();
        g.restore();
        return sc;
      }
      function makeBokehSprite(midRGBA, outerRGBA) {
        var sc = document.createElement('canvas');
        sc.width = 56; sc.height = 56;
        var g = sc.getContext('2d');
        var gr = g.createRadialGradient(28, 28, 0, 28, 28, 28);
        gr.addColorStop(0.0, midRGBA);
        gr.addColorStop(0.45, outerRGBA);
        gr.addColorStop(1.0, 'rgba(0,0,0,0)');
        g.fillStyle = gr;
        g.fillRect(0, 0, 56, 56);
        return sc;
      }
      function getGlowPack(pal) {
        if (glowPack && glowSpritePal === pal) return glowPack;
        glowSpritePal = pal;
        var defs = pal === 'claude'
          ? [
              ['#ffffff', 'rgba(255,244,218,0.88)', 'rgba(255,198,116,0.18)'],
              ['#fffaf0', 'rgba(255,192,88,0.84)', 'rgba(242,118,28,0.16)'],
              ['#fff2dd', 'rgba(255,134,48,0.82)', 'rgba(205,58,14,0.14)'],
              ['#fff7e4', 'rgba(255,222,146,0.84)', 'rgba(232,148,54,0.15)']
            ]
          : pal === 'gemini'
          ? [
              ['#ffffff', 'rgba(238,248,255,0.90)', 'rgba(130,200,255,0.18)'],
              ['#f0f9ff', 'rgba(78,186,255,0.86)', 'rgba(48,114,255,0.16)'],
              ['#fdf2ff', 'rgba(232,102,255,0.84)', 'rgba(146,68,255,0.16)'],
              ['#ecfff9', 'rgba(74,238,196,0.86)', 'rgba(42,162,218,0.15)']
            ]
          : [
              ['#ffffff', 'rgba(236,247,255,0.90)', 'rgba(140,206,255,0.18)'],
              ['#eef8ff', 'rgba(86,188,255,0.86)', 'rgba(38,112,255,0.16)'],
              ['#eef3ff', 'rgba(136,166,255,0.84)', 'rgba(66,90,245,0.15)'],
              ['#f4faff', 'rgba(166,232,255,0.86)', 'rgba(76,164,255,0.15)']
            ];
        glowPack = {
          pin: defs.map(function (d) { return makePinSprite(d[0], d[1], d[2]); }),
          star: defs.map(function (d) { return makeDiamondSprite(d[0], d[1], d[2]); }),
          bokeh: defs.map(function (d) { return makeBokehSprite(d[1].replace(/0\.\d+\)/, '0.32)'), d[2]); })
        };
        return glowPack;
      }
      function randGauss() { return (Math.random() + Math.random() + Math.random() - 1.5) * 0.667; }

      var introElapsed = 0, introDiskPhase = 0.4, introYaw = 0.14, introTilt = 0.275, introPulse = 0.0;
      var introLast = 0, lastIntroBh = 0, introBhDrawn = false;
      var finished = false, handedOff = false, introRaf = 0;

      function cleanup(immediate) {
        if (finished) return;
        finished = true;
        if (introRaf) cancelAnimationFrame(introRaf);
        window.removeEventListener('keydown', onKey);
        if (hero) hero.style.transform = '';
        if (introBh) {
          var staleBh = introBh;
          introBh = null;
          bhCv.width = 1; bhCv.height = 1;
          setTimeout(function () { if (staleBh.dispose) staleBh.dispose(); }, 1400);
        }
        if (overlay.parentNode) overlay.parentNode.removeChild(overlay);
        root.classList.remove('bh-intro-active', 'bh-intro-lock', 'bh-intro-ready');
        if (!handedOff) {
          handedOff = true;
          triggerVendorEject(immediate ? null : { time: introDiskPhase, yaw: introYaw, tilt: 0.225 });
        }
        if (window.__SH_DEFER_NOTICE) {
          var fnNotice = window.__SH_DEFER_NOTICE;
          window.__SH_DEFER_NOTICE = null;
          setTimeout(fnNotice, 650);
        }
      }
      function onKey(e) { if (e.key === 'Escape') cleanup(true); }
      skipBtn.addEventListener('click', function () { cleanup(true); });
      window.addEventListener('keydown', onKey);
      var safetyTimer = setTimeout(function () { cleanup(true); }, 8200);

      function stepIntro(now) {
        if (finished) return;
        var dt = introLast ? clamp((now - introLast) * 0.001, 0.004, 0.042) : 0.016;
        // 降档看帧间隔（原因见 loop）：黑洞画完后的这一帧来晚了才算慢
        if (introBhDrawn && introLast && introBh && introBh.reportFrameMs && now - introLast < 250) introBh.reportFrameMs(now - introLast);
        introBhDrawn = false;
        introLast = now;
        introElapsed += dt;
        var t = introElapsed;

        var vw = window.innerWidth, vh = window.innerHeight;
        var minSide = Math.min(vw, vh);
        var cx = vw * 0.5, cy = vh * 0.5;
        var pal = root.getAttribute('data-palette') || 'default';

        // 在第 1 幕极暗空闲窗口分帧预热发光精灵与常驻黑洞 D3D11 管线，彻底消灭爆炸瞬间的单帧尖峰！
        if (!warmedSprites && t >= 0.05) {
          warmedSprites = true;
          getGlowPack(pal);
        } else if (!warmedSteady && t >= 0.16 && bhRenderer) {
          warmedSteady = true;
          bhRenderer.resize(cv.clientWidth || gx.clientWidth || 360, cv.clientHeight || gx.clientHeight || 300);
          bhRenderer.render({ diskPhase: 0.4, yaw: 0.14, tilt: 0.225, pal: pal, dark: true, pulse: 0, vignette: 1.0, diskSpread: 1.0, diskDensity: 1.0, diskTemp: 1.0, igniteArc: 1.0, shockWave: 0.0, starVis: 1.0 });
        }

        // 四幕演化：虚空暗涌(0-0.28s) -> 电弧点火(0.28-1.00s) -> 混沌吞噬(1.00-2.34s) -> 奇点塌缩震颤(2.34-2.64s) -> 320颗3D光粒子超新星大爆炸+强镜头晃动(2.64-3.82s)
        var p2 = clamp((t - 0.28) / 0.72, 0, 1);
        var p3 = clamp((t - 1.00) / 1.34, 0, 1);
        var collapseP = clamp((t - 2.34) / 0.30, 0, 1);
        var collapseE = collapseP * collapseP;
        var explodeP = clamp((t - 2.64) / 1.16, 0, 1);

        var omegaScale = t < 0.28
          ? 1.5
          : (t < 2.34
            ? 1.5 + 1.85 * easeOutCubic(p2) + 0.45 * Math.sin(p3 * Math.PI * 0.7)
            : (t < 2.64 ? lerp(3.6, 5.2, collapseE) : 2.2));
        introDiskPhase += dt * (0.92 * omegaScale);
        introYaw += dt * (0.28 + collapseE * 0.35);
        introTilt = 0.275 - collapseE * 0.05;
        if (introPulse > 0.004) introPulse *= Math.pow(0.08, dt);
        else introPulse = 0;

        var igniteArc = t < 0.28 ? 0.0 : (p2 < 0.96 ? smoothstepVal(0.0, 0.92, p2) : 1.0);
        var diskSpread = t < 0.28
          ? 0.0
          : (t < 1.00
            ? 0.04 + 0.24 * easeOutCubic(p2)
            : (t < 2.34
              ? 0.28 + 0.72 * easeInOutCubic(p3)
              : lerp(1.0, 0.46, collapseE)));
        var diskDensity = t < 0.26
          ? 0.0
          : (t < 1.00
            ? 0.80 * Math.pow(clamp((t - 0.26) / 0.74, 0, 1), 0.52)
            : (t < 2.34
              ? 0.80 + 0.50 * easeOutCubic(p3) + introPulse * 0.24
              : 1.30 + collapseE * 0.48 + introPulse * 0.20));
        var diskTemp = t < 0.28
          ? 0.18
          : (t < 1.00
            ? 0.22 + 0.64 * easeOutCubic(p2)
            : (t < 2.34
              ? 0.86 + 0.40 * Math.pow(p3, 1.5) + introPulse * 0.18
              : 1.26 + collapseE * 0.40));
        var starVis = t < 0.28
          ? 0.08 + 0.16 * (t / 0.28)
          : (0.24 + 0.76 * easeOutCubic(clamp((t - 0.28) / 1.50, 0, 1)));

        var bhScale = 0.94 - collapseE * 0.18;

        // 2.64s 奇点引爆瞬间：沿 6 股非对称星云羽簇炸出 190 颗高质碎钻星尘、弯弧渐隐流星与珠宝四芒星（4 桶合批零卡顿！）
        if (t >= 2.64 && !detonated) {
          detonated = true;
          getGlowPack(pal);
          var maxR = Math.hypot(vw, vh) * 0.66;
          var plumes = [
            -0.185 + (Math.random() - 0.5) * 0.16,
            Math.PI - 0.185 + (Math.random() - 0.5) * 0.16,
            0.75 + Math.random() * 0.55,
            2.15 + Math.random() * 0.50,
            -1.15 - Math.random() * 0.55,
            -2.35 - Math.random() * 0.45
          ];
          function pickOrganicAngle(plumeBias) {
            if (Math.random() < plumeBias) {
              var pIdx = Math.floor(Math.random() * plumes.length);
              return plumes[pIdx] + randGauss() * 0.42;
            }
            return Math.random() * Math.PI * 2;
          }
          // 1) 8 颗边缘 3D 近景柔散景
          for (var b0 = 0; b0 < 8; b0++) {
            var a0 = pickOrganicAngle(0.5);
            var rad0 = 0.48 + Math.random() * 0.68;
            blastParticles.push({
              kind: 0,
              dx: Math.cos(a0) * rad0, dy: Math.sin(a0) * rad0,
              z: 0.72 + Math.random() * 0.58,
              vz: -(1.15 + Math.random() * 1.05),
              size: 18 + Math.random() * 24,
              sp: b0 % 4,
              life: 0.52 + Math.random() * 0.38, maxLife: 0.92,
              twFreq: 9, twPhase: Math.random() * 6.28
            });
          }
          // 2) 42 颗弯弧渐隐彗星流光
          for (var b1 = 0; b1 < 42; b1++) {
            var a1 = pickOrganicAngle(0.76);
            var spd1 = maxR * (0.54 + Math.pow(Math.random(), 0.75) * 1.90);
            var rStart1 = 4 + Math.random() * 22;
            var x1 = cx + Math.cos(a1) * rStart1, y1 = cy + Math.sin(a1) * rStart1;
            blastParticles.push({
              kind: 1,
              x: x1, y: y1,
              vx: Math.cos(a1) * spd1, vy: Math.sin(a1) * spd1,
              swirl: (Math.random() > 0.25 ? 1 : -1) * (0.75 + Math.random() * 1.85),
              curlSeed: Math.random() * 10,
              size: 5.0 + Math.random() * 6.5,
              drag: 0.10 + Math.random() * 0.16,
              sp: b1 % 4,
              life: 0.56 + Math.random() * 0.52, maxLife: 1.08,
              twFreq: 16 + Math.random() * 12, twPhase: Math.random() * 6.28,
              trail: [{ x: x1, y: y1 }]
            });
          }
          // 3) 108 颗针尖碎钻星尘
          for (var b2 = 0; b2 < 108; b2++) {
            var a2 = pickOrganicAngle(0.72);
            var spd2 = maxR * (0.16 + Math.pow(Math.random(), 0.85) * 1.80);
            var rStart2 = Math.random() * 26;
            blastParticles.push({
              kind: 2,
              x: cx + Math.cos(a2) * rStart2, y: cy + Math.sin(a2) * rStart2,
              vx: Math.cos(a2) * spd2, vy: Math.sin(a2) * spd2,
              swirl: (Math.random() - 0.25) * 1.65,
              curlSeed: Math.random() * 10,
              size: 2.8 + Math.pow(Math.random(), 1.6) * 6.2,
              drag: 0.05 + Math.random() * 0.15,
              sp: b2 % 4,
              life: 0.62 + Math.random() * 0.58, maxLife: 1.20,
              twFreq: 18 + Math.random() * 22, twPhase: Math.random() * 6.28
            });
          }
          // 4) 32 颗珠宝级十字四芒钻石星芒
          for (var b3 = 0; b3 < 32; b3++) {
            var a3 = pickOrganicAngle(0.74);
            var spd3 = maxR * (0.18 + Math.pow(Math.random(), 0.8) * 1.48);
            var rStart3 = 4 + Math.random() * 20;
            blastParticles.push({
              kind: 3,
              x: cx + Math.cos(a3) * rStart3, y: cy + Math.sin(a3) * rStart3,
              vx: Math.cos(a3) * spd3, vy: Math.sin(a3) * spd3,
              swirl: (Math.random() - 0.3) * 1.1,
              curlSeed: Math.random() * 10,
              size: 10 + Math.pow(Math.random(), 1.3) * 15,
              drag: 0.06 + Math.random() * 0.12,
              sp: b3 % 4,
              life: 0.54 + Math.random() * 0.56, maxLife: 1.10,
              twFreq: 14 + Math.random() * 16, twPhase: Math.random() * 6.28
            });
          }
          sparks.length = 0;
        }

        // 纯 GPU 合成层镜头晃动：#hero 仅用纯 translate3d（不 rotate/scale，绝不触发全屏毛玻璃重栅格化！）
        if (t >= 2.34 && t < 2.64) {
          var trAmp = 3.8 * collapseE;
          var trx = Math.sin(t * 92) * trAmp;
          var try2 = Math.cos(t * 107) * trAmp;
          overlay.style.transform = 'translate3d(' + trx.toFixed(1) + 'px,' + try2.toFixed(1) + 'px,0)';
        } else if (t >= 2.64 && t < 3.16) {
          var bt = t - 2.64;
          var decay = Math.exp(-bt * 6.4);
          var sx = (Math.sin(bt * 64) * 0.65 + Math.cos(bt * 117) * 0.35) * 15.0 * decay;
          var sy = (Math.cos(bt * 58) * 0.65 + Math.sin(bt * 103) * 0.35) * 12.0 * decay;
          var sRot = Math.sin(bt * 46) * 1.15 * decay;
          overlay.style.transform = 'translate3d(' + sx.toFixed(1) + 'px,' + sy.toFixed(1) + 'px,0) rotate(' + sRot.toFixed(2) + 'deg)';
          if (hero) hero.style.transform = 'translate3d(' + (sx * 0.68).toFixed(1) + 'px,' + (sy * 0.68).toFixed(1) + 'px,0)';
        } else {
          if (overlay.style.transform) overlay.style.transform = '';
          if (hero && hero.style.transform) hero.style.transform = '';
        }

        if (introBh && introBhActive && (now - lastIntroBh >= (introBh.isLowPerf && introBh.isLowPerf() ? 36 : 20))) {
          lastIntroBh = now;
          introBh.resize(vw, vh);
          introBh.render({
            diskPhase: introDiskPhase,
            yaw: introYaw,
            tilt: introTilt,
            pal: pal,
            dark: true,
            pulse: Math.min(1.5, introPulse + collapseE * 0.55),
            cx: 0.5,
            cy: 0.5,
            scale: bhScale,
            vignette: 0.0,
            diskSpread: diskSpread,
            diskDensity: diskDensity,
            diskTemp: diskTemp,
            igniteArc: igniteArc,
            shockWave: 0.0,
            starVis: starVis,
            explode: explodeP
          });
          introBhDrawn = true;
        }

        // 2D 轨迹 Canvas：0.75x 分辨率（减少 44% 填充像素，柔光星尘视觉无损）+ 4 桶合批 drawImage（状态切换降 99%！）
        var cScale = 0.75;
        var cw = Math.max(2, Math.round(vw * cScale)), ch = Math.max(2, Math.round(vh * cScale));
        if (trailCv.width !== cw || trailCv.height !== ch) {
          trailCv.width = cw;
          trailCv.height = ch;
        }
        tctx.setTransform(cScale, 0, 0, cScale, 0, 0);
        tctx.globalCompositeOperation = 'source-over';
        tctx.globalAlpha = 1;
        tctx.clearRect(0, 0, vw, vh);

        var trailRGB = pal === 'claude' ? '255,172,92' : (pal === 'gemini' ? '167,139,250' : '125,190,255');
        var hotRGB = pal === 'claude' ? '255,244,220' : '244,250,255';
        var gravK = minSide * minSide * 0.98;
        var swallowR = Math.max(36, minSide * 0.072);
        var frameDragR = minSide * 0.36;

        if (!detonated) {
          var dBuckets = [[], [], []];
          // A) 52 颗四面八方狂吸的深空星尘流光
          for (var di2 = 0; di2 < dustList.length; di2++) {
            var ds = dustList[di2];
            if (t < ds.delay || ds.swallowed) continue;
            ds.age += dt;
            var drx = cx - ds.x, dry = cy - ds.y;
            var dDist = Math.hypot(drx, dry) || 1;
            if (dDist < swallowR * 0.92 || t > 2.34) {
              ds.swallowed = true;
              if (t >= 0.24 && t <= 2.34) introPulse = Math.min(1.25, introPulse + 0.045);
              continue;
            }
            var dux = drx / dDist, duy = dry / dDist;
            var dtx = -duy, dty = dux;
            var dSwirl = dDist < frameDragR ? (1 - dDist / frameDragR) * minSide * 3.4 : 0;
            var dAcc = gravK / Math.max(dDist * dDist, 1600) + minSide * 2.4;
            var dDrag = Math.pow(0.28, dt * (0.8 + ds.age * 1.4));
            ds.vx = ds.vx * dDrag + (dux * dAcc + dtx * dSwirl) * dt;
            ds.vy = ds.vy * dDrag + (duy * dAcc + dty * dSwirl) * dt;
            ds.x += ds.vx * dt;
            ds.y += ds.vy * dt;
            ds.trail.push({ x: ds.x, y: ds.y });
            if (ds.trail.length > 10) ds.trail.shift();
            var dLen = ds.trail.length;
            if (dLen > 1) {
              for (var dj = 1; dj < dLen; dj++) {
                var bIdx = dj * 3 < dLen ? 0 : (dj * 3 < dLen * 2 ? 1 : 2);
                dBuckets[bIdx].push(ds.trail[dj - 1].x, ds.trail[dj - 1].y, ds.trail[dj].x, ds.trail[dj].y);
              }
            }
          }
          var dAlphas = ['0.16', '0.32', '0.50'], dWidths = [1.0, 1.4, 1.9];
          for (var db = 0; db < 3; db++) {
            var segs = dBuckets[db];
            if (!segs.length) continue;
            tctx.strokeStyle = 'rgba(' + trailRGB + ',' + dAlphas[db] + ')';
            tctx.lineWidth = dWidths[db];
            tctx.beginPath();
            for (var si2 = 0; si2 < segs.length; si2 += 4) {
              tctx.moveTo(segs[si2], segs[si2 + 1]);
              tctx.lineTo(segs[si2 + 2], segs[si2 + 3]);
            }
            tctx.stroke();
          }

          // B) 14 家 AI 厂商混沌牛顿引力捕获 -> 强引力区被吸积盘参考系拖拽卷入撕裂吞噬
          var vBuckets = [[], [], []];
          for (var i = 0; i < swallowItems.length; i++) {
            var item = swallowItems[i];
            if (t < item.delay || item.swallowed) {
              item.el.style.opacity = '0';
              continue;
            }
            item.active = true;
            item.age += dt;

            var rx = cx - item.x, ry = cy - item.y;
            var dist = Math.hypot(rx, ry) || 1;
            var ux = rx / dist, uy = ry / dist;
            var tx = -uy, ty = ux;
            var urgency = 1 + clamp((t - 1.45) / 0.85, 0, 1) * 4.4;
            var acc = (gravK / Math.max(dist * dist, 2000) + minSide * (1.95 + item.age * 1.75)) * urgency;
            var swirlAcc = dist < frameDragR ? (1 - dist / frameDragR) * minSide * 3.1 : 0;
            var damp = Math.pow(0.22, dt * (0.55 + item.age * 1.35 * urgency));
            item.vx = item.vx * damp + (ux * acc + tx * swirlAcc) * dt;
            item.vy = item.vy * damp + (uy * acc + ty * swirlAcc) * dt;
            item.x += item.vx * dt;
            item.y += item.vy * dt;

            var nDist = Math.hypot(cx - item.x, cy - item.y);
            if (nDist < swallowR || t > 2.32) {
              item.swallowed = true;
              item.el.style.opacity = '0';
              introPulse = Math.min(1.35, introPulse + 0.26);
              var baseAng = Math.atan2(item.vy, item.vx);
              for (var spk = 0; spk < 7; spk++) {
                var sa = baseAng + (Math.random() - 0.5) * 1.2;
                var sv = 110 + Math.random() * 210;
                sparks.push({ x: item.x, y: item.y, vx: Math.cos(sa) * sv, vy: Math.sin(sa) * sv, life: 0.36 + Math.random() * 0.24, maxLife: 0.56 });
              }
              continue;
            }

            item.trail.push({ x: item.x, y: item.y });
            if (item.trail.length > 15) item.trail.shift();
            var vLen = item.trail.length;
            if (vLen > 1) {
              for (var j = 1; j < vLen; j++) {
                var vbIdx = j * 3 < vLen ? 0 : (j * 3 < vLen * 2 ? 1 : 2);
                vBuckets[vbIdx].push(item.trail[j - 1].x, item.trail[j - 1].y, item.trail[j].x, item.trail[j].y);
              }
            }

            var nearFactor = clamp(1 - (nDist - swallowR) / (minSide * 0.34), 0, 1);
            var velDeg = Math.atan2(item.vy, item.vx) * 180 / Math.PI;
            var stretch = 1 + Math.pow(nearFactor, 2.3) * 1.95;
            var squash = Math.max(0.22, 1 - Math.pow(nearFactor, 2.1) * 0.74);
            var baseSc = item.sizeMul * clamp(item.age * 4.5, 0.35, 1) * (1 - Math.pow(nearFactor, 2.0) * 0.68);
            var op = clamp(item.age * 5.0, 0, 1) * clamp((nDist - swallowR * 0.85) / (swallowR * 0.9), 0.15, 1);
            var bright = 1 + Math.pow(nearFactor, 2.1) * 2.0;

            item.el.style.transform =
              'translate3d(' + item.x.toFixed(1) + 'px,' + item.y.toFixed(1) + 'px,0) translate(-50%,-50%) ' +
              'rotate(' + velDeg.toFixed(1) + 'deg) scale(' + (baseSc * stretch).toFixed(3) + ',' + (baseSc * squash).toFixed(3) + ') ' +
              'rotate(' + (-velDeg).toFixed(1) + 'deg)';
            item.el.style.opacity = op.toFixed(2);
            item.el.style.filter = bright > 1.06 ? 'brightness(' + bright.toFixed(2) + ')' : '';
          }
          var vAlphas = ['0.22', '0.44', '0.68'], vWidths = [1.8, 2.8, 3.9];
          for (var vb = 0; vb < 3; vb++) {
            var vSegs = vBuckets[vb];
            if (!vSegs.length) continue;
            tctx.strokeStyle = 'rgba(' + trailRGB + ',' + vAlphas[vb] + ')';
            tctx.lineWidth = vWidths[vb];
            tctx.beginPath();
            for (var vi3 = 0; vi3 < vSegs.length; vi3 += 4) {
              tctx.moveTo(vSegs[vi3], vSegs[vi3 + 1]);
              tctx.lineTo(vSegs[vi3 + 2], vSegs[vi3 + 3]);
            }
            tctx.stroke();
          }

          // C) 吞噬火花粒子
          for (var sk = sparks.length - 1; sk >= 0; sk--) {
            var p = sparks[sk];
            p.life -= dt;
            if (p.life <= 0) { sparks.splice(sk, 1); continue; }
            p.x += p.vx * dt;
            p.y += p.vy * dt;
            p.vx *= Math.pow(0.08, dt);
            p.vy *= Math.pow(0.08, dt);
            var sop = clamp(p.life / p.maxLife, 0, 1);
            tctx.fillStyle = 'rgba(' + hotRGB + ',' + sop.toFixed(2) + ')';
            tctx.beginPath();
            tctx.arc(p.x, p.y, 1.4 + sop * 2.2, 0, Math.PI * 2);
            tctx.fill();
          }
        } else {
          // 爆炸阶段：隐藏残余厂商 DOM，4 桶合批 globalAlpha 零状态抖动绘制 190 颗星河碎钻、弯弧彗星与珠宝四芒星！
          for (var ci = 0; ci < swallowItems.length; ci++) swallowItems[ci].el.style.opacity = '0';
          var pack = getGlowPack(pal);
          tctx.globalCompositeOperation = 'lighter';
          tctx.lineCap = 'round';
          var cBuckets = [[], [], []];
          var drawBuckets = [[], [], [], []];

          for (var bp = blastParticles.length - 1; bp >= 0; bp--) {
            var pt = blastParticles[bp];
            pt.life -= dt;
            if (pt.life <= 0) { blastParticles.splice(bp, 1); continue; }
            var lf = clamp(pt.life / pt.maxLife, 0, 1);
            var tw = 0.45 + 0.55 * Math.sin(t * pt.twFreq + pt.twPhase);

            if (pt.kind === 0) {
              pt.z += pt.vz * dt;
              if (pt.z < 0.10) { blastParticles.splice(bp, 1); continue; }
              var invZ = 1.0 / pt.z;
              var px0 = cx + pt.dx * minSide * 0.44 * invZ;
              var py0 = cy + pt.dy * minSide * 0.44 * invZ;
              var rad0 = pt.size * Math.min(2.6, invZ * 0.88);
              var alpha0 = clamp(lf * 1.3, 0, 1) * clamp((pt.z - 0.10) * 3.0, 0, 1) * 0.70;
              if (alpha0 > 0.04 && px0 > -rad0 && px0 < vw + rad0 && py0 > -rad0 && py0 < vh + rad0) {
                var bk0 = alpha0 < 0.35 ? 0 : (alpha0 < 0.62 ? 1 : (alpha0 < 0.85 ? 2 : 3));
                drawBuckets[bk0].push(pack.bokeh[pt.sp], px0 - rad0, py0 - rad0, rad0 * 2);
              }
            } else {
              var curl = Math.sin(pt.x * 0.007 + pt.curlSeed + t * 3.2) * 0.85;
              var sw = (pt.swirl + curl) * dt;
              var cosS = Math.cos(sw), sinS = Math.sin(sw);
              var nvx = pt.vx * cosS - pt.vy * sinS;
              var nvy = pt.vx * sinS + pt.vy * cosS;
              var dragF = Math.pow(pt.drag, dt);
              pt.vx = nvx * dragF;
              pt.vy = nvy * dragF;
              pt.x += pt.vx * dt;
              pt.y += pt.vy * dt;
              if (pt.kind === 2) pt.y += 14 * dt;

              if (pt.kind === 1) {
                pt.trail.push({ x: pt.x, y: pt.y });
                if (pt.trail.length > 7) pt.trail.shift();
                var tl = pt.trail.length;
                if (tl > 1) {
                  for (var ti = 1; ti < tl; ti++) {
                    var tb = ti * 3 < tl ? 0 : (ti * 3 < tl * 2 ? 1 : 2);
                    cBuckets[tb].push(pt.trail[ti - 1].x, pt.trail[ti - 1].y, pt.trail[ti].x, pt.trail[ti].y);
                  }
                }
              }

              var alphaP = clamp(lf * 1.4, 0, 1) * (pt.kind === 3 ? (0.35 + 0.65 * tw) : (pt.kind === 2 ? (0.30 + 0.70 * tw) : (0.76 + 0.24 * tw)));
              var radP = pt.size * (pt.kind === 3 ? (0.55 + 0.65 * tw * lf) : (0.62 + 0.45 * lf));
              if (alphaP > 0.04 && pt.x > -radP && pt.x < vw + radP && pt.y > -radP && pt.y < vh + radP) {
                var bk = alphaP < 0.35 ? 0 : (alphaP < 0.62 ? 1 : (alphaP < 0.85 ? 2 : 3));
                drawBuckets[bk].push(pt.kind === 3 ? pack.star[pt.sp] : pack.pin[pt.sp], pt.x - radP, pt.y - radP, radP * 2);
              }
            }
          }

          // 按 4 个离散透明度桶批量 drawImage（每帧仅切 4 次 globalAlpha，GPU 批处理满速！）
          var bAlphas = [0.24, 0.50, 0.76, 1.0];
          for (var dbk = 0; dbk < 4; dbk++) {
            var arr = drawBuckets[dbk];
            if (!arr.length) continue;
            tctx.globalAlpha = bAlphas[dbk];
            for (var di3 = 0; di3 < arr.length; di3 += 4) {
              var sz = arr[di3 + 3];
              tctx.drawImage(arr[di3], arr[di3 + 1], arr[di3 + 2], sz, sz);
            }
          }

          var trailEnv = clamp(1 - explodeP * 1.10, 0, 1);
          var cAlphas = [0.14, 0.34, 0.64], cWidths = [0.8, 1.3, 1.9];
          for (var cb = 0; cb < 3; cb++) {
            var cSegs = cBuckets[cb];
            if (!cSegs.length || trailEnv <= 0.01) continue;
            tctx.globalAlpha = trailEnv * cAlphas[cb];
            tctx.strokeStyle = cb === 2 ? 'rgba(' + hotRGB + ',1)' : 'rgba(' + trailRGB + ',1)';
            tctx.lineWidth = cWidths[cb];
            tctx.beginPath();
            for (var ci2 = 0; ci2 < cSegs.length; ci2 += 4) {
              tctx.moveTo(cSegs[ci2], cSegs[ci2 + 1]);
              tctx.lineTo(cSegs[ci2 + 2], cSegs[ci2 + 3]);
            }
            tctx.stroke();
          }
          tctx.globalAlpha = 1;
          tctx.globalCompositeOperation = 'source-over';
        }

        // D) 底部电影字幕
        var capIn = clamp((t - 0.36) / 0.44, 0, 1);
        var capOut = clamp(1 - (t - 2.18) / 0.34, 0, 1);
        capEl.style.opacity = (capIn * capOut).toFixed(3);
        capEl.style.transform = 'translate3d(-50%,' + ((1 - capIn) * 12).toFixed(1) + 'px,0)';

        // E) 纯 GPU opacity 淡出黑幕（彻底告别每帧 radial-gradient 全屏重绘，0.01ms 零卡顿！）
        if (explodeP > 0) {
          var bgOp = clamp(1 - Math.pow(explodeP, 0.68) * 1.65, 0, 1);
          bgEl.style.opacity = bgOp.toFixed(3);
          skipBtn.style.opacity = clamp(1 - explodeP * 3.8, 0, 1).toFixed(3);
        } else {
          bgEl.style.opacity = '1';
          skipBtn.style.opacity = '1';
        }

        // 2.86s：停画并隐藏开场 WebGL 舞台再唤醒已预热的常驻黑洞（0ms 双 WebGL 重叠，dispose 延至收尾 cleanup 避免中途刷驱动管线！）
        if (t >= 2.86 && !handedOff) {
          handedOff = true;
          introBhActive = false;
          overlay.style.pointerEvents = 'none';
          stageEl.style.display = 'none';
          triggerVendorEject({ time: introDiskPhase, yaw: introYaw, tilt: 0.225 });
        }

        if (t >= 3.74) {
          clearTimeout(safetyTimer);
          cleanup(false);
          return;
        }
        introRaf = requestAnimationFrame(stepIntro);
      }

      function smoothstepVal(edge0, edge1, x) {
        var u = clamp((x - edge0) / Math.max(edge1 - edge0, 1e-5), 0, 1);
        return u * u * (3 - 2 * u);
      }

      introRaf = requestAnimationFrame(stepIntro);
    }

    function loop(ts) {
      raf = 0;
      // 自动降档看帧间隔：WebGL 绘制是异步的，在 JS 里给 render() 计时只量得到提交命令的零点几毫秒（实测 0.05ms），
      // 量不到 GPU 真正画了多久（实测 4.65ms），原来那样计时永远触发不了降档。GPU 跟不上时，黑洞画完后的下一帧会来晚。
      if (prevRaf) {
        var gap = ts - prevRaf;
        if (gap > 0 && gap < 250) {
          if (gap < baseGap) baseGap = Math.max(4, gap);
          gapSeen++;
          // 按屏幕自己的刷新间隔折算成 60Hz 的口径（30Hz 省电屏每帧本来就是 33ms，不算卡）；先攒 20 帧摸清正常间隔
          if (bhMeasure && gapSeen > 20 && bhRenderer && bhRenderer.reportFrameMs) bhRenderer.reportFrameMs(gap * 16.7 / Math.max(16.7, baseGap));
        }
      }
      bhMeasure = false;
      prevRaf = ts;
      drawFrame(ts, false);
      if (running && (!paused || dragging || ejectActive || bhPulse > 0.002)) raf = requestAnimationFrame(loop);
      else running = false;
    }
    function kick() {
      if (!visible || document.hidden) return;
      if (!running) { lastTs = 0; prevRaf = 0; running = true; raf = requestAnimationFrame(loop); }
    }
    function stop() { running = false; lastTs = 0; prevRaf = 0; bhMeasure = false; if (raf) cancelAnimationFrame(raf); raf = 0; }

    gx.addEventListener('pointerdown', function (e) {
      if (e.button !== 0 || focusedVendor || e.target.closest('button, a')) return;
      down = { x: e.clientX, y: e.clientY, lx: e.clientX, ly: e.clientY, id: e.pointerId, touch: e.pointerType !== 'mouse' };
      moved = false;
    });
    window.addEventListener('pointermove', function (e) {
      if (!down || e.pointerId !== down.id) return;
      var dx = e.clientX - down.lx, dy = e.clientY - down.ly;
      if (!moved) {
        if (Math.abs(e.clientX - down.x) + Math.abs(e.clientY - down.y) < 5) return;
        if (down.touch && Math.abs(e.clientY - down.y) > Math.abs(e.clientX - down.x) * 1.2) { down = null; return; }
        moved = true; dragging = true; gx.classList.add('dragging');
      }
      down.lx = e.clientX; down.ly = e.clientY;
      // 往哪边拖，眼前这一侧的厂商就跟着往哪边走（原来是反的：往右拖，前面的厂商往左跑）；
      // 松手后带着惯性慢慢回到平常的转速和方向
      rotY -= dx * 0.0068;
      velY = -dx * 0.0042;
      if (!down.touch) {
        rotX = clamp(rotX + dy * 0.0045, -0.52, 0.72);
        velX = dy * 0.0018;
      }
      kick();   // 只改角度；拖动期间循环每帧都会画黑洞，这里再画就是一帧画两遍
    }, { passive: true });
    function endDrag() {
      if (dragging) { dragging = false; gx.classList.remove('dragging'); kick(); }
      down = null;
    }
    window.addEventListener('pointerup', endDrag);
    window.addEventListener('pointercancel', endDrag);

    if (window.Brand && window.Brand.onChange) window.Brand.onChange(function () { drawFrame(0, true); });
    watchVisible(gx, function (v) { visible = v; hero.classList.toggle('offscreen', !v); if (v) kick(); else stop(); });
    document.addEventListener('visibilitychange', function () { if (document.hidden) stop(); else kick(); });
    if ('ResizeObserver' in window) new ResizeObserver(function () { drawFrame(0, true); }).observe(gx);
    else window.addEventListener('resize', function () { drawFrame(0, true); });

    renderDock(selVendor, null);
    requestAnimationFrame(function () { hero.classList.add('ready'); });
    if (shouldAutoIntro) {
      runDailyBlackHoleIntro(window.__SH_BH_INTRO || { play: true, force: true });
    } else {
      root.classList.remove('bh-intro-active', 'bh-intro-lock', 'bh-intro-ready');
      if (window.__SH_DEFER_NOTICE) {
        var fnN = window.__SH_DEFER_NOTICE;
        window.__SH_DEFER_NOTICE = null;
        fnN();
      }
      // 默认首次访问非阻塞式原地入场：黑洞实时渲染，厂商温和入轨（热缓存或减少动画时直接就位）
      if (early && early.waited > 160 && !reduce) {
        triggerVendorEject(null, true);
      } else {
        drawFrame(0, true);
        kick();
      }
    }
    loadOverview().then(function () { indexOverview(); renderDock(focusedVendor || selVendor, selMoon); }).catch(function () {});

    galaxy = {
      refreshCard: function () { renderDock(focusedVendor || selVendor, selMoon); },
      refreshCcy: function () {
        renderDock(focusedVendor || selVendor, selMoon);
        moonNodes.forEach(function (mn) {
          var tag = mn.el.querySelector('.gl-mtag');
          var bd = shortBadge(mn.model);
          if (tag) tag.textContent = bd;
        });
      }
    };
  }

  // 画布节点的 CSS 动画和线上的 SVG 光点都只在画板可见时播放；桌面宽屏启用“钉屏蓄力阻力 → 爆发展开”滚动演进。
  var canvasBoard = $('.cv-board'), boardSvg = $('.cv-board > svg');
  var cvSec = $('#canvas'), cvFrame = $('.cv-frame'), cvBar = $('.cv-bar'), cvZoom = $('.cv-bar-zoom');
  var cvPinned = false, cvTargetP = 0, cvScrubP = 0, cvRaf = 0, cvLastT = 0;
  var cvNodes = {}, cvWires = {}, cvTags = [], cvFeats = [], cvStepEls = [], cvAgent = null;

  function initCanvasScrubDom() {
    if (!cvSec || !cvFrame || !canvasBoard) return;
    cvNodes = {
      text: $('.n-text', canvasBoard),
      img: $('.n-img', canvasBoard),
      aud: $('.n-aud', canvasBoard),
      vid: $('.n-vid', canvasBoard)
    };
    cvWires = {
      w1: $('#cvW1', canvasBoard),
      w2: $('#cvW2', canvasBoard),
      w3: $('#cvW3', canvasBoard),
      w4: $('#cvW4', canvasBoard)
    };
    cvTags = $$('.cv-tag', canvasBoard);
    cvFeats = $$('.cv-feats > li', cvSec);
    cvAgent = $('.cv-agent', canvasBoard);

    if (cvBar && !$('.cv-steps', cvBar)) {
      var steps = document.createElement('div');
      steps.className = 'cv-steps';
      steps.setAttribute('aria-hidden', 'true');
      steps.setAttribute('data-i18n-skip', '');
      steps.innerHTML =
        '<span class="cv-step on"><i></i><span lang="zh-CN">01 提示词</span><span lang="en">01 Prompt</span></span>' +
        '<span class="cv-step"><i></i><span lang="zh-CN">02 连线生成</span><span lang="en">02 Connect</span></span>' +
        '<span class="cv-step"><i></i><span lang="zh-CN">03 成片输出</span><span lang="en">03 Render</span></span>';
      if (cvZoom) cvBar.insertBefore(steps, cvZoom); else cvBar.appendChild(steps);
      cvStepEls = $$('.cv-step', steps);
    }
    var cvWin = $('.cv-win', cvFrame);
    if (cvWin && !$('.cv-scrub-track', cvWin)) {
      var tr = document.createElement('div');
      tr.className = 'cv-scrub-track';
      tr.setAttribute('aria-hidden', 'true');
      tr.innerHTML = '<i></i>';
      cvWin.appendChild(tr);
    }
  }

  function applyCanvasScrub(p) {
    if (!cvPinned || !cvFrame) return;
    p = clamp(p, 0, 1);
    cvFrame.style.setProperty('--cv-p', p.toFixed(4));

    // 0 -> 0.20 轻蓄力段（画面微收拢钉住，提示词斜向光扫点亮）
    // 0.20 -> 0.50 突破阈值爽快展开（轻弹舒展至 1.012 再稳落 1.0）
    var lit = clamp((p - 0.01) / 0.19, 0.08, 1);
    cvFrame.style.setProperty('--cv-lit', lit.toFixed(4));

    var fScale = 0.935, fY = 8, zoomPct = 90;
    if (p <= 0.20) {
      var holdT = p / 0.20;
      fScale = 0.935 + holdT * 0.012;
      fY = 8 - holdT * 3;
      zoomPct = Math.round(90 + holdT * 3);
    } else if (p <= 0.50) {
      var burstT = easeInOut((p - 0.20) / 0.30);
      // 略带弹性过冲的爽感舒展
      var bump = Math.sin(burstT * Math.PI) * 0.015;
      fScale = 0.947 + burstT * 0.053 + bump;
      fY = 5 * (1 - burstT);
      zoomPct = Math.round(93 + burstT * 7);
    } else {
      fScale = 1;
      fY = 0;
      zoomPct = 100;
    }
    cvFrame.style.setProperty('--cv-fscale', fScale.toFixed(4));
    cvFrame.style.setProperty('--cv-fy', fY.toFixed(2) + 'px');
    cvFrame.classList.toggle('cv-burst', p >= 0.22 && p <= 0.94);
    if (cvZoom) cvZoom.textContent = zoomPct + '%';

    // 节点 & 连线依次唤醒
    var imgOn = p >= 0.22;
    var audOn = p >= 0.36;
    var vidOn = p >= 0.44;
    var agentOn = p >= 0.60;

    if (cvNodes.text) cvNodes.text.classList.toggle('sel', p < 0.22);
    if (cvNodes.img) {
      cvNodes.img.classList.toggle('cv-on', imgOn);
      cvNodes.img.classList.toggle('sel', imgOn && !vidOn);
    }
    if (cvNodes.aud) cvNodes.aud.classList.toggle('cv-on', audOn);
    if (cvNodes.vid) {
      cvNodes.vid.classList.toggle('cv-on', vidOn);
      cvNodes.vid.classList.toggle('sel', vidOn);
    }
    if (cvWires.w1) cvWires.w1.classList.toggle('cv-on', p >= 0.19);
    if (cvWires.w3) cvWires.w3.classList.toggle('cv-on', p >= 0.32);
    if (cvWires.w2) cvWires.w2.classList.toggle('cv-on', p >= 0.41);
    if (cvWires.w4) cvWires.w4.classList.toggle('cv-on', p >= 0.48);

    if (cvTags[0]) cvTags[0].classList.toggle('cv-on', p >= 0.20);
    if (cvTags[1]) cvTags[1].classList.toggle('cv-on', p >= 0.42);
    if (cvTags[2]) cvTags[2].classList.toggle('cv-on', p >= 0.34);
    if (cvTags[3]) cvTags[3].classList.toggle('cv-on', p >= 0.50);
    if (cvAgent) cvAgent.classList.toggle('cv-on', agentOn);

    // 左侧 4 条卖点随进度逐条点亮呼应
    var featThresholds = [0, 0.22, 0.50, 0.68];
    for (var fi = 0; fi < cvFeats.length; fi++) {
      cvFeats[fi].classList.toggle('lit', p >= (featThresholds[fi] || 0));
    }

    // 顶部三步微指示器
    var stage = p < 0.22 ? 0 : (p < 0.55 ? 1 : 2);
    for (var si = 0; si < cvStepEls.length; si++) {
      cvStepEls[si].classList.toggle('on', si === stage);
      cvStepEls[si].classList.toggle('done', si < stage);
    }

    // 成片阶段：视频画面随滚动同步推镜 + 进度条推进
    var vidT = clamp((p - 0.46) / 0.44, 0, 1);
    cvFrame.style.setProperty('--cv-vid-scale', (1.02 + vidT * 0.12).toFixed(4));
    cvFrame.style.setProperty('--cv-vid-x', (-vidT * 3.5).toFixed(2) + '%');
    cvFrame.style.setProperty('--cv-vid-prog', vidT.toFixed(4));

    var activePlay = p >= 0.20 && p <= 0.99;
    canvasBoard.classList.toggle('playing', activePlay);
    if (boardSvg && boardSvg.pauseAnimations) {
      if (activePlay) boardSvg.unpauseAnimations(); else boardSvg.pauseAnimations();
    }
  }

  function updateCanvasTarget() {
    if (!cvPinned || !cvSec) return;
    var rect = cvSec.getBoundingClientRect();
    var navH = 68;
    var travel = Math.max(1, rect.height - (window.innerHeight - navH));
    cvTargetP = clamp((navH - rect.top) / travel, 0, 1);
    if (!cvRaf) {
      cvLastT = performance.now();
      cvRaf = requestAnimationFrame(tickCanvasScrub);
    }
  }

  function tickCanvasScrub(now) {
    var dt = clamp(now - cvLastT, 4, 48);
    cvLastT = now;
    // 轻滞后跟手追随，保留圆润过渡且不粘滞
    var a = 1 - Math.pow(1 - 0.28, dt / 16.667);
    cvScrubP += (cvTargetP - cvScrubP) * a;
    if (Math.abs(cvTargetP - cvScrubP) < 0.0008) {
      cvScrubP = cvTargetP;
      applyCanvasScrub(cvScrubP);
      cvRaf = 0;
      return;
    }
    applyCanvasScrub(cvScrubP);
    cvRaf = requestAnimationFrame(tickCanvasScrub);
  }

  function syncCanvasPinMode() {
    var want = !reduce && !!cvSec && window.innerWidth >= 1061 && window.innerHeight >= 620;
    if (want === cvPinned) { if (cvPinned) updateCanvasTarget(); return; }
    cvPinned = want;
    root.classList.toggle('sh-cv-pinned', cvPinned);
    if (cvPinned) {
      initCanvasScrubDom();
      if (cvFrame) cvFrame.classList.add('in');
      updateCanvasTarget();
      cvScrubP = cvTargetP;
      applyCanvasScrub(cvScrubP);
    } else {
      if (cvRaf) { cancelAnimationFrame(cvRaf); cvRaf = 0; }
      if (cvFrame) {
        cvFrame.style.removeProperty('--cv-p');
        cvFrame.style.removeProperty('--cv-lit');
        cvFrame.style.removeProperty('--cv-fscale');
        cvFrame.style.removeProperty('--cv-fy');
        cvFrame.style.removeProperty('--cv-vid-scale');
        cvFrame.style.removeProperty('--cv-vid-x');
        cvFrame.style.removeProperty('--cv-vid-prog');
        cvFrame.classList.remove('cv-burst');
      }
      if (cvZoom) cvZoom.textContent = '100%';
      if (cvNodes.img) cvNodes.img.classList.add('sel');
      if (cvNodes.text) cvNodes.text.classList.remove('sel');
      if (cvNodes.vid) cvNodes.vid.classList.remove('sel');
    }
  }
  syncCanvasPinMode();
  window.addEventListener('resize', syncCanvasPinMode, { passive: true });

  watchVisible(canvasBoard, function (v) {
    if (cvPinned) return;
    canvasBoard.classList.toggle('playing', v && !reduce);
    if (boardSvg && boardSvg.pauseAnimations) {
      if (v && !reduce) boardSvg.unpauseAnimations(); else boardSvg.pauseAnimations();
    }
  });

  /* ---------- 首屏轻视差 + 桌面端惯性平滑阻尼滚动（复刻 Lenis lerp: 0.12 手感） ---------- */
  var heroSky = $('.hero-sky'), heroCopyEl = $('#heroCopy'), globeWrapEl = $('.globe-wrap');
  function updateHeroParallax(y) {
    if (reduce || !hero || window.innerWidth <= 1024 || root.classList.contains('bh-intro-active')) {
      if (heroSky && heroSky.style.transform) heroSky.style.transform = '';
      if (heroCopyEl && (heroCopyEl.style.transform || heroCopyEl.style.opacity)) { heroCopyEl.style.transform = ''; heroCopyEl.style.opacity = ''; }
      if (globeWrapEl && globeWrapEl.style.transform) globeWrapEl.style.transform = '';
      return;
    }
    var h = Math.max(hero.offsetHeight || 640, 480);
    if (y > h + 120) return;
    var p = clamp(y / h, 0, 1);
    if (heroSky) heroSky.style.transform = p > 0.001 ? 'translate3d(0,' + (p * 54).toFixed(2) + 'px,0)' : '';
    if (heroCopyEl) {
      heroCopyEl.style.transform = p > 0.001 ? 'translate3d(0,' + (-p * 26).toFixed(2) + 'px,0)' : '';
      heroCopyEl.style.opacity = p > 0.001 ? String((1 - p * 0.52).toFixed(3)) : '';
    }
    if (globeWrapEl) {
      globeWrapEl.style.transform = p > 0.001 ? 'translate3d(0,' + (-p * 16).toFixed(2) + 'px,0) scale(' + (1 - p * 0.035).toFixed(4) + ')' : '';
    }
  }

  function onScrollEffects() {
    var y = window.scrollY;
    updateHeroParallax(y);
    if (cvPinned) updateCanvasTarget();
  }
  window.addEventListener('scroll', onScrollEffects, { passive: true });
  onScrollEffects();

  // 桌面端精细指针平滑阻尼滚轮：不抢弹窗/菜单/内部滚区，拖动滚动条自动同步不鬼畜
  var finePointer = window.matchMedia && window.matchMedia('(pointer: fine)').matches;
  if (!reduce && finePointer) {
    var smActive = false, smCur = window.scrollY, smTarget = window.scrollY, smRaf = 0, smLastT = 0, smWritten = -1;
    function smMax() { return Math.max(0, document.documentElement.scrollHeight - window.innerHeight); }
    function smSyncEnable() {
      var want = window.innerWidth > 900;
      if (want === smActive) return;
      smActive = want;
      root.classList.toggle('sh-smooth', smActive);
      if (!smActive && smRaf) { cancelAnimationFrame(smRaf); smRaf = 0; }
      smCur = smTarget = window.scrollY;
    }
    function canScrollInside(el, dy) {
      while (el && el !== document.body && el !== document.documentElement) {
        if (el.tagName === 'DIALOG' && el.open) return true;
        var cs = window.getComputedStyle(el);
        var oy = cs.overflowY;
        if ((oy === 'auto' || oy === 'scroll') && el.scrollHeight > el.clientHeight + 2) {
          if (dy > 0 && el.scrollTop + el.clientHeight < el.scrollHeight - 1) return true;
          if (dy < 0 && el.scrollTop > 1) return true;
        }
        el = el.parentElement;
      }
      return false;
    }
    function isInsideCanvasPin() {
      if (!cvPinned || !cvSec) return false;
      var r = cvSec.getBoundingClientRect();
      return r.top <= 72 && r.bottom >= window.innerHeight - 20;
    }
    function smStep(now) {
      var dt = clamp(now - smLastT, 4, 48);
      smLastT = now;
      var maxY = smMax();
      smTarget = clamp(smTarget, 0, maxY);
      // 全页保持爽快统一的惯性平滑系数，不额外卡死画布区
      var a = 1 - Math.pow(1 - 0.15, dt / 16.667);
      smCur += (smTarget - smCur) * a;
      if (Math.abs(smTarget - smCur) < 0.35) {
        smCur = smTarget;
        smWritten = Math.round(smCur);
        window.scrollTo(0, smCur);
        smRaf = 0;
        return;
      }
      smWritten = Math.round(smCur);
      window.scrollTo(0, smCur);
      smRaf = requestAnimationFrame(smStep);
    }
    window.addEventListener('wheel', function (e) {
      if (!smActive || e.ctrlKey || e.metaKey || e.defaultPrevented) return;
      if (root.classList.contains('bh-intro-active')) return;
      if ($('dialog[open]') || (mnav && !mnav.hidden)) return;
      var dy = e.deltaY;
      if (!dy) return;
      if (e.deltaMode === 1) dy *= 32;
      else if (e.deltaMode === 2) dy *= window.innerHeight * 0.85;
      if (canScrollInside(e.target, dy)) return;
      e.preventDefault();
      if (!smRaf) smCur = smTarget = window.scrollY;
      // 1:1 吃满滚轮位移，靠钉屏轨道自身带来恰到好处的蓄力与爽滑释放
      smTarget = clamp(smTarget + clamp(dy, -420, 420), 0, smMax());
      if (!smRaf) {
        smLastT = performance.now();
        smRaf = requestAnimationFrame(smStep);
      }
    }, { passive: false });
    window.addEventListener('scroll', function () {
      if (!smActive) return;
      var y = window.scrollY;
      // 外部改动（拖动滚动条 / 键盘翻页）时立刻同步，避免回弹
      if (smRaf && Math.abs(y - smWritten) > 4) {
        cancelAnimationFrame(smRaf);
        smRaf = 0;
        smCur = smTarget = y;
      } else if (!smRaf) {
        smCur = smTarget = y;
      }
    }, { passive: true });
    document.addEventListener('click', function (e) {
      if (!smActive) return;
      var a = e.target.closest && e.target.closest('a[href^="#"]');
      if (!a) return;
      var id = a.getAttribute('href').slice(1);
      if (!id) return;
      var el = document.getElementById(id);
      if (!el) return;
      e.preventDefault();
      smCur = window.scrollY;
      smTarget = clamp(el.getBoundingClientRect().top + window.scrollY - 72, 0, smMax());
      if (!smRaf) { smLastT = performance.now(); smRaf = requestAnimationFrame(smStep); }
    });
    smSyncEnable();
    window.addEventListener('resize', smSyncEnable, { passive: true });
  }

  /* ---------- 模型名走马灯 ---------- */
  function buildMarquee(logos, models) {
    var chips = models.slice(0, 80).map(function (m) {
      var l = m.logo;
      var icon = l && l.file ? '<span class="m" style="--src:url(' + esc(logoUrl(l.mono || l.file)) + ')"></span>' : '<span class="d">' + esc(String(m.name).slice(0, 1).toUpperCase()) + '</span>';
      return '<span class="chip">' + icon + esc(m.name) + '</span>';
    });
    logos.forEach(function (l) {
      if (chips.length >= 28) return;
      chips.push('<span class="chip">' + (l.file ? '<span class="m" style="--src:url(' + esc(logoUrl(l.mono || l.file)) + ')"></span>' : '') + esc(l.name) + '</span>');
    });
    while (chips.length && chips.length < 28) chips = chips.concat(chips);
    var half = Math.ceil(chips.length / 2), rows = [chips.slice(0, half), chips.slice(half)];
    [$('#mq1'), $('#mq2')].forEach(function (row, i) {
      var html = rows[i].join(''), track = $('.mq-track', row);
      track.innerHTML = html + html;  // 两份首尾相接，平移 50% 正好无缝
      $$('.chip', track).slice(rows[i].length).forEach(function (c) { c.setAttribute('aria-hidden', 'true'); });
      track.style.animationDuration = Math.max(30, rows[i].length * 3.2) * (i ? 1.15 : 1) + 's';
    });
    var mq = $('.marquee');
    watchVisible(mq, function (v) { mq.classList.toggle('paused', !v); });
  }

  /* ---------- 01 价格对比：每家挑一个本站有折扣的旗舰模型 ----------
   * 旗舰档 = 输出价不低于这家最高输出价一半的模型；档内优先选发布日期最新的（/app/data/model-dates.json，
   * 和模型广场用的是同一份），查不到日期时按名字里的版本号比，最后才按价格。避免老型号因为官方价高被选中。 */
  function verKey(name) {
    // 名字里的版本号：claude-opus-5-5 → [5,5]；6 位以上的数字是日期后缀，不算版本
    return (String(name).match(/\d+(?:\.\d+)*/g) || []).filter(function (x) { return x.replace('.', '').length < 6; })
      .join('.').split('.').filter(Boolean).map(Number);
  }
  function cmpVer(a, b) {
    for (var i = 0; i < Math.max(a.length, b.length); i++) { var d = (a[i] || 0) - (b[i] || 0); if (d) return d; }
    return 0;
  }
  function pickFlagship(models, dates) {
    var ok = models.filter(function (x) { return x.offOut && !x.ultraOnly && x.ratio != null && x.ratio < 1; });
    if (!ok.length) return null;
    var top = Math.max.apply(null, ok.map(function (x) { return x.offOut; }));
    var tier = ok.filter(function (x) { return x.offOut >= top * 0.5; });
    var dateOf = function (x) { var d = dates && dates[x.name]; return (d && (d.date || d.seen)) || ''; };
    tier.sort(function (a, b) {
      var da = dateOf(a), db = dateOf(b);
      if (da !== db) return da && db ? (da < db ? 1 : -1) : (da ? -1 : 1);  // 有日期的排前面，日期新的排前面
      return cmpVer(verKey(b.name), verKey(a.name)) || b.offOut - a.offOut;
    });
    return tier[0];
  }
  function buildCompare(vendors, dates) {
    cmpState = { vendors: vendors, dates: dates };
    var picks = [];
    vendors.forEach(function (v) {
      var m = pickFlagship(v.models, dates);
      if (m) picks.push(m);
    });
    picks.sort(function (a, b) { return offVal(b.offOut, b, 'CNY') - offVal(a.offOut, a, 'CNY'); });
    picks = picks.slice(0, 5);
    var list = $('#cmpList'), box = $('#cmp');
    if (!picks.length) { list.innerHTML = '<li class="empty">价格数据暂时读不到，<a class="link-more" target="_blank" rel="noopener" href="https://www.savorheart.com/pricing">去模型广场看看 →</a></li>'; return; }
    // 直接展示当前计价单位下的官方折算价、本站实付价与真实折扣「省 XX%」
    list.innerHTML = picks.map(function (m, i) {
      var l = m.logo, icon = l && l.file ? '<span class="m" style="--src:url(' + esc(logoUrl(l.mono || l.file)) + ')"></span>' : '';
      var ourD = ourVal(m.ourOut), offD = offVal(m.offOut, m);
      var realR = offD > 0 ? clamp(ourD / offD, 0, 1) : m.ratio;
      var saveTxt = fmtSavePct(realR);
      var offStr = fmtAmount(offD), ourStr = fmtAmount(ourD);
      return '<li class="cmp-row" style="--i:' + i + ';--r:' + Math.max(0.015, realR).toFixed(4) + '">' +
        '<span class="sr">' + esc(m.name) + '：官方价 ' + offStr + '，本站价 ' + ourStr + '，省 ' + saveTxt + '</span>' +
        '<div class="cmp-name" aria-hidden="true"><b>' + icon + '<span title="' + esc(m.name) + '">' + esc(m.name) + '</span></b><span class="cmp-save">省 ' + saveTxt + '</span></div>' +
        '<div class="cmp-bars" aria-hidden="true"><span class="cmp-bar off"><i></i></span><span class="cmp-bar our"><i></i></span></div>' +
        '<div class="cmp-vals" aria-hidden="true"><s>' + offStr + '</s><b>' + ourStr + '</b></div></li>';
    }).join('');
    if (reduce) {
      box.classList.add('go');
    } else {
      onceVisible(box, function () { box.classList.add('go'); }, '80px 0px 80px 0px');
      requestAnimationFrame(function () {
        var r = box.getBoundingClientRect();
        if (r.top < window.innerHeight + 60) box.classList.add('go');
      });
    }
  }

  /* ---------- 03 一把 Key：厂商 logo、代码里的 model 自动轮换 ---------- */
  function buildVstack(vendors) {
    $('#vstack').innerHTML = vendors.slice(0, 14).map(function (v) {
      var l = v.logo;
      return '<span title="' + esc(vname(l) + ' · ' + v.models.length + ' 个模型') + '">' + (l.file ? '<span class="m" style="--src:url(' + esc(logoUrl(l.mono || l.file)) + ')"></span>' : esc(l.name.slice(0, 1))) + '</span>';
    }).join('');
  }

  var base = (isSubsite ? location.origin : 'https://api.savorheart.com') + '/v1', model = 'gpt-4o-mini', tab = 'curl', typing = null, codeModels = [], pinnedExample = false;
  $('#baseUrl').textContent = base;
  if (isSubsite && $('.foot-ep')) $('.foot-ep').textContent = base;
  function S(s) { return '<span class="s">' + esc(s) + '</span>'; }
  function K(s) { return '<span class="k">' + esc(s) + '</span>'; }
  function F(s) { return '<span class="f">' + esc(s) + '</span>'; }
  function V(s) { return '<span class="v">' + esc(s) + '</span>'; }
  /** 代码里的模型名：打字中带光标 */
  function M(q) { return '<span class="mdl">' + esc(typing != null ? typing : model) + (typing != null ? '<span class="caret"></span>' : '') + '</span>' + (q || ''); }
  var CODE = {
    curl: function () {
      return {
        html: F('curl') + ' ' + esc(base) + '/chat/completions \\\n  -H ' + S('"Authorization: Bearer $API_KEY"') + ' \\\n  -H ' + S('"Content-Type: application/json"') + ' \\\n  -d ' +
          '<span class="s">\'{\n    "model": "</span>' + M() + '<span class="s">",\n    "messages": [{"role": "user", "content": "你好"}]\n  }\'</span>',
        text: 'curl ' + base + '/chat/completions \\\n  -H "Authorization: Bearer $API_KEY" \\\n  -H "Content-Type: application/json" \\\n  -d \'{\n    "model": "' + model + '",\n    "messages": [{"role": "user", "content": "你好"}]\n  }\''
      };
    },
    py: function () {
      return {
        html: K('from') + ' openai ' + K('import') + ' OpenAI\n\nclient = ' + F('OpenAI') + '(' + V('base_url') + '=' + S('"' + base + '"') + ', ' + V('api_key') + '=' + S('"sk-你的令牌"') + ')\n\nresp = client.chat.completions.' + F('create') + '(\n    ' +
          V('model') + '=<span class="s">"</span>' + M('<span class="s">"</span>') + ',\n    ' + V('messages') + '=[{' + S('"role"') + ': ' + S('"user"') + ', ' + S('"content"') + ': ' + S('"你好"') + '}],\n)\n' + F('print') + '(resp.choices[0].message.content)',
        text: 'from openai import OpenAI\n\nclient = OpenAI(base_url="' + base + '", api_key="sk-你的令牌")\n\nresp = client.chat.completions.create(\n    model="' + model + '",\n    messages=[{"role": "user", "content": "你好"}],\n)\nprint(resp.choices[0].message.content)'
      };
    },
    js: function () {
      return {
        html: K('import') + ' OpenAI ' + K('from') + ' ' + S('"openai"') + ';\n\n' + K('const') + ' client = ' + K('new') + ' ' + F('OpenAI') + '({ ' + V('baseURL') + ': ' + S('"' + base + '"') + ', ' + V('apiKey') + ': ' + S('"sk-你的令牌"') + ' });\n\n' +
          K('const') + ' resp = ' + K('await') + ' client.chat.completions.' + F('create') + '({\n  ' + V('model') + ': <span class="s">"</span>' + M('<span class="s">"</span>') + ',\n  ' + V('messages') + ': [{ ' + V('role') + ': ' + S('"user"') + ', ' + V('content') + ': ' + S('"你好"') + ' }],\n});\nconsole.' + F('log') + '(resp.choices[0].message.content);',
        text: 'import OpenAI from "openai";\n\nconst client = new OpenAI({ baseURL: "' + base + '", apiKey: "sk-你的令牌" });\n\nconst resp = await client.chat.completions.create({\n  model: "' + model + '",\n  messages: [{ role: "user", content: "你好" }],\n});\nconsole.log(resp.choices[0].message.content);'
      };
    }
  };
  var codeBox = $('#codeBox'), codeEl = $('code', codeBox);
  function renderCode(anim) {
    codeEl.innerHTML = CODE[tab]().html;
    if (anim && !reduce) { codeBox.classList.toggle('swap', false); void codeBox.offsetWidth; codeBox.classList.toggle('swap', true); }
  }
  var tabGlide = makeGlide($('.code .tabs'), 'tab-glide');
  $$('.tabs [role=tab]').forEach(function (b) {
    b.addEventListener('click', function () {
      if (b.getAttribute('data-tab') === tab) return;
      tab = b.getAttribute('data-tab');
      $$('.tabs [role=tab]').forEach(function (x) { x.setAttribute('aria-selected', String(x === b)); });
      tabGlide(b);
      renderCode(true);
    });
  });
  tabGlide($('.tabs [aria-selected="true"]'));
  renderCode();

  /** 代码里的 model 严格只选文本对话模型（绝不把视频/图片/音频/嵌入等非对话模型塞进 /chat/completions） */
  var NON_CHAT_MODEL_RE = /(?:seedance|kling|wan\d|wan-|wanx|veo|sora|hailuo|mj[_-\d]|midjourney|niji|image|imagen|banana|dall-e|flux|seedream|seededit|seedvr|suno|lyria|flow-music|seed-audio|tts|whisper|speech|audio|asr|upscale|cleanup|happywan|happy-horse|happyhorse|minimax-h3|cogview|cogvideo|kolors|stable-diffusion|sdxl|sd3|embedding|rerank|moderation|chirp|video)/i;
  function isChatModel(m) {
    return !!(m && m.name && m.ourOut != null && m.offOut != null && !NON_CHAT_MODEL_RE.test(m.name));
  }
  function setCodeModels(vendors) {
    var picked = [];
    vendors.forEach(function (v) {
      var chatList = (v.models || []).filter(isChatModel);
      if (chatList.length) picked.push(chatList[0].name);
    });
    codeModels = picked.slice(0, 8);
    var firstChat = null;
    for (var i = 0; i < vendors.length; i++) {
      var cl = (vendors[i].models || []).filter(isChatModel);
      if (cl.length) { firstChat = cl[cl.length - 1]; break; }
    }
    model = (firstChat && firstChat.name) || codeModels[0] || model;
    renderCode();
    if (reduce || codeModels.length < 2) return;
    var codeWrap = $('.code'), inView = false, hold = false, idx = 0, timer = 0;
    watchVisible(codeWrap, function (v) { inView = v; if (v && !timer) schedule(1600); });
    codeWrap.addEventListener('pointerenter', function () { hold = true; });
    codeWrap.addEventListener('pointerleave', function () { hold = false; });
    function schedule(ms) { clearTimeout(timer); timer = setTimeout(cycle, ms); }
    function cycle() {
      timer = 0;
      if (!inView || pinnedExample) return;
      if (hold || document.hidden) { schedule(1200); return; }
      idx = (idx + 1) % codeModels.length;
      var next = codeModels[idx] === model ? codeModels[(idx + 1) % codeModels.length] : codeModels[idx];
      var cur = model, i = cur.length;
      (function del() {
        if (pinnedExample) return;
        typing = cur.slice(0, i); renderCode();
        if (i-- > 0) { setTimeout(del, 26); return; }
        var j = 0;
        (function type() {
          if (pinnedExample) return;
          typing = next.slice(0, j); renderCode();
          if (j++ < next.length) { setTimeout(type, 48); return; }
          model = next; typing = null; renderCode();
          schedule(3000);
        })();
      })();
    }
  }

  function copy(text, btn) {
    var done = function () { var o = btn.textContent; btn.textContent = '已复制'; setTimeout(function () { btn.textContent = o; }, 1400); };
    if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(text).then(done, function () {});
    else {
      var ta = document.createElement('textarea'); ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select();
      try { document.execCommand('copy'); done(); } catch (e) {}
      ta.remove();
    }
  }
  // 英文界面：复制出去的示例代码也不带中文（2026-12-03，配合 /brand/i18n.js）
  function codeText(t) { return window.SH_LANG === 'en' ? t.replace(/你好/g, 'Hello').replace(/sk-你的令牌/g, 'sk-your-api-key') : t; }
  $('#copyCode').addEventListener('click', function () { copy(codeText(CODE[tab]().text), this); });
  $$('[data-copy]').forEach(function (b) { b.addEventListener('click', function () { copy($(b.getAttribute('data-copy')).textContent, b); }); });

  /* ---------- 02 不降智、04 稳定：数据来自智商检测服务 ---------- */
  function indexOverview() {
    var d = overview || {};
    (d.board || []).forEach(function (r) { if (r.model && r.score != null) scoreOf[r.model] = +r.score; });
    (d.status || []).forEach(function (s) { if (s.model && s.uptime != null) uptimeOf[s.model] = +s.uptime; });
  }
  function barsSVG(str) {
    var tail = str.slice(-72), w = 3, g = 1, n = tail.length, cls = { o: 'o', w: 'w', e: 'e' }, rects = '';
    for (var i = 0; i < n; i++) rects += '<rect x="' + i * (w + g) + '" y="0" width="' + w + '" height="22" class="' + (cls[tail[i]] || 'n') + '"/>';
    return '<svg class="bars" viewBox="0 0 ' + Math.max(1, n * (w + g) - g) + ' 22" preserveAspectRatio="none" aria-hidden="true">' + rects + '</svg>';
  }
  /** 有没有检测数据：智商排行看 board，实时状态看 status 里真正检测过的模型。检测暂停（接口里都是空的）时两样都没有 */
  function hasBoard(d) { return !!(d && d.board && d.board.length); }
  function liveStatus(d) { return ((d && d.status) || []).filter(function (s) { return s.checks; }); }
  /* 智商考试（board / status）没开时用模型指纹检测的数据：每条线路每 fp_every 秒验一次。
     判定 o 一致 / d 有差异 / w 不符 / x 请求报错；颜色和 /iq 页一致（d 黄、w 和 x 红） */
  var FP_BAR = { o: 'o', d: 'w', w: 'e', x: 'e' };
  function fpLines(d) {
    return ((d && d.fprints) || []).filter(function (l) { var c = l.counts || {}; return l.active && (c.o || 0) + (c.d || 0) + (c.w || 0) + (c.x || 0) > 0; });
  }
  function fpUptime(l) { var c = l.counts || {}, ok = (c.o || 0) + (c.d || 0) + (c.w || 0), n = ok + (c.x || 0); return n ? 100 * ok / n : null; }
  function fpBars(l) { return (l.bars || '').replace(/[odwx]/g, function (v) { return FP_BAR[v]; }); }
  function fpDot(v) { return v === 'o' ? 'ok' : v === 'x' ? 'error' : v === '-' ? '' : 'wrong'; }
  function groupName(d, g) { var x = ((d && d.groups) || {})[g]; return x && x.name ? String(x.name).split('：')[0] : g; }
  function fpEvery(d) { var s = d && d.fp_every; return s ? (s >= 60 ? Math.round(s / 60) + ' 分钟' : s + ' 秒') : quickText(d); }
  var quickText = function (d) { var q = d && d.schedule && d.schedule.quick_every; return q ? (q >= 60 ? Math.round(q / 60) + ' 分钟' : q + ' 秒') : '5 分钟'; };
  /** 检测相关的说法（hero 徽章、hero 文案里的“每 5 分钟实测”、02 的排行和考试频率、04 的“实时状态全部公开”）
   * 在 index.html 里默认隐藏，有数据时才显示；检测暂停时显示一句“检测暂停中”，不留空状态、也不说和事实相反的话 */
  function applyDetection(d) {
    var board = hasBoard(d), st = liveStatus(d), fp = fpLines(d), quiz = board || st.length > 0;
    var live = st.length > 0 || fp.length > 0, any = quiz || fp.length > 0;
    $$('[data-quick]').forEach(function (el) { el.textContent = st.length ? quickText(d) : fpEvery(d); });
    $('#heroEyebrow').hidden = !live;
    $('#leadLive').hidden = !live;
    $('#pBoard').hidden = !board;
    $('#pFp').hidden = quiz || !fp.length;
    $('#iqFacts').hidden = !quiz;
    $('#qchips').hidden = !quiz;
    $('#iqPaused').hidden = any;
    if (!quiz && fp.length) $('#iqSub').textContent = '中转站最怕“挂羊头卖狗肉”：便宜的小模型冒充旗舰。我们每 ' + fpEvery(d) +
      '给每条线路验一次模型指纹（分词方式、自报身份、基础题都要对得上），被掉包马上能看出来，结果全部公开。';
    $('#pStatus').hidden = !live;
    $('#liveClaim').hidden = !live;
    $('#liveIn').classList.toggle('solo', !live);
    $('#perkLive').hidden = !any;
    $('#perkPlaza').hidden = any;
    if (!quiz && fp.length) $('#perkLive span').textContent = '可用率与模型指纹随时可查';
    if (!live) $('#statUptime').parentNode.parentNode.hidden = true;  // 没数据时不显示可用率这一格，免得一个“—”
    if (!reduce) requestAnimationFrame(revealVisibleOrPassed);
  }
  function heroStatus(d) {
    var st = liveStatus(d).filter(function (s) { return s.uptime != null; });
    var ups = st.length ? st.map(function (s) { return s.uptime; }) : fpLines(d).map(fpUptime).filter(function (u) { return u != null; });
    var avg = ups.length ? ups.reduce(function (a, u) { return a + u; }, 0) / ups.length : null;
    if (avg != null) onceVisible($('.stats'), function () { countTo($('#statUptime'), avg, { fmt: function (v) { return v.toFixed(1); } }); });
    if (!st.length) {
      var fp = fpLines(d);
      if (!fp.length) return;
      var fbad = fp.filter(function (l) { return l.verdict === 'x'; }).length;
      $('#heroLive').textContent = fbad ? fbad + ' 条线路最近一次检测报错' : fp.length + ' 条线路运行正常 · 每 ' + fpEvery(d) + '验一次指纹';
      var hDot1 = $('#heroEyebrow .pulse-dot');
      if (hDot1) hDot1.classList.toggle('warn', !!fbad);
      return;
    }
    var bad = st.filter(function (s) { return s.last && s.last.status === 'error'; }).length;
    $('#heroLive').textContent = bad ? bad + ' 个模型最近一次检测异常' : '全部模型运行正常 · 每 ' + quickText(d) + '实测';
    var hDot2 = $('#heroEyebrow .pulse-dot');
    if (hDot2) hDot2.classList.toggle('warn', !!bad);
  }
  function renderIQ(d) {
    var sch = d.schedule || {};
    if (sch.full_times && sch.full_times.length) $('#iqFull').textContent = '每天 ' + sch.full_times.length + ' 次';
    if (sch.quick_every) $('#iqQuick').textContent = quickText(d);
    var cats = d.categories ? Object.keys(d.categories).map(function (k) { return d.categories[k]; }) : [];
    if (cats.length) {
      $('#iqCats').textContent = cats.length + ' 类';
      var qc = $('#qchips');
      qc.style.setProperty('--n', (cats.length * 0.16 + 1.8).toFixed(2) + 's');
      qc.innerHTML = cats.map(function (c, i) { return '<span class="qchip" style="--i:' + i + '">' + esc(c) + '</span>'; }).join('');
      if (!reduce) watchVisible(qc, function (v) { qc.classList.toggle('run', v); });
    }
    if (!hasBoard(d)) return;  // 没有排行数据时整块隐藏（applyDetection），不显示空状态
    var board = d.board.slice(0, 5), bl = $('#boardList');
    bl.innerHTML = board.map(function (r, i) {
      var sc = Number(r.score) || 0;
      return '<li class="row"><span class="rk">' + (i + 1) + '</span><span class="nm">' + esc(r.model) + '</span><span class="sc">' + sc.toFixed(1) +
        '</span><span class="bar"><i style="--w:0" data-w="' + clamp(sc / 100, 0, 1) + '"></i></span></li>';
    }).join('');
    onceVisible(bl, function () { requestAnimationFrame(function () { $$('.bar i', bl).forEach(function (i) { i.style.setProperty('--w', i.getAttribute('data-w')); }); }); });
  }
  /** 一条指纹线路：模型名 + 分组名，右边是 right，下面是最近 24 小时的色条 */
  function fpRow(d, l, right) {
    return '<li><div class="st-top"><span class="dot ' + fpDot(l.verdict) + '"></span><span class="name">' + esc(l.model) +
      '<small>' + esc(groupName(d, l.group)) + '</small></span><span class="up">' + right + '</span></div>' + barsSVG(fpBars(l)) + '</li>';
  }
  function lastAt(ts) { var t = Math.max.apply(null, ts.concat([0])); return t ? '更新于 ' + ago(t) : ''; }
  function renderFp(d) {
    var fp = fpLines(d);
    if (!fp.length || hasBoard(d)) return;
    $('#fpList').innerHTML = fp.slice(0, 6).map(function (l) {
      return fpRow(d, l, l.match == null ? '—' : '吻合 ' + l.match.toFixed(l.match === 100 ? 0 : 1) + '%');
    }).join('');
  }
  function renderStatus(d) {
    var st = liveStatus(d).sort(function (a, b) { return b.checks - a.checks; });
    if (!st.length) {
      var fp = fpLines(d);
      if (!fp.length) return;  // 没有数据时整块隐藏（applyDetection）
      $('#statusList').innerHTML = fp.slice(0, 5).map(function (l) {
        var u = fpUptime(l);
        return fpRow(d, l, u == null ? '—' : u.toFixed(u === 100 ? 0 : 1) + '%');
      }).join('');
      $('#statusAt').textContent = lastAt(fp.map(function (l) { return l.last ? l.last.ts : 0; }));
      return;
    }
    $('#statusList').innerHTML = st.slice(0, 5).map(function (s) {
      var ls = s.last ? s.last.status : '';
      return '<li><div class="st-top"><span class="dot ' + esc(ls) + '"></span><span class="name">' + esc(s.model) + '</span><span class="up">' +
        (s.uptime == null ? '—' : s.uptime.toFixed(s.uptime === 100 ? 0 : 1) + '%') + '</span></div>' + barsSVG(s.bars || '') + '</li>';
    }).join('');
    var lastTs = Math.max.apply(null, st.map(function (s) { return s.last ? s.last.ts : 0; }).concat([0]));
    $('#statusAt').textContent = lastTs ? '更新于 ' + ago(lastTs) : '';
  }
  // 检测数据空闲时先取：决定哪些说法显示（首屏徽章、可用率）；分站不请求主站专属 /iq 接口，避免 404
  if (isSubsite) {
    applyDetection(null);
  } else {
    idle(function () {
      loadOverview().then(function (d) { indexOverview(); applyDetection(d); heroStatus(d); if (galaxy) galaxy.refreshCard(); })
        .catch(function () { applyDetection(null); });
    });
  }
  /** 作品是按 1100×688 的窗口画的（和智商检测页一致），这里整体缩放到框的宽度，不会被裁掉头部 */
  function fitArt(box) {
    var f = $('iframe', box);
    if (f) f.style.transform = 'scale(' + (box.clientWidth / 1100).toFixed(4) + ')';
  }
  if (!isSubsite) {
    onceVisible($('#iq'), function () {
      loadOverview().then(function (d) { renderIQ(d); renderFp(d); }).catch(function () {});
      (function renderDemoArt() {
        var box = $('#artBox');
        if (!box) return;
        box.innerHTML =
          '<svg viewBox="0 0 520 320" width="100%" height="100%" style="display:block;background:radial-gradient(circle at 50% 42%,rgba(125,164,255,.16),rgba(10,14,24,.94))" aria-label="Benchmark visual sample">' +
          '<line x1="40" y1="256" x2="480" y2="256" stroke="rgba(255,255,255,.16)" stroke-width="2" stroke-dasharray="6 8"/>' +
          '<g stroke="currentColor" fill="none" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" opacity=".88">' +
          '<circle cx="185" cy="222" r="34" stroke="#7da4ff"/><circle cx="335" cy="222" r="34" stroke="#52e0c4"/>' +
          '<path d="M185 222 L252 222 L305 162 L214 162 Z" stroke="#c9d6ff"/><path d="M305 162 L335 222 M305 162 L322 138 L348 138" stroke="#c9d6ff"/>' +
          '<path d="M234 156 C220 112 246 78 274 88 C294 95 288 128 268 144 C256 154 244 160 234 156 Z" fill="rgba(245,248,255,.92)" stroke="none"/>' +
          '<path d="M278 96 L332 108 C318 126 292 128 274 114 Z" fill="#f5a45b" stroke="none"/>' +
          '<circle cx="266" cy="98" r="3" fill="#0b0e16" stroke="none"/>' +
          '</g><text x="260" y="292" text-anchor="middle" fill="rgba(200,214,240,.65)" font-size="13" font-family="ui-monospace,monospace">Standalone SVG Sample · Live Benchmark at savorheart.com/iq</text></svg>';
        var cap = $('#artCap');
        if (cap) cap.textContent = '演示占位作品 · 线上站实时收录各前沿模型 HTML 绘图评测';
      })();
    }, '300px');
    onceVisible($('#live'), function () {
      loadOverview().then(renderStatus).catch(function () {});
    }, '300px');
  }

  /* 重试示意图：SVG 自带的动画，滚出视口就暂停 */
  var route = $('#route');
  if (route && route.pauseAnimations) {
    if (reduce) route.pauseAnimations();
    else watchVisible(route, function (v) { if (v) route.unpauseAnimations(); else route.pauseAnimations(); });
  }
})();

