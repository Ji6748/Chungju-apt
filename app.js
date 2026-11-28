/* 청주 아파트 매물 - 모바일 웹앱 (정적 / GitHub Pages)
   데이터: ./data.json (build_data.py로 생성)
   외부 라이브러리 없음. */
(() => {
  'use strict';

  const PAGE = 24;
  const STORE_KEY = 'cj-apt-filters-v1';
  const DISMISS_KEY = 'cj-apt-install-dismissed-v1';
  const THEME_KEY = 'cj-apt-theme-v1';
  const TRADE_TABS = [['', '전체'], ['월세', '월세'], ['전세', '전세'], ['매매', '매매']];
  const SOURCE_LABELS = { naver: '네이버', hogangnono: '호갱노노' };
  const SORT_VALUES = ['confirm', 'price_asc', 'price_desc', 'area_desc'];
  const PYEONG_TABS = [['', '전체'], ['20미만', '20평 미만'], ['20대', '20평대'],
    ['30대', '30평대'], ['40이상', '40평대 이상']];
  const PYEONG_PER_M2 = 3.305785;

  const $ = (sel) => document.querySelector(sel);

  const els = {
    subtitle: $('#subtitle'),
    themeBtn: $('#themeBtn'),
    refreshBtn: $('#refreshBtn'),
    tradeTabs: $('#tradeTabs'),
    dongBar: $('#dongBar'),
    guRow: $('#guRow'),
    guBar: $('#guBar'),
    sourceBar: $('#sourceBar'),
    pyeongBar: $('#pyeongBar'),
    resultCount: $('#resultCount'),
    resetBtn: $('#resetBtn'),
    q: $('#q'),
    qClear: $('#qClear'),
    sort: $('#sort'),
    loadingBox: $('#loadingBox'),
    errorBox: $('#errorBox'),
    errorMsg: $('#errorMsg'),
    errorHint: $('#errorHint'),
    retryBtn: $('#retryBtn'),
    emptyBox: $('#emptyBox'),
    emptyResetBtn: $('#emptyResetBtn'),
    list: $('#list'),
    listFoot: $('#listFoot'),
    moreBtn: $('#moreBtn'),
    endNow: $('#endNow'),
    sentinel: $('#sentinel'),
    footMeta: $('#footMeta'),
    installBar: $('#installBar'),
    installHint: $('#installHint'),
    installBtn: $('#installBtn'),
    installClose: $('#installClose'),
    toast: $('#toast'),
  };

  const state = {
    gu: '',
    dong: '',
    trade: '',
    source: '',
    pyeong: '',
    q: '',
    qNorm: '',
    sort: 'confirm',
    visible: PAGE,
  };

  let DATA = null;
  let RECORDS = [];
  let GU_LIST = [];
  let DONG_LIST = [];
  let SOURCE_LIST = [];
  let filtered = [];
  let observer = null;
  let deferredPrompt = null;
  let refreshing = false;
  let qTimer = null;
  let toastTimer = null;
  let loadToken = 0;

  /* ---------------- 유틸 ---------------- */

  function esc(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, (ch) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    }[ch]));
  }

  function norm(value) {
    return String(value == null ? '' : value).replace(/\s+/g, '').toLowerCase();
  }

  function num(value) {
    return typeof value === 'number' && isFinite(value) ? value : null;
  }

  function manwonText(value) {
    const n = num(value);
    if (n === null) return '-';
    const rounded = Math.round(n);
    const eok = Math.floor(rounded / 10000);
    const man = rounded % 10000;
    if (eok > 0) return man > 0 ? `${eok}억 ${man.toLocaleString('ko-KR')}` : `${eok}억`;
    return rounded.toLocaleString('ko-KR');
  }

  function fmtArea(value) {
    const n = num(value);
    if (n === null) return '';
    const rounded = Math.round(n * 10) / 10;
    return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
  }

  function pyeongOf(rec) {
    if (typeof rec.pyeong === 'number' && isFinite(rec.pyeong)) return rec.pyeong;
    const supply = num(rec.area_supply);
    const exclusive = num(rec.area_exclusive);
    const area = supply && supply > 0 ? supply : (exclusive && exclusive > 0 ? exclusive : null);
    return area ? Math.round(area / PYEONG_PER_M2) : null;
  }

  function pyeongBucket(rec) {
    const p = pyeongOf(rec);
    if (p === null) return '미상';
    if (p < 20) return '20미만';
    if (p < 30) return '20대';
    if (p < 40) return '30대';
    return '40이상';
  }

  function shortDate(value) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value || '');
    if (!m) return '';
    const year = Number(m[1]);
    const now = new Date().getFullYear();
    return year === now
      ? `${Number(m[2])}/${Number(m[3])}`
      : `${String(year).slice(2)}.${Number(m[2])}.${Number(m[3])}`;
  }

  function stampText(label) {
    const m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/.exec(label || '');
    return m ? `${Number(m[2])}/${Number(m[3])} ${m[4]}:${m[5]}` : '';
  }

  function reducedMotion() {
    return window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  function toast(message) {
    if (!els.toast) return;
    els.toast.textContent = message;
    els.toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => els.toast.classList.remove('show'), 2400);
  }

  function safeStoreGet(key) {
    try { return localStorage.getItem(key); } catch { return null; }
  }
  function safeStoreSet(key, value) {
    try { localStorage.setItem(key, value); } catch { /* private mode */ }
  }

  /* ---------------- 테마 (라이트 기본 / 헤더 버튼으로 전환) ---------------- */

  function currentTheme() {
    return document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
  }

  function applyTheme(theme, persist) {
    const next = theme === 'dark' ? 'dark' : 'light';
    const dark = next === 'dark';
    document.documentElement.setAttribute('data-theme', next);
    if (els.themeBtn) {
      els.themeBtn.setAttribute('aria-pressed', dark ? 'true' : 'false');
      els.themeBtn.setAttribute('aria-label', dark ? '라이트 모드로 전환' : '다크 모드로 전환');
      els.themeBtn.title = dark ? '라이트 모드' : '다크 모드';
    }
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', dark ? '#0b1220' : '#0e7490');
    if (persist) safeStoreSet(THEME_KEY, next);
  }

  function toggleTheme() {
    const next = currentTheme() === 'dark' ? 'light' : 'dark';
    applyTheme(next, true);
    toast(next === 'dark' ? '다크 모드로 바꿨어요' : '라이트 모드로 바꿨어요');
  }

  /* ---------------- 데이터 ---------------- */

  function validateData(data) {
    if (!data || typeof data !== 'object') throw new Error('data.json이 비어 있습니다');
    if (!Array.isArray(data.records) || data.records.length === 0) {
      throw new Error('data.json에 records가 없습니다');
    }
    if (!data.summary || typeof data.summary.total !== 'number') {
      throw new Error('data.json에 summary가 없습니다');
    }
    const sample = data.records[0];
    if (!sample || typeof sample.complex_name !== 'string' || typeof sample.trade_type !== 'string') {
      throw new Error('data.json 레코드 형식이 올바르지 않습니다');
    }
  }

  async function fetchData() {
    const url = `./data.json?ts=${Date.now()}`;
    const res = await fetch(url, { cache: 'no-store' });
    if (!res.ok) throw new Error(`data.json HTTP ${res.status}`);
    const data = await res.json();
    validateData(data);
    return data;
  }

  function applyData(data) {
    DATA = data;
    RECORDS = data.records.map((r) => {
      const rec = Object.assign({}, r);
      // 검색창은 단지명 전용 (동 이름으로 검색하면 동 전체가 걸리는 혼동 방지)
      rec._search = norm([rec.complex_name, rec.building_name].filter(Boolean).join(' '));
      rec._py = pyeongOf(rec);
      rec._pyb = pyeongBucket(rec);
      return rec;
    });
    const summary = data.summary || {};
    GU_LIST = Object.keys(summary.by_gu || {});
    DONG_LIST = dongListForState();
    SOURCE_LIST = Object.keys(summary.by_source || {}).filter((k) => SOURCE_LABELS[k]);
    if (SOURCE_LIST.length === 0) {
      const found = new Set(RECORDS.map((r) => r.source_key));
      SOURCE_LIST = ['naver', 'hogangnono'].filter((k) => found.has(k));
    }
  }

  /* ---------------- 상태 복원 ---------------- */

  function readSavedState() {
    const params = new URLSearchParams(window.location.search);
    if ([...params.keys()].length > 0) {
      return {
        gu: params.get('gu') || '',
        dong: params.get('dong') || '',
        trade: params.get('trade') || '',
        source: params.get('source') || '',
        pyeong: params.get('pyeong') || '',
        q: params.get('q') || '',
        sort: params.get('sort') || 'confirm',
      };
    }
    const raw = safeStoreGet(STORE_KEY);
    if (!raw) return null;
    try { return JSON.parse(raw); } catch { return null; }
  }

  function restoreState() {
    const saved = readSavedState();
    if (saved) {
      if (typeof saved.gu === 'string') state.gu = saved.gu;
      if (typeof saved.dong === 'string') state.dong = saved.dong;
      if (typeof saved.trade === 'string') state.trade = saved.trade;
      if (typeof saved.source === 'string') state.source = saved.source;
      if (typeof saved.pyeong === 'string') state.pyeong = saved.pyeong;
      if (typeof saved.q === 'string') state.q = saved.q.slice(0, 60);
      if (typeof saved.sort === 'string') state.sort = saved.sort;
    }
    sanitizeState();
  }

  function sanitizeState() {
    if (!GU_LIST.includes(state.gu)) state.gu = GU_LIST[0] || '';
    DONG_LIST = dongListForState();
    if (!DONG_LIST.includes(state.dong)) state.dong = '';
    if (!TRADE_TABS.some(([value]) => value === state.trade)) state.trade = '';
    if (!SOURCE_LIST.includes(state.source)) state.source = '';
    if (!PYEONG_TABS.some(([value]) => value === state.pyeong)) state.pyeong = '';
    if (!SORT_VALUES.includes(state.sort)) state.sort = 'confirm';
    state.q = String(state.q || '').trim().slice(0, 60);
    state.qNorm = norm(state.q);
  }

  function isFiltered() {
    const guChanged = GU_LIST.length > 1 && state.gu !== (GU_LIST[0] || '');
    return Boolean(state.dong || state.trade || state.source || state.pyeong || state.q
      || state.sort !== 'confirm' || guChanged);
  }

  function syncUrl() {
    const params = new URLSearchParams();
    if (GU_LIST.length > 1 && state.gu) params.set('gu', state.gu);
    if (state.dong) params.set('dong', state.dong);
    if (state.trade) params.set('trade', state.trade);
    if (state.source) params.set('source', state.source);
    if (state.pyeong) params.set('pyeong', state.pyeong);
    if (state.q) params.set('q', state.q);
    if (state.sort !== 'confirm') params.set('sort', state.sort);
    const qs = params.toString();
    try {
      window.history.replaceState(null, '', window.location.pathname + (qs ? `?${qs}` : ''));
    } catch { /* file:// 등 */ }
    safeStoreSet(STORE_KEY, JSON.stringify({
      gu: state.gu, dong: state.dong, trade: state.trade,
      source: state.source, pyeong: state.pyeong, q: state.q, sort: state.sort,
    }));
  }

  /* ---------------- 필터/집계 ---------------- */

  function matches(rec, skip) {
    if (skip !== 'gu' && state.gu && rec.gu !== state.gu) return false;
    if (skip !== 'dong' && state.dong && rec.dong !== state.dong) return false;
    if (skip !== 'trade' && state.trade && rec.trade_type !== state.trade) return false;
    if (skip !== 'source' && state.source && rec.source_key !== state.source) return false;
    if (skip !== 'pyeong' && state.pyeong && rec._pyb !== state.pyeong) return false;
    if (skip !== 'q' && state.qNorm && !rec._search.includes(state.qNorm)) return false;
    return true;
  }

  function dongListForState() {
    const counts = new Map();
    for (const rec of RECORDS) {
      if (state.gu && rec.gu !== state.gu) continue;
      if (!rec.dong) continue;
      counts.set(rec.dong, (counts.get(rec.dong) || 0) + 1);
    }
    return [...counts.entries()]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'ko'))
      .map(([dong]) => dong);
  }

  function countWhere(skip, predicate) {
    let n = 0;
    for (const rec of RECORDS) {
      if (matches(rec, skip) && (!predicate || predicate(rec))) n += 1;
    }
    return n;
  }

  function sortRows(rows) {
    const byName = (a, b) => a.complex_name.localeCompare(b.complex_name, 'ko');
    if (state.sort === 'price_asc') {
      rows.sort((a, b) => {
        const av = num(a.deposit_manwon);
        const bv = num(b.deposit_manwon);
        return (av === null ? Infinity : av) - (bv === null ? Infinity : bv)
          || (num(a.monthly_manwon) ?? Infinity) - (num(b.monthly_manwon) ?? Infinity)
          || byName(a, b);
      });
    } else if (state.sort === 'price_desc') {
      rows.sort((a, b) => {
        const av = num(a.deposit_manwon);
        const bv = num(b.deposit_manwon);
        return (bv === null ? -Infinity : bv) - (av === null ? -Infinity : av)
          || (num(b.monthly_manwon) ?? -1) - (num(a.monthly_manwon) ?? -1)
          || byName(a, b);
      });
    } else if (state.sort === 'area_desc') {
      rows.sort((a, b) => {
        const av = num(a.area_exclusive);
        const bv = num(b.area_exclusive);
        return (bv === null ? -1 : bv) - (av === null ? -1 : av) || byName(a, b);
      });
    } else {
      rows.sort((a, b) => {
        const ad = a.confirm_date || '';
        const bd = b.confirm_date || '';
        return bd.localeCompare(ad)
          || (num(b.deposit_manwon) ?? -1) - (num(a.deposit_manwon) ?? -1)
          || byName(a, b);
      });
    }
    return rows;
  }

  /* ---------------- 칩 UI ---------------- */

  function chipHTML(kind, value, label, count) {
    return `<button type="button" class="chip${kind === 'source' || kind === 'gu' || kind === 'pyeong' ? ' sm' : ''}"`
      + ` data-kind="${kind}" data-value="${esc(value)}" aria-pressed="false">`
      + `<span>${esc(label)}</span><span class="n">${count}</span></button>`;
  }

  function buildChips() {
    els.tradeTabs.innerHTML = TRADE_TABS.map(([value, label]) => (
      `<button type="button" data-trade="${esc(value)}" aria-pressed="false">`
      + `${value ? '<span class="dot" aria-hidden="true"></span>' : ''}`
      + `<span>${esc(label)}</span><span class="n">0</span></button>`
    )).join('');

    els.dongBar.innerHTML = chipHTML('dong', '', '전체', 0)
      + DONG_LIST.map((dong) => chipHTML('dong', dong, dong, 0)).join('');

    els.sourceBar.innerHTML = chipHTML('source', '', '전체', 0)
      + SOURCE_LIST.map((key) => chipHTML('source', key, SOURCE_LABELS[key], 0)).join('');

    els.pyeongBar.innerHTML = PYEONG_TABS
      .map(([value, label]) => chipHTML('pyeong', value, label, 0)).join('');

    if (GU_LIST.length > 1) {
      els.guRow.hidden = false;
      els.guBar.innerHTML = GU_LIST.map((gu) => chipHTML('gu', gu, gu, 0)).join('');
    } else {
      els.guRow.hidden = true;
      els.guBar.innerHTML = '';
    }
  }

  function assignCount(btn, count) {
    if (!btn) return;
    btn.dataset.count = String(count);
    const n = btn.querySelector('.n');
    if (n) n.textContent = count.toLocaleString('ko-KR');
  }

  function renderChips() {
    els.tradeTabs.querySelectorAll('button[data-trade]').forEach((btn) => {
      const value = btn.dataset.trade;
      btn.setAttribute('aria-pressed', value === state.trade ? 'true' : 'false');
      assignCount(btn, countWhere('trade', value ? (r) => r.trade_type === value : null));
    });

    els.dongBar.querySelectorAll('button[data-kind="dong"]').forEach((btn) => {
      const value = btn.dataset.value;
      btn.setAttribute('aria-pressed', value === state.dong ? 'true' : 'false');
      assignCount(btn, countWhere('dong', value ? (r) => r.dong === value : null));
    });

    els.sourceBar.querySelectorAll('button[data-kind="source"]').forEach((btn) => {
      const value = btn.dataset.value;
      btn.setAttribute('aria-pressed', value === state.source ? 'true' : 'false');
      assignCount(btn, countWhere('source', value ? (r) => r.source_key === value : null));
    });

    els.pyeongBar.querySelectorAll('button[data-kind="pyeong"]').forEach((btn) => {
      const value = btn.dataset.value;
      btn.setAttribute('aria-pressed', value === state.pyeong ? 'true' : 'false');
      assignCount(btn, countWhere('pyeong', value ? (r) => r._pyb === value : null));
    });

    els.guBar.querySelectorAll('button[data-kind="gu"]').forEach((btn) => {
      const value = btn.dataset.value;
      btn.setAttribute('aria-pressed', value === state.gu ? 'true' : 'false');
      assignCount(btn, countWhere('gu', value ? (r) => r.gu === value : null));
    });

    els.resetBtn.hidden = !isFiltered();
  }

  /* ---------------- 카드 ---------------- */

  function areaHTML(rec) {
    const supply = num(rec.area_supply);
    const exclusive = num(rec.area_exclusive);
    const pyeong = num(rec._py);
    const parts = [];
    if (supply) parts.push(`공급 ${fmtArea(supply)}`);
    if (exclusive) parts.push(`전용 ${fmtArea(exclusive)}㎡`);
    const detail = parts.length
      ? `<span class="areadetail">(${parts.join(' / ')})</span>` : '';
    const basis = supply ? '공급면적 기준' : '전용면적 기준';
    if (pyeong) {
      return `<p class="arealine"><span class="pybig" title="평형은 ${basis}">${pyeong}평</span>${detail}</p>`;
    }
    if (parts.length) return `<p class="arealine">${detail}</p>`;
    return '';
  }

  function priceHTML(rec) {
    const deposit = rec.deposit_manwon;
    if (rec.trade_type === '월세') {
      let monthlyMax = '';
      if (rec.range_max_text) {
        monthlyMax = rec.range_max_text.includes('~')
          ? rec.range_max_text.split('~').pop().trim()
          : rec.range_max_text;
        if (monthlyMax.includes('/')) monthlyMax = monthlyMax.split('/').pop().trim();
      }
      const range = monthlyMax ? `<span class="rmax">~${esc(monthlyMax)}</span>` : '';
      return '<div class="price wolse">'
        + `<span class="pgroup"><span class="plabel">보증금</span><span class="amt">${manwonText(deposit)}</span></span>`
        + '<span class="slash">/</span>'
        + `<span class="pgroup"><span class="plabel">월세</span><span class="amt">${manwonText(rec.monthly_manwon)}</span>${range}</span>`
        + '<span class="unit">만원</span></div>';
    }
    const label = rec.trade_type === '전세' ? '보증금' : '매매가';
    const range = rec.range_max_text
      ? `<span class="rmax">~ ${esc(String(rec.range_max_text).replace(/^[^0-9억]*/, ''))}</span>` : '';
    return '<div class="price">'
      + `<span class="plabel">${label}</span><span class="amt">${manwonText(deposit)}</span>`
      + `<span class="unit">만원</span>${range}</div>`;
  }

  function cardHTML(rec) {
    const trade = rec.trade_type;
    const cls = trade === '매매' ? 'sale' : trade === '전세' ? 'jeonse' : 'wolse';
    const date = rec.confirm_date
      ? `<span class="date">${esc(shortDate(rec.confirm_date))} 확인</span>`
      : '<span class="date unknown">확인일 미상</span>';
    const metaParts = [];
    if (rec.dong) metaParts.push(`<span class="dong">${esc(rec.dong)}</span>`);
    if (rec.floor_text) metaParts.push(`<span>${esc(rec.floor_text)}</span>`);
    if (rec.direction) metaParts.push(`<span>${esc(rec.direction)}</span>`);
    const meta = metaParts.length
      ? `<div class="meta">${metaParts.join('<span class="dot">·</span>')}</div>` : '';
    const building = rec.building_name
      ? `<span class="bld">${esc(rec.building_name)}</span>` : '';
    const realtor = rec.realtor
      ? `<span class="realtor" title="${esc(rec.realtor)}">${esc(rec.realtor)}</span>`
      : '<span class="realtor"></span>';
    const viewLabel = `${rec.complex_name}${rec.building_name ? ' ' + rec.building_name : ''} 매물 보기`;
    const view = rec.url
      ? `<a class="view" href="${esc(rec.url)}" target="_blank" rel="noopener noreferrer" aria-label="${esc(viewLabel)}">매물 보기`
        + '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'
        + '<path d="M5 12h13"></path><path d="m13 6 6 6-6 6"></path></svg></a>'
      : '';
    const foot = (rec.realtor || rec.url)
      ? `<div class="cardfoot">${realtor}${view}</div>` : '';

    return `<article class="card ${cls}" data-id="${esc(rec.id)}" data-trade="${esc(trade)}"`
      + ` data-dong="${esc(rec.dong)}" data-source="${esc(rec.source_key)}"`
      + ` data-price="${num(rec.deposit_manwon) ?? ''}" data-monthly="${num(rec.monthly_manwon) ?? ''}"`
      + ` data-area="${num(rec.area_exclusive) ?? ''}" data-pyeong="${rec._py ?? ''}"`
      + ` data-pyeong-bucket="${esc(rec._pyb)}" data-confirm="${esc(rec.confirm_date || '')}">`
      + '<div class="cardtop">'
      + `<span class="badge trade ${cls}">${esc(trade)}</span>`
      + `<span class="badge src ${esc(rec.source_key)}">${esc(rec.source_label)}</span>`
      + date
      + '</div>'
      + `<h2 class="complex">${esc(rec.complex_name)}${building}</h2>`
      + priceHTML(rec)
      + meta
      + areaHTML(rec)
      + foot
      + '</article>';
  }

  /* ---------------- 목록 렌더 ---------------- */

  function applyFilters(options) {
    const opts = options || {};
    state.qNorm = norm(state.q);
    filtered = sortRows(RECORDS.filter((rec) => matches(rec, null)));
    state.visible = Math.max(PAGE, Math.min(state.visible, filtered.length || PAGE));
    if (opts.reset !== false) state.visible = PAGE;

    renderChips();
    renderSubtitle();
    renderList(true);
    renderResult();
    syncUrl();

    if (opts.scroll) scrollToResults();
  }

  function renderList(reset) {
    if (reset) els.list.innerHTML = '';
    const start = reset ? 0 : els.list.children.length;
    const end = Math.min(state.visible, filtered.length);
    let html = '';
    for (let i = start; i < end; i += 1) {
      html += `<li class="item">${cardHTML(filtered[i])}</li>`;
    }
    if (html) els.list.insertAdjacentHTML('beforeend', html);

    const remaining = filtered.length - end;
    els.list.hidden = filtered.length === 0;
    els.emptyBox.hidden = filtered.length !== 0;
    els.listFoot.hidden = remaining <= 0;
    els.moreBtn.textContent = `더 보기 (${remaining.toLocaleString('ko-KR')}건)`;
    els.endNow.hidden = filtered.length === 0 || remaining > 0;
  }

  function renderResult() {
    els.resultCount.textContent = `${filtered.length.toLocaleString('ko-KR')}건`;
  }

  function renderSubtitle() {
    const stamp = stampText(DATA ? DATA.generated_at_label : '');
    const total = DATA ? DATA.summary.total : 0;
    let place = '청주';
    if (state.gu) place = state.gu;
    else if (GU_LIST.length > 1) place = '청주 전체';
    const bits = [place, `전체 ${total.toLocaleString('ko-KR')}건`];
    if (stamp) bits.push(`${stamp} 기준`);
    els.subtitle.textContent = bits.join(' · ');
  }

  function renderFooter() {
    if (!DATA) return;
    const s = DATA.summary;
    const stamp = stampText(DATA.generated_at_label);
    els.footMeta.textContent = [
      stamp ? `데이터 기준 ${stamp}` : '',
      `매매 ${s.by_trade['매매'] || 0}`,
      `전세 ${s.by_trade['전세'] || 0}`,
      `월세 ${s.by_trade['월세'] || 0}`,
      `단지 ${s.complex_count || 0}곳`,
    ].filter(Boolean).join(' · ');
  }

  function showMore() {
    if (state.visible >= filtered.length) return;
    state.visible = Math.min(state.visible + PAGE, filtered.length);
    renderList(false);
  }

  function scrollToResults() {
    if (window.scrollY < 160) return;
    const stickyH = document.querySelector('.stickybar').offsetHeight;
    const mainTop = els.list.getBoundingClientRect().top + window.scrollY;
    const target = Math.max(0, mainTop - stickyH - document.querySelector('.toolrow').offsetHeight - 18);
    window.scrollTo({ top: target, behavior: reducedMotion() ? 'auto' : 'smooth' });
  }

  /* ---------------- 초기화/이벤트 ---------------- */

  function setLoading(on) {
    els.loadingBox.hidden = !on;
    if (on) {
      els.errorBox.hidden = true;
      els.emptyBox.hidden = true;
    }
  }

  function showError(error) {
    els.loadingBox.hidden = true;
    els.list.hidden = true;
    els.listFoot.hidden = true;
    els.endNow.hidden = true;
    els.emptyBox.hidden = true;
    els.errorBox.hidden = false;
    els.errorMsg.textContent = '네트워크 상태를 확인한 뒤 다시 시도해 주세요.';
    if (window.location.protocol === 'file:') {
      els.errorHint.textContent = '파일로 바로 열면 데이터를 읽을 수 없어요. 폴더에서 python3 -m http.server를 실행하거나 GitHub Pages 주소로 접속해 주세요.';
    } else {
      els.errorHint.textContent = `data.json을 읽지 못했어요 (${error && error.message ? error.message : '알 수 없는 오류'})`;
    }
  }

  function resetAll() {
    state.gu = GU_LIST[0] || '';
    state.dong = '';
    state.trade = '';
    state.source = '';
    state.pyeong = '';
    state.q = '';
    state.sort = 'confirm';
    els.q.value = '';
    els.qClear.hidden = true;
    els.sort.value = 'confirm';
    applyFilters({ reset: true, scroll: true });
  }

  function bindEvents() {
    els.tradeTabs.addEventListener('click', (event) => {
      const btn = event.target.closest('button[data-trade]');
      if (!btn) return;
      state.trade = btn.dataset.trade;
      applyFilters({ reset: true, scroll: true });
    });

    els.dongBar.addEventListener('click', (event) => {
      const btn = event.target.closest('button[data-kind="dong"]');
      if (!btn) return;
      state.dong = btn.dataset.value;
      applyFilters({ reset: true, scroll: true });
    });

    els.pyeongBar.addEventListener('click', (event) => {
      const btn = event.target.closest('button[data-kind="pyeong"]');
      if (!btn) return;
      state.pyeong = btn.dataset.value;
      applyFilters({ reset: true, scroll: true });
    });

    els.sourceBar.addEventListener('click', (event) => {
      const btn = event.target.closest('button[data-kind="source"]');
      if (!btn) return;
      state.source = btn.dataset.value;
      applyFilters({ reset: true, scroll: true });
    });

    els.guBar.addEventListener('click', (event) => {
      const btn = event.target.closest('button[data-kind="gu"]');
      if (!btn) return;
      state.gu = btn.dataset.value;
      state.dong = '';
      DONG_LIST = dongListForState();
      buildChips();
      applyFilters({ reset: true, scroll: true });
    });

    els.sort.addEventListener('change', () => {
      state.sort = els.sort.value;
      applyFilters({ reset: true, scroll: true });
    });

    els.q.addEventListener('input', () => {
      els.qClear.hidden = els.q.value.length === 0;
      clearTimeout(qTimer);
      qTimer = setTimeout(() => {
        state.q = els.q.value.trim();
        applyFilters({ reset: true, scroll: true });
      }, 140);
    });

    els.q.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') {
        event.preventDefault();
        clearTimeout(qTimer);
        state.q = els.q.value.trim();
        applyFilters({ reset: true, scroll: true });
        els.q.blur();
      }
    });

    els.qClear.addEventListener('click', () => {
      els.q.value = '';
      els.qClear.hidden = true;
      state.q = '';
      applyFilters({ reset: true, scroll: true });
      els.q.focus();
    });

    els.resetBtn.addEventListener('click', resetAll);
    els.emptyResetBtn.addEventListener('click', resetAll);
    els.retryBtn.addEventListener('click', () => boot());
    els.moreBtn.addEventListener('click', showMore);
    els.refreshBtn.addEventListener('click', refresh);
    els.themeBtn.addEventListener('click', toggleTheme);

    let ticking = false;
    window.addEventListener('scroll', () => {
      if (ticking) return;
      ticking = true;
      window.requestAnimationFrame(() => {
        document.body.classList.toggle('is-scrolled', window.scrollY > 4);
        ticking = false;
      });
    }, { passive: true });

    window.addEventListener('beforeinstallprompt', (event) => {
      event.preventDefault();
      deferredPrompt = event;
      scheduleInstall(600);
    });
    window.addEventListener('appinstalled', () => {
      els.installBar.hidden = true;
      deferredPrompt = null;
    });
    els.installClose.addEventListener('click', dismissInstall);
    els.installBtn.addEventListener('click', onInstallClick);
  }

  function setupObserver() {
    if (!('IntersectionObserver' in window)) return;
    if (observer) observer.disconnect();
    observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) showMore();
    }, { rootMargin: '700px 0px' });
    observer.observe(els.sentinel);
  }

  async function boot() {
    setLoading(true);
    els.errorBox.hidden = true;
    els.list.hidden = false;
    const token = ++loadToken;
    try {
      const data = await fetchData();
      if (token !== loadToken) return;
      applyData(data);
      restoreState();
      els.q.value = state.q;
      els.qClear.hidden = state.q.length === 0;
      els.sort.value = state.sort;
      buildChips();
      renderFooter();
      applyFilters({ reset: true, scroll: false });
      setLoading(false);
      scheduleInstall(2200);
    } catch (error) {
      if (token === loadToken) showError(error);
    }
  }

  async function refresh() {
    if (refreshing) return;
    refreshing = true;
    els.refreshBtn.classList.add('spinning');
    els.refreshBtn.disabled = true;
    const started = Date.now();
    try {
      const data = await fetchData();
      applyData(data);
      sanitizeState();
      els.q.value = state.q;
      els.qClear.hidden = state.q.length === 0;
      els.sort.value = state.sort;
      buildChips();
      renderFooter();
      applyFilters({ reset: true, scroll: false });
      toast('최신 데이터로 새로고침했어요');
    } catch (error) {
      if (DATA) toast('새로고침 실패 · 기존 데이터를 보여드려요');
      else showError(error);
    } finally {
      const wait = Math.max(0, 650 - (Date.now() - started));
      setTimeout(() => {
        els.refreshBtn.classList.remove('spinning');
        els.refreshBtn.disabled = false;
        refreshing = false;
      }, wait);
    }
  }

  /* ---------------- 홈 화면 추가 ---------------- */

  function isStandalone() {
    return (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches)
      || window.navigator.standalone === true;
  }

  function isIOS() {
    const ua = window.navigator.userAgent || '';
    return /iPad|iPhone|iPod/.test(ua)
      || (window.navigator.platform === 'MacIntel' && window.navigator.maxTouchPoints > 1);
  }

  function scheduleInstall(delay) {
    if (isStandalone()) return;
    const dismissed = Number(safeStoreGet(DISMISS_KEY) || 0);
    if (dismissed && Date.now() - dismissed < 30 * 24 * 60 * 60 * 1000) return;
    if (!deferredPrompt && !isIOS()) return;
    setTimeout(() => {
      if (isStandalone()) return;
      els.installHint.textContent = isIOS()
        ? 'Safari 공유 → 홈 화면에 추가'
        : '앱처럼 전체 화면으로 열 수 있어요';
      els.installBtn.textContent = isIOS() ? '방법' : '추가';
      els.installBar.hidden = false;
    }, delay || 2000);
  }

  function dismissInstall() {
    els.installBar.hidden = true;
    safeStoreSet(DISMISS_KEY, String(Date.now()));
  }

  async function onInstallClick() {
    if (isIOS()) {
      toast('Safari 하단 공유 버튼을 누르고 "홈 화면에 추가"를 선택해 주세요');
      return;
    }
    if (!deferredPrompt) {
      dismissInstall();
      return;
    }
    deferredPrompt.prompt();
    try { await deferredPrompt.userChoice; } catch { /* noop */ }
    deferredPrompt = null;
    dismissInstall();
  }

  function registerSW() {
    if (!('serviceWorker' in navigator)) return;
    if (!/^https?:$/.test(window.location.protocol)) return;
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch(() => { /* 오프라인 캐시는 부가 기능 */ });
    });
  }

  /* ---------------- 시작 ---------------- */

  bindEvents();
  setupObserver();
  registerSW();
  applyTheme(currentTheme(), false);
  boot();
})();
