/* 00-core.js */
// HB UX core — shared helpers for the Premium shell overlay.
// The overlay reads the same public package the renderer reads; it never writes data.
(() => {
  const cache = {};
  const decode = b64 => {
    const bytes = Uint8Array.from(atob(b64), c => c.charCodeAt(0));
    return new TextDecoder('utf-8').decode(bytes);
  };
  // Synchronous read keeps every enhancement a pure function of the current DOM + package.
  function loadCase(id) {
    if (!/^case\d{3,}(?:-v\d+)?$/.test(id || '')) return null;
    if (cache[id] !== undefined) return cache[id];
    const key = id + '/public-dashboard.v1.json';
    let text = null;
    try {
      if (location.protocol === 'file:') {
        // Offline catalog arrives asynchronously; do not cache a miss before it is ready.
        if (!window.hbFileCatalog) return null;
        const enc = window.hbFileCatalog[key];
        if (typeof enc === 'string') text = decode(enc);
      } else {
        const x = new XMLHttpRequest();
        x.open('GET', new URL('./' + key, document.baseURI).href, false);
        x.send();
        if (x.status === 200) text = x.responseText;
      }
      cache[id] = text ? JSON.parse(text) : null;
    } catch (e) { cache[id] = null; }
    return cache[id];
  }

  // Short bibliographic handle: organisation acronym + year when the title names one,
  // otherwise the first words of the title. Full title always stays available.
  const ORGS = [
    [/American Society of Hematology/i, 'ASH'], [/International Myeloma Working Group/i, 'IMWG'],
    [/European Hematology Association/i, 'EHA'], [/European Society for Medical Oncology|\bESMO\b/, 'ESMO'],
    [/\bNCCN\b|National Comprehensive Cancer Network/, 'NCCN'], [/\(PDQ®?\)|\bPDQ\b/, 'NCI PDQ'],
    [/Society of Skeletal Radiology/i, 'SSR'], [/\bISUOG\b/, 'ISUOG'], [/\bWFNS\b/, 'WFNS'],
    [/European Expert Panel/i, 'European Expert Panel'], [/AO Spine/i, 'AO Spine'],
    [/World Health Organization|\bWHO\b/, 'WHO'], [/International Consensus Classification|\bICC\b/, 'ICC'],
  ];
  function shortCitation(title, year) {
    const t = String(title || '');
    for (const [re, name] of ORGS) if (re.test(t)) return name + (year ? ' ' + year : '');
    const w = t.split(/\s+/).filter(Boolean);
    const head = w.length > 6 ? w.slice(0, 6).join(' ') + '…' : t;
    return head + (year ? ', ' + year : '');
  }

  window.HBUX = {
    loadCase,
    shortCitation,
    caseId: () => {
      const q = (new URLSearchParams(location.search).get('case') || '').trim().toLowerCase();
      if (/^case\d{3,}(?:-v\d+)?$/.test(q)) return q;
      const h1 = (document.querySelector('.hb-case-strip h1')?.textContent || '').trim().toLowerCase();
      if (/^case\d{3,}(?:-v\d+)?$/.test(h1)) return h1;
      const sel = (document.querySelector('.hb-case-selector input')?.value || '').trim().toLowerCase();
      if (/^case\d{3,}(?:-v\d+)?$/.test(sel)) return sel;
      return '';
    },
    view: () => new URLSearchParams(location.search).get('view'),
    esc: s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])),
    plural: (n, one, few, many) => n + ' ' + (n === 1 ? one : many),
    // setTimeout, not requestAnimationFrame: rAF pauses in background tabs.
    observe(fn, opts) {
      let queued = false;
      const run = () => { queued = false; try { fn(); } catch (e) { console.warn('[hb-ux]', e); } };
      new MutationObserver(() => { if (!queued) { queued = true; setTimeout(run, 16); } })
        .observe(document.documentElement, Object.assign({ subtree: true, childList: true }, opts || {}));
      run();
      return () => { if (!queued) { queued = true; setTimeout(run, 16); } };
    },
  };
})();

/* 10-a11y.js */
// HB UX FIX: a11y — readiness chip is not an emergency; role="alert" made screen readers
// interrupt on every load. Downgrade to a polite status. Survives React re-renders.
(() => {
  const fix = () => document.querySelectorAll('.hb-readiness[role="alert"]')
    .forEach(el => { el.setAttribute('role', 'status'); el.setAttribute('aria-live', 'polite'); });
  new MutationObserver(fix).observe(document.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: ['role'] });
  fix();
})();

/* 20-evidence.js */
// HB UX FIX: evidence block tidy-up (text nodes only, re-applied after React renders)
(() => {
  const tidy = () => {
    document.querySelectorAll('.hb-arg__source').forEach(b => {
      const t = (b.textContent || '').trim();
      if (t === 'Source' && b.dataset.generic !== 'true') b.dataset.generic = 'true';
    });
    document.querySelectorAll('.hb-arg__text strong').forEach(s => {
      for (const n of s.childNodes) if (n.nodeType === 3 && /:\s*-\s+/.test(n.nodeValue)) n.nodeValue = n.nodeValue.replace(/:\s*-\s+/, ': ');
    });
    document.querySelectorAll('.hb-item-evidence__support, .hb-item-evidence__refute, .hb-item-neutral').forEach(sec => {
      const h = sec.querySelector(':scope > .hb-item-heading'); if (!h) return;
      const n = String(sec.querySelectorAll('.hb-arg').length);
      if (sec.dataset.empty !== 'true' && h.dataset.count !== n) h.dataset.count = n;
    });
  };
  new MutationObserver(tidy).observe(document.documentElement, { subtree: true, childList: true });
  tidy();
})();

/* 30-history.js */
// HB UX FIX: "Хронологія" — vertical case journey (CASE028-style) on the timeline view
(() => {
  const KIND = {
    laboratory_panel:   { label: 'Labs',      cls: 'lab' },
    imaging_study:      { label: 'Imaging', cls: 'img' },
    pathology_procedure:{ label: 'Morphology',   cls: 'path' },
    consultation:       { label: 'Consultations', cls: 'cons' },
  };
  const kindOf = k => KIND[k] || { label: 'Other', cls: 'other' };
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const MON = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec']; const dmy = d => d ? Number(d.slice(8, 10)) + ' ' + MON[Number(d.slice(5, 7)) - 1] + ' ' + d.slice(0, 4) : '';
  const dm = d => d ? Number(d.slice(8, 10)) + ' ' + MON[Number(d.slice(5, 7)) - 1] : '';
  const plural = (n, one, few, many) => n + ' ' + (n === 1 ? one : many);
    let filter = 'all';

  const params = () => new URLSearchParams(location.search);
  const caseId = () => window.HBUX.caseId();
  const isTimeline = () => params().get('view') === 'timeline';
  let curMode = 'calendar';
  const mode = () => curMode;

  const load = id => { const d = window.HBUX.loadCase(id); return d ? d.clinical_history || null : null; };


  function model(h) {
    const findings = {};
    for (const f of h.findings || []) (findings[f.event_id] ||= []).push(f);
    return (h.events || []).map(e => {
      const adm = (e.administrative_dates || []).map(a => a.date).filter(Boolean).sort()[0] || null;
      const fs = findings[e.id] || [];
      let snippet = '';
      const cleanSnip = txt => { const lit = (e.literal || '').trim(); let s = String(txt || ''); if (lit && s.startsWith(lit)) s = s.slice(lit.length).replace(/^[\s:.–—-]+/, ''); return s; }; const f = fs.find(x => x.finding_type_label === 'clinical description' && /^[A-Z0-9]/.test(cleanSnip(x.text))) || fs.find(x => x.finding_type_label === 'clinical description') || fs[0];
      if (f && f.text) {
        snippet = f.text;
        const lit = (e.literal || '').trim();
        if (lit && snippet.startsWith(lit)) snippet = snippet.slice(lit.length).replace(/^[\s:.–—-]+/, '');
        if (snippet.length > 190) snippet = snippet.slice(0, 186).replace(/\s+\S*$/, '') + '…';
      }
      return {
        id: e.id, title: e.literal, kind: e.event_kind,
        date: e.date || null, docDate: e.date ? null : adm,
        sortDate: e.date || adm || '9999-99-99',
        obs: e.observation_count || 0, finds: e.finding_count || fs.length, snippet,
      };
    }).sort((a, b) => a.sortDate.localeCompare(b.sortDate) || a.title.localeCompare(b.title, 'en'));
  }

  function cardHTML(ev) {
    const k = kindOf(ev.kind);
    const meta = [ev.obs ? plural(ev.obs, 'value', 'values', 'values') : '', ev.finds ? plural(ev.finds, 'description', 'descriptions', 'descriptions') : ''].filter(Boolean).join(' · ');
    return `<article class="hbj-card hbj-${k.cls}" data-kind="${esc(ev.kind)}">
      <div class="hbj-card__main">
        <span class="hbj-tag">${esc(k.label)}</span>
        <h4>${esc(ev.title)}</h4>
        ${ev.snippet ? `<p>${esc(ev.snippet)}</p>` : ''}
        ${meta ? `<small>${esc(meta)}</small>` : ''}
      </div>
      <button type="button" class="hbj-open" data-event="${esc(ev.id)}" data-date="${esc(ev.date || '')}">Record and source<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M6 3l5 5-5 5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
    </article>`;
  }

  function render(root, h) {
    const all = model(h);
    const counts = {};
    for (const e of all) counts[e.kind] = (counts[e.kind] || 0) + 1;
    const list = all.filter(e => filter === 'all' || e.kind === filter);
    const dated = list.filter(e => e.date || e.docDate);
    const undated = list.filter(e => !e.date && !e.docDate);
    const exact = all.filter(e => e.date).map(e => e.date).sort();
    const period = exact.length ? `${dmy(exact[0])} — ${dmy(exact.at(-1))}` : '';

    // group: year -> date -> events
    const years = new Map();
    for (const e of dated) {
      const y = e.sortDate.slice(0, 4);
      if (!years.has(y)) years.set(y, new Map());
      const key = (e.date ? 'x' : 'd') + e.sortDate;
      const g = years.get(y);
      if (!g.has(key)) g.set(key, []);
      g.get(key).push(e);
    }

    const chips = [['all', 'All', all.length], ...Object.keys(KIND).filter(k => counts[k]).map(k => [k, KIND[k].label, counts[k]])]
      .map(([k, l, n]) => `<button type="button" class="hbj-chip${filter === k ? ' is-on' : ''}" data-filter="${k}" aria-pressed="${filter === k}">${esc(l)}<b>${n}</b></button>`).join('');

    let body = '';
    for (const [y, groups] of years) {
      body += `<section class="hbj-year"><h3>${y}</h3><ol>`;
      for (const [key, evs] of groups) {
        const isDoc = key[0] === 'd';
        const d = evs[0].sortDate;
        body += `<li class="hbj-row${isDoc ? ' is-doc' : ''}">
          <div class="hbj-when"><time datetime="${d}">${dm(d)}</time>${isDoc ? '<small>document date</small>' : ''}<i class="hbj-node" aria-hidden="true"></i></div>
          <div class="hbj-stack">${evs.map(cardHTML).join('')}</div></li>`;
      }
      body += `</ol></section>`;
    }
    if (undated.length) body += `<section class="hbj-year hbj-undated"><h3>Undated</h3><ol><li class="hbj-row is-doc"><div class="hbj-when"><time>—</time><i class="hbj-node" aria-hidden="true"></i></div><div class="hbj-stack">${undated.map(cardHTML).join('')}</div></li></ol></section>`;
    if (!list.length) body = '<p class="hbj-empty">No records of this type.</p>';

    root.innerHTML = `<header class="hbj-head">
        <div><h2>Chronology</h2><p>${esc(period)}${period ? ' · ' : ''}${plural(all.length, 'record', 'records', 'records')}</p></div>
        <div class="hbj-switch" role="group" aria-label="History view">
          <button type="button" data-mode="journey" aria-pressed="true">Chronology</button>
          <button type="button" data-mode="calendar" aria-pressed="false">TimeSets</button>
        </div>
      </header>
      <div class="hbj-filters" role="group" aria-label="Record type">${chips}</div>
      <div class="hbj-body">${body}</div>
      <p class="hbj-note">Filled dot — date of the study. Hollow — only the document date (issue or registration) is known.</p>`;
  }

  function calendarSwitch(ws) {
    if (ws.querySelector('.hbj-back')) return;
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'hbj-back'; b.textContent = '← Chronology';
    b.addEventListener('click', () => { (curMode = 'journey'); sync(); window.scrollTo({ top: 0 }); });
    ws.prepend(b);
  }

  function openRecord(id, date) {
    if (window.HBTimeSets) { window.HBTimeSets.openRecord(id); return; }
    (curMode = 'calendar'); sync();
    const tryClick = (n) => {
      let btn = document.querySelector(`.hb-time-workspace .hb-time-event[data-event-id="${CSS.escape(id)}"]`);
      if (!btn && date) {
        const chip = document.querySelector(`.hb-time-workspace button[data-month="${date.slice(0, 7)}"]`);
        if (chip && chip.getAttribute('aria-pressed') !== 'true') chip.click();
      }
      if (!btn) { if (n < 12) return setTimeout(() => tryClick(n + 1), 80); return; }
      btn.click();
      setTimeout(() => {
        const detail = document.querySelector('.hb-time-workspace .mui-timeline__detail') || btn;
        detail.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 120);
    };
    tryClick(0);
  }

  function sync() {
    const ws = document.querySelector('.hb-time-workspace');
    let root = document.getElementById('hb-journey');
    const on = isTimeline() && ws;
    if (!on) { if (root) root.remove(); document.documentElement.classList.remove('hbj-on'); return; }
    const h = load(caseId());
    if (!h || !(h.events || []).length) { if (root) root.remove(); document.documentElement.classList.remove('hbj-on'); return; }
    calendarSwitch(ws);
    if (!root) {
      root = document.createElement('section');
      root.id = 'hb-journey'; root.className = 'hbj';
      root.addEventListener('click', ev => {
        const t = ev.target.closest('button'); if (!t) return;
        if (t.dataset.mode) { (curMode = t.dataset.mode); sync(); }
        else if (t.dataset.filter) { filter = t.dataset.filter; root.dataset.case = ''; sync(); }
        else if (t.dataset.event) openRecord(t.dataset.event, t.dataset.date);
      });
    }
    if (root.nextElementSibling !== ws) ws.parentNode.insertBefore(root, ws);
    if (root.dataset.caseId !== caseId()) { filter = 'all'; root.dataset.caseId = caseId(); }
    const sig = caseId() + '|' + filter;
    if (root.dataset.case !== sig) { render(root, h); root.dataset.case = sig; }
    document.documentElement.classList.toggle('hbj-on', mode() === 'journey');
  }

  let queued = false;
  const schedule = () => { if (queued) return; queued = true; setTimeout(() => { queued = false; sync(); }, 16); };
  new MutationObserver(schedule).observe(document.documentElement, { subtree: true, childList: true });
  for (const fn of ['pushState', 'replaceState']) { const o = history[fn]; history[fn] = function () { const r = o.apply(this, arguments); schedule(); return r; }; }
  addEventListener('popstate', schedule);
  schedule();
})();

/* 40-naming.js */
// HB UX FIX: naming — «Перебіг» (що і коли) vs «Дані й джерела» (цифри й документи)
(() => {
  const RAIL = { 'Timeline': 'Course', 'History': 'Data' };
  const MOBILE = { 'Timeline': 'Course', 'History': 'Data' };
  const HEAD = { 'History': 'Data & sources', 'Medical history': 'Calendar' };
  const swapText = (el, map) => {
    for (const n of el.childNodes) if (n.nodeType === 3) { const t = n.nodeValue.trim(); if (map[t]) n.nodeValue = n.nodeValue.replace(t, map[t]); }
  };
  const fix = () => {
    document.querySelectorAll('.hb-rail .MuiListItemButton-root').forEach(b => {
      const a = b.getAttribute('aria-label'); if (RAIL[a]) b.setAttribute('aria-label', RAIL[a]);
      b.querySelectorAll('span').forEach(s => swapText(s, RAIL));
    });
    document.querySelectorAll('.hb-mobile-nav .MuiBottomNavigationAction-label').forEach(s => swapText(s, MOBILE));
    document.querySelectorAll('.MuiTooltip-tooltip').forEach(t => swapText(t, RAIL));
    document.querySelectorAll('main h1, main h2').forEach(h => { if (h.closest('.hb-case-strip')) return; swapText(h, HEAD); });
    const st = document.getElementById('history-tab-sources');
    if (st) swapText(st, { 'Sources': 'Documents' });
    document.querySelectorAll('.hb-case-strip .hb-case-count').forEach(btn => {
      for (const n of btn.childNodes) if (n.nodeType === 3 && /\bsources?\b/i.test(n.nodeValue))
        n.nodeValue = n.nodeValue.replace(/\bsources\b/i, 'documents').replace(/\bsource\b/i, 'document');
    });
    document.querySelectorAll('.hb-canvas > .hb-run-id').forEach(el => {
      const pending = /not yet recorded/.test(el.textContent || '') ? 'true' : 'false';
      if (el.dataset.pending !== pending) el.dataset.pending = pending;
    });
    const ev = document.getElementById('history-tab-events');
    if (ev) {
      ev.style.display = 'none';
      if (ev.getAttribute('aria-selected') === 'true') document.getElementById('history-tab-measurements')?.click();
    }
  };
  let q = false;
  new MutationObserver(() => { if (q) return; q = true; setTimeout(() => { q = false; fix(); }, 16); })
    .observe(document.documentElement, { subtree: true, childList: true, characterData: true });
  fix();
})();

/* 50-supports.js */
// HB UX FIX: «Джерельні опори» — положення джерел, на які спирається кандидатне міркування
(() => {
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const plural = (n, one, few, many) => n + ' ' + (n === 1 ? one : many);
  const P = () => new URLSearchParams(location.search);
  const caseId = () => window.HBUX.caseId();
  const view = () => P().get('view');
  const load = id => window.HBUX.loadCase(id);


  const TYPE = { guideline: ['Guideline', 'guide'], evidence_summary: ['Evidence summary', 'review'], pmid: ['PubMed publication', 'pub'] };
  const STATE = {
    present: ['present in data', 'ok'], assessed_absent: ['checked: absent', 'ok'], not_reported: ['not described', 'gap'],
    indeterminate: ['indeterminate', 'gap'], conflicting: ['conflicting', 'warn'],
  };
  const DISC = { specific: ['discriminates hypotheses', 'spec'], shared: ['shared feature', 'shared'], undetermined: ['discriminating value not established', 'undet'] };

  function model(d) {
    const c = d?.projection?.candidate; if (!c || !(c.evidence_matrix || []).length) return null;
    const lib = d.reasoning_log?.source_library || [];
    const byTitle = new Map(lib.map(x => [x.title, x]));
    const ev = new Map((c.external_evidence || []).map(e => {
      const L = byTitle.get(e.title) || {};
      const [tLabel, tCls] = TYPE[e.source_type] || [L.type_label || 'Source', 'other'];
      return [e.id, { id: e.id, thesis: e.proposition, applicability: e.applicability, title: e.title, year: e.year || L.year,
        url: L.url || (/^PMID:/.test(L.bibliographic_id || '') ? 'https://pubmed.ncbi.nlm.nih.gov/' + L.bibliographic_id.slice(5) + '/' : ''),
        pmid: (L.bibliographic_id || '').replace(/^PMID:/, ''), tLabel, tCls,
        short: window.HBUX.shortCitation(e.title, e.year || L.year) }];
    }));
    const hyp = new Map((c.hypotheses || []).map(h => [h.id, h]));
    const work = new Map((c.workup || []).map(w => [w.id, w]));
    return { c, ev, hyp, work, matrix: c.evidence_matrix, pubs: new Set([...ev.values()].map(e => e.title)).size };
  }

  // positions that support a given hypothesis: matrix rows + workup steps discriminating it
  function forHypothesis(m, hid) {
    const ids = new Set();
    for (const r of m.matrix) if ((r.hypothesis_ids || []).includes(hid)) (r.evidence_refs || []).forEach(x => ids.add(x));
    return [...ids].map(i => m.ev.get(i)).filter(Boolean);
  }
  const shortTitle = t => { const w = String(t || '').split(/\s+/); return w.length > 7 ? w.slice(0, 7).join(' ') + '…' : t; };
  const hLabel = h => h ? (h.rank ? h.rank + ' · ' : '') + (h.short_label || h.label) : '';

  function citeHTML(e) {
    return `<div class="hbs-cite"><span class="hbs-type hbs-type--${e.tCls}">${esc(e.tLabel)}</span>
      <b class="hbs-short" title="${esc(e.title)}">${esc(e.title)}${e.year && !String(e.title || '').includes(String(e.year)) ? ', ' + esc(e.year) : ''}</b>
      ${e.url ? `<a class="hbs-link" href="${esc(e.url)}" target="_blank" rel="noopener noreferrer">${e.pmid ? 'PMID ' + esc(e.pmid) : 'Source'}<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M6 3H3v10h10v-3M9 3h4v4M13 3L7 9" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg></a>` : ''}</div>`;
  }
  function thesisHTML(e) {
    return `<li class="hbs-thesis" id="hbs-${esc(e.id)}"><p>${esc(e.thesis)}</p>${citeHTML(e)}
      ${e.applicability ? `<details class="hbs-why"><summary>Relevance to this case</summary><p>${esc(e.applicability)}</p></details>` : ''}</li>`;
  }

  let filter = 'all';
  function render(root, m) {
    const diag = [...m.hyp.values()].filter(h => m.matrix.some(r => (r.hypothesis_ids || []).includes(h.id)))
      .sort((a, b) => (a.rank ?? 99) - (b.rank ?? 99));
    const wf = filter.startsWith('w:') ? filter.slice(2) : null;
    const rows = m.matrix.filter(r => filter === 'all' || (wf ? (r.workup_refs || []).includes(wf) : (r.hypothesis_ids || []).includes(filter)));
    const usedInRows = new Set(m.matrix.flatMap(r => r.evidence_refs || []));
    const other = [...m.ev.values()].filter(e => !usedInRows.has(e.id));
    const chips = [['all', 'All questions', m.matrix.length], ...diag.map(h => [h.id, hLabel(h), m.matrix.filter(r => (r.hypothesis_ids || []).includes(h.id)).length])]
      .map(([k, l, n]) => `<button type="button" class="hbj-chip${filter === k ? ' is-on' : ''}" data-hfilter="${esc(k)}" aria-pressed="${filter === k}">${esc(l)}<b>${n}</b></button>`).join('')
      + (wf && m.work.get(wf) ? `<button type="button" class="hbj-chip is-on" data-hfilter="all" aria-pressed="true">Plan step: ${esc(m.work.get(wf).label)} ✕</button>` : '');

    const cards = rows.map(r => {
      const [sL, sC] = STATE[r.patient_state] || [r.patient_state, 'gap'];
      const [dL, dC] = DISC[r.discriminating_value] || ['', 'undet'];
      const evs = (r.evidence_refs || []).map(i => m.ev.get(i)).filter(Boolean);
      const hs = (r.hypothesis_ids || []).map(i => m.hyp.get(i)).filter(Boolean);
      const ws = (r.workup_refs || []).map(i => m.work.get(i)).filter(Boolean);
      return `<article class="hbs-card" id="hbs-row-${esc(r.id)}">
        <header class="hbs-card__head">
          <h3>${esc(r.discriminator)}</h3>
          <div class="hbs-meta"><span class="hbs-disc hbs-disc--${dC}">${esc(dL)}</span>${hs.map(h => `<span class="hbs-hyp">${esc(hLabel(h))}</span>`).join('')}</div>
        </header>
        <div class="hbs-cols">
          <section class="hbs-patient"><h4>In the patient <span class="hbs-state hbs-state--${sC}">${esc(sL)}</span></h4>
            <p>${esc(r.patient_interpretation)}</p>
            ${(r.missing_data || []).length ? `<p class="hbs-missing"><b>Missing:</b> ${esc(r.missing_data.join(' '))}</p>` : ''}</section>
          <section class="hbs-sources"><h4>What the sources say <span class="hbs-count">${plural(evs.length, 'statement', 'statements', 'statements')}</span></h4>
            <ol>${evs.map(thesisHTML).join('')}</ol></section>
        </div>
        ${ws.length ? `<footer class="hbs-next"><span>What to check:</span>${ws.map(w => `<button type="button" class="hbs-step" data-workup="${esc(w.id)}">${esc(w.label)}<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M6 3l5 5-5 5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg></button>`).join('')}</footer>` : ''}
      </article>`;
    }).join('');

    root.innerHTML = `<header class="hbj-head">
        <div><h2>Supporting literature</h2>
        <p>${plural(m.matrix.length, 'discriminating question', 'discriminating questions', 'discriminating questions')} · ${plural(m.ev.size, 'statement', 'statements', 'statements')} from ${plural(m.pubs, 'publication', 'publications', 'publications')}</p></div>
        <div class="hbj-switch" role="group" aria-label="Reasoning view">
          <button type="button" data-smode="article" aria-pressed="false">Analysis</button>
          <button type="button" data-smode="supports" aria-pressed="true">Supporting literature</button>
        </div>
      </header>
      <p class="hbs-rule">A guideline defines a rule or action. Only the patient's data confirm whether a feature is present — so they stand side by side, not merged.</p>
      <div class="hbj-filters" role="group" aria-label="Hypothesis">${chips}</div>
      <div class="hbs-list">${cards || '<p class="hbj-empty">No discriminating questions for this hypothesis.</p>'}</div>
      ${other.length && filter === 'all' ? `<details class="hbs-other"><summary>Statements used only in answers and the plan · ${other.length}</summary><ol>${other.map(thesisHTML).join('')}</ol></details>` : ''}`;
  }

  // switch placed above the article
  function articleSwitch(m) {
    let sw = document.getElementById('hbs-article-switch');
    const art = document.querySelector('.hb-reasoning-article');
    if (!art) return;
    if (!sw) {
      sw = document.createElement('div'); sw.id = 'hbs-article-switch'; sw.className = 'hbs-article-switch';
      sw.innerHTML = `<div class="hbj-switch" role="group" aria-label="Reasoning view"><button type="button" data-smode="article" aria-pressed="true">Analysis</button><button type="button" data-smode="supports" aria-pressed="false">Supporting literature · ${m.ev.size}</button></div>`;
      sw.addEventListener('click', onClick);
    }
    const header = art.querySelector('.hb-reasoning-article__header');
    if (header && sw.parentNode !== header) header.appendChild(sw);
  }

  let mode = 'article';
  function onClick(ev) {
    const t = ev.target.closest('button'); if (!t) return;
    if (t.dataset.smode) { mode = t.dataset.smode; sync(); window.scrollTo({ top: 0 }); }
    else if (t.dataset.hfilter) { filter = t.dataset.hfilter; const r = document.getElementById('hb-supports'); if (r) r.dataset.sig = ''; sync(); }
    else if (t.dataset.workup) {
      try { sessionStorage.setItem('hb-scroll-to', 'workup-' + t.dataset.workup); } catch (e) {}
      const u = new URL(location.href); u.searchParams.set('view', 'gaps'); u.searchParams.delete('hb_support'); location.href = u.href;
    }
  }

  // hypothesis card on overview: "Спирається на"
  function overviewLink(m) {
    const card = document.querySelector('.hb-overview-differential .hb-v1-leading');
    if (!card) return;
    const sel = document.querySelector('.hb-overview-differential .hb-v1-diff__row[aria-pressed="true"]');
    const hid = sel?.dataset.hypothesisId || P().get('hypothesis');
    if (!hid) return;
    const evs = forHypothesis(m, hid);
    let box = card.querySelector('.hbs-onhyp');
    if (!evs.length) { if (box) box.remove(); return; }
    if (box && box.dataset.h === hid) return;
    if (!box) { box = document.createElement('div'); box.className = 'hbs-onhyp'; }
    box.dataset.h = hid;
    const pubs = [...new Map(evs.map(e => [e.title, e])).values()];
    box.innerHTML = `<span class="hbs-onhyp__label">Supporting literature</span>
      <span class="hbs-onhyp__list">${pubs.slice(0, 3).map(e => `<span class="hbs-onhyp__item"><span class="hbs-type hbs-type--${e.tCls}">${esc(e.tLabel)}</span> <span title="${esc(e.title)}">${esc(e.short)}</span></span>`).join('')}${pubs.length > 3 ? `<span class="hbs-onhyp__item hbs-onhyp__more">and ${plural(pubs.length - 3, 'more source', 'more sources', 'more sources')}</span>` : ''}</span>
      <button type="button" class="hbs-onhyp__go" data-goto-supports="${esc(hid)}">${plural(evs.length, 'statement', 'statements', 'statements')}<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M6 3l5 5-5 5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg></button>`;
    const anchor = card.querySelector('.hb-v1-leading__headline');
    if (anchor && box.parentNode !== anchor) anchor.appendChild(box);
  }
  function planLinks(m) {
    document.querySelectorAll('article.hb-workup-item[id^="workup-W"]').forEach(a => {
      const wid = a.id.slice(7); if (a.querySelector('.hbs-onstep')) return;
      const n = m.matrix.filter(r => (r.workup_refs || []).includes(wid)).length;
      const w = m.work.get(wid); const nEv = w ? (w.evidence_refs || []).length : 0;
      if (!n && !nEv) return;
      const b = document.createElement('button'); b.type = 'button'; b.className = 'hbs-onstep';
      if (n) b.dataset.gotoSupports = wid;
      b.textContent = 'Supporting literature · ' + plural(nEv || n, 'statement', 'statements', 'statements');
      if (!n) b.disabled = true;
      a.appendChild(b);
    });
  }
  document.addEventListener('click', ev => {
    const t = ev.target.closest('[data-goto-supports]'); if (!t) return;
    const u = new URL(location.href); u.searchParams.set('view', 'reasoning'); u.searchParams.set('hb_support', t.dataset.gotoSupports); location.href = u.href;
  });

  function sync() {
    const d = load(caseId()); const m = d && model(d);
    if (!m) return;
    if (view() === 'overview') overviewLink(m);
    if (view() === 'gaps') planLinks(m);
    const art = document.querySelector('.hb-reasoning-article');
    let root = document.getElementById('hb-supports');
    if (view() !== 'reasoning' || !art) { if (root) root.remove(); document.documentElement.classList.remove('hbs-on'); return; }
    const deep = P().get('hb_support');
    if (deep && !sync.deepDone) { sync.deepDone = true; mode = 'supports'; if (m.hyp.has(deep)) filter = deep; else if (/^W\d+$/.test(deep) && m.work.has(deep)) filter = 'w:' + deep; }
    articleSwitch(m);
    if (!root) { root = document.createElement('section'); root.id = 'hb-supports'; root.className = 'hbj hbs'; root.addEventListener('click', onClick); }
    const host = art.parentNode;
    if (root.parentNode !== host || root.nextElementSibling !== art) host.insertBefore(root, art);
    const sig = caseId() + '|' + filter;
    if (root.dataset.sig !== sig) { render(root, m); root.dataset.sig = sig; }
    document.documentElement.classList.toggle('hbs-on', mode === 'supports');
  }

  // scroll to a remembered target after navigation (e.g. plan step)
  function pendingScroll() {
    let id = null; try { id = sessionStorage.getItem('hb-scroll-to'); } catch (e) {}
    if (!id) return;
    const el = document.getElementById(id);
    if (el) { try { sessionStorage.removeItem('hb-scroll-to'); } catch (e) {} setTimeout(() => { el.scrollIntoView({ behavior: 'smooth', block: 'start' }); el.focus?.({ preventScroll: true }); el.classList.add('hbs-flash'); setTimeout(() => el.classList.remove('hbs-flash'), 2200); }, 150); }
  }

  let q = false;
  const schedule = () => { if (q) return; q = true; setTimeout(() => { q = false; sync(); pendingScroll(); }, 16); };
  new MutationObserver(schedule).observe(document.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: ['aria-pressed'] });
  addEventListener('popstate', schedule);
  schedule();
})();

/* 55-observations.js */
// HB UX FIX: «Розгляд даних» — grouped, filterable record review instead of one flat list.
// Clinically meaningful groups first; the bulk of non-specific records is folded by default.
(() => {
  const CATS = [
    ['Needs explanation', 'explain'],
    ['Linked to the argumentation', 'linked'],
    ['Separate process', 'separate'],
    ['Non-specific data', 'nonspecific'],
  ];
  const ORDER = new Map(CATS.map(([label, key], i) => [key, i + 1]));
  const keyOf = label => (CATS.find(([l]) => l === label) || [null, 'other'])[1];
  const { esc, plural } = window.HBUX;

  function enhance(box) {
    const arts = [...box.querySelectorAll(':scope > article')];
    if (!arts.length) return;
    const counts = {};
    let changed = false;
    for (const a of arts) {
      const cat = a.querySelector(':scope > p');
      const k = keyOf((cat?.textContent || '').trim());
      if (a.dataset.cat !== k) { a.dataset.cat = k; changed = true; }
      a.style.order = String(ORDER.get(k) || 9);
      counts[k] = (counts[k] || 0) + 1;
      const link = a.querySelector(':scope > a');
      if (link && !link.classList.contains('hbo-ext')) {
        link.classList.add('hbo-ext'); link.target = '_blank'; link.rel = 'noopener noreferrer';
        link.setAttribute('aria-label', 'Open record in MedLens');
      }
    }
    // first article of each group carries the group heading
    const seen = new Set();
    [...arts].sort((x, y) => (ORDER.get(x.dataset.cat) || 9) - (ORDER.get(y.dataset.cat) || 9)).forEach(a => {
      const first = !seen.has(a.dataset.cat); seen.add(a.dataset.cat);
      if (first) { a.dataset.first = 'true'; a.dataset.count = String(counts[a.dataset.cat]); a.dataset.groupLabel = (CATS.find(([, k]) => k === a.dataset.cat) || ['Other'])[0]; }
      else if (a.dataset.first) { delete a.dataset.first; delete a.dataset.count; delete a.dataset.groupLabel; }
    });
    let bar = box.querySelector(':scope > .hbo-bar');
    if (!bar || changed) {
      if (!box.dataset.filter) box.dataset.filter = 'relevant';
      const relevant = arts.length - (counts.nonspecific || 0);
      const chips = [['relevant', 'Relevant to the reasoning', relevant], ...CATS.filter(([, k]) => counts[k]).map(([l, k]) => [k, l, counts[k]]), ['all', 'All', arts.length]]
        .map(([k, l, n]) => `<button type="button" class="hbj-chip${box.dataset.filter === k ? ' is-on' : ''}" data-ofilter="${k}" aria-pressed="${box.dataset.filter === k}">${esc(l)}<b>${n}</b></button>`).join('');
      if (!bar) {
        bar = document.createElement('div'); bar.className = 'hbo-bar';
        bar.addEventListener('click', ev => {
          const t = ev.target.closest('[data-ofilter]'); if (!t) return;
          box.dataset.filter = t.dataset.ofilter;
          bar.querySelectorAll('[data-ofilter]').forEach(b => { const on = b === t; b.classList.toggle('is-on', on); b.setAttribute('aria-pressed', String(on)); });
          apply(box);
        });
        bar.addEventListener('input', ev => { if (ev.target.matches('.hbo-search')) { box.dataset.q = ev.target.value.trim().toLowerCase(); apply(box); } });
        const intro = box.querySelector(':scope > p');
        (intro || box.querySelector(':scope > summary')).after(bar);
      }
      bar.innerHTML = `<div class="hbj-filters" role="group" aria-label="Record group">${chips}</div>
        <input class="hbo-search" type="search" placeholder="Search records" aria-label="Search records" value="${esc(box.dataset.q || '')}">
        <p class="hbo-hint" aria-live="polite"></p>`;
    }
    apply(box);
  }

  function apply(box) {
    const f = box.dataset.filter || 'relevant', q = box.dataset.q || '';
    let shown = 0;
    box.querySelectorAll(':scope > article').forEach(a => {
      const inGroup = f === 'all' || (f === 'relevant' ? a.dataset.cat !== 'nonspecific' : a.dataset.cat === f);
      const hit = !q || a.textContent.toLowerCase().includes(q);
      const on = inGroup && hit;
      a.hidden = !on; if (on) shown++;
    });
    const hint = box.querySelector('.hbo-hint');
    if (hint) hint.textContent = `Showing ${plural(shown, 'record', 'records', 'records')}` + (f === 'relevant' ? ' · non-specific data collapsed' : '');
  }

  window.HBUX.observe(() => {
    const box = document.getElementById('reasoning-observations');
    if (box) enhance(box);
  });
})();

/* 60-text-tidy.js */
// HB UX FIX: tidy a source artifact ": - " in visible text
(() => {
  const fix = () => {
    const main = document.querySelector('main'); if (!main) return;
    const w = document.createTreeWalker(main, NodeFilter.SHOW_TEXT, { acceptNode: n => /:\s+-\s+/.test(n.nodeValue) ? 1 : 2 });
    const list = []; while (w.nextNode()) list.push(w.currentNode);
    list.forEach(n => { n.nodeValue = n.nodeValue.replace(/:\s+-\s+/g, ': '); });
  };
  let q = false;
  new MutationObserver(() => { if (q) return; q = true; setTimeout(() => { q = false; fix(); }, 16); })
    .observe(document.documentElement, { subtree: true, childList: true, characterData: true });
  fix();
})();

/* timesets_en.js */
/* Interactive TimeSets clinical timeline & slide-over record drawer (EN edition) */
(() => {
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const parseISO = s => {
    if (!s || !/^\d{4}-\d{2}-\d{2}/.test(s)) return null;
    const [y, m, d] = s.slice(0, 10).split('-').map(Number);
    return Date.UTC(y, m - 1, d);
  };
  const fmtFull = d => {
    if (!d || !/^\d{4}-\d{2}-\d{2}/.test(d)) return 'Undated';
    const [y, m, day] = d.slice(0, 10).split('-').map(Number);
    return `${day} ${MON[m - 1]} ${y}`;
  };
  const fmtShort = (d, includeYear) => {
    if (!d || !/^\d{4}-\d{2}-\d{2}/.test(d)) return '';
    const [y, m, day] = d.slice(0, 10).split('-').map(Number);
    return includeYear ? `${day} ${MON[m - 1]} '${String(y).slice(2)}` : `${day} ${MON[m - 1]}`;
  };
  const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

  const SETS = [
    { id: 'laboratory_panel',    label: 'Labs',          sub: 'blood, urine & markers',  color: '#d8efe4', stroke: '#95cab2', tint: '#edf8f2', ink: '#145a40', accent: '#1d7d59' },
    { id: 'imaging_study',       label: 'Imaging',       sub: 'CT, MRI, DXA & NCS/EMG',  color: '#f6dce2', stroke: '#dfa3b2', tint: '#fcf0f3', ink: '#852840', accent: '#b83c5c' },
    { id: 'pathology_procedure', label: 'Morphology',    sub: 'biopsy & flow cytometry', color: '#e5dbf7', stroke: '#b39ad9', tint: '#f3eefb', ink: '#523185', accent: '#754cc0' },
    { id: 'consultation',        label: 'Consultations', sub: 'specialist notes',        color: '#f8e5cc', stroke: '#deb887', tint: '#fdf4e7', ink: '#784b0a', accent: '#a86910' },
    { id: 'other',               label: 'Other',         sub: 'clinical records',        color: '#e8e7ef', stroke: '#c1bfd0', tint: '#f5f4f9', ink: '#464152', accent: '#6d667f' },
  ];
  const SET_MAP = Object.fromEntries(SETS.map(s => [s.id, s]));
  const setOf = k => SET_MAP[k] || SET_MAP.other;

  const state = {
    scaleMode: 'adaptive', // 'adaptive' | 'linear'
    setFilter: null,
    selectedId: null,
    hoveredId: null,
    caseKey: '',
    model: null,
  };

  const params = () => new URLSearchParams(location.search);
  const currentCase = () => (window.HBUX?.caseId ? window.HBUX.caseId() : (params().get('case') || '').toLowerCase());
  const isTimeline = () => params().get('view') === 'timeline';

  function buildCaseModel(pkg) {
    const h = pkg?.clinical_history;
    if (!h || !(h.events || []).length) return null;

    const obsByEv = {};
    for (const o of h.observations || []) (obsByEv[o.event_id] ||= []).push(o);
    const findsByEv = {};
    for (const f of h.findings || []) (findsByEv[f.event_id] ||= []).push(f);

    // Map source_fact_ids & object_ids -> linked hypotheses (from projection.candidate.relations)
    const hypMap = new Map((pkg.projection?.candidate?.hypotheses || []).map(x => [x.id, x]));
    const factToHyps = {};
    const objToHyps = {};
    const normRel = d => d === 'support' || d === 'supports' ? 'supports' : (d === 'refute' || d === 'contradicts' ? 'contradicts' : 'neutral');
    const pushLink = (map, key, hid, rel) => {
      if (!key || !hid) return;
      const list = (map[key] ||= []);
      if (!list.some(x => x.id === hid && x.rel === rel)) list.push({ id: hid, rel });
    };
    for (const rel of pkg.projection?.candidate?.relations || []) {
      const hid = rel.hypothesis_id;
      const dir = normRel(rel.direction);
      const sr = rel.source_ref || {};
      if (sr.object_id) pushLink(objToHyps, sr.object_id, hid, dir);
      for (const fid of sr.source_fact_ids || []) pushLink(factToHyps, fid, hid, dir);
    }

    const events = (h.events || []).map(e => {
      const admDates = (e.administrative_dates || []).map(a => a.date).filter(Boolean).sort();
      const exactDate = e.date && /^\d{4}-\d{2}-\d{2}/.test(e.date) ? e.date.slice(0, 10) : null;
      const docDate = !exactDate && admDates[0] && /^\d{4}-\d{2}-\d{2}/.test(admDates[0]) ? admDates[0].slice(0, 10) : null;
      const effDate = exactDate || docDate;
      const obs = obsByEv[e.id] || [];
      const finds = findsByEv[e.id] || [];
      const outOfRange = obs.filter(o => o.status === 'high' || o.status === 'low' || o.status === 'above' || o.status === 'below').length;
      const pages = [...new Set([...obs.map(o => o.page), ...finds.map(f => f.page), ...(e.pages || [])].filter(Boolean))].sort((a, b) => Number(a) - Number(b));

      const linkedMap = new Map();
      const addHyp = lk => {
        const hy = hypMap.get(lk.id);
        if (hy) linkedMap.set(lk.id + '|' + lk.rel, { id: hy.id, label: hy.short_label || hy.label, rel: lk.rel });
      };
      for (const oid of [e.id, ...obs.map(o => o.id), ...finds.map(f => f.id)]) {
        for (const lk of objToHyps[oid] || []) addHyp(lk);
      }
      for (const fid of [...(e.source_fact_ids || []), ...obs.flatMap(o => o.source_fact_ids || []), ...finds.flatMap(f => f.source_fact_ids || [])]) {
        for (const lk of factToHyps[fid] || []) addHyp(lk);
      }

      return {
        id: e.id,
        title: e.literal || 'Clinical record',
        kind: SET_MAP[e.event_kind] ? e.event_kind : 'other',
        date: exactDate,
        docDate,
        effDate,
        ts: effDate ? parseISO(effDate) : null,
        glyph: exactDate ? 'point' : (docDate ? 'doc' : 'undated'),
        obs,
        finds,
        outOfRange,
        pages,
        hyps: [...linkedMap.values()],
      };
    }).sort((a, b) => {
      if (a.ts && b.ts) return a.ts - b.ts || a.title.localeCompare(b.title, 'en');
      if (a.ts) return -1;
      if (b.ts) return 1;
      return a.title.localeCompare(b.title, 'en');
    });

    const dated = events.filter(e => e.ts !== null);
    const undated = events.filter(e => e.ts === null);
    const byId = Object.fromEntries(events.map(e => [e.id, e]));

    // Detect if there is a large empty gap (>38% of total span) for Adaptive compression
    const uniqueTs = [...new Set(dated.map(e => e.ts))].sort((a, b) => a - b);
    const minTs = uniqueTs[0] ?? 0;
    const maxTs = uniqueTs[uniqueTs.length - 1] ?? 0;
    const span = Math.max(1, maxTs - minTs);
    let gap = null;
    for (let i = 0; i < uniqueTs.length - 1; i++) {
      const d = uniqueTs[i + 1] - uniqueTs[i];
      if (d > span * 0.38 && d > 120 * 86400000) {
        if (!gap || d > gap.dur) gap = { start: uniqueTs[i], end: uniqueTs[i + 1], dur: d };
      }
    }
    const multiYear = minTs && maxTs && new Date(minTs).getUTCFullYear() !== new Date(maxTs).getUTCFullYear();
    return { events, dated, undated, byId, minTs, maxTs, span, gap, multiYear };
  }

  // Smooth closed TimeSets ribbon path (Nguyen et al. 2015 + HematoBoard Premium 12)
  function buildSmoothRibbon(rawRows) {
    if (!rawRows.length) return '';
    const rows = rawRows.map(r => ({ ...r }));
    const n = rows.length;
    const MERGE_DX = 42;
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i < n - 1; i++) {
        if (Math.abs(rows[i].left - rows[i + 1].left) < MERGE_DX) {
          const m = Math.min(rows[i].left, rows[i + 1].left);
          rows[i].left = rows[i + 1].left = m;
        }
        if (Math.abs(rows[i].right - rows[i + 1].right) < MERGE_DX) {
          const m = Math.max(rows[i].right, rows[i + 1].right);
          rows[i].right = rows[i + 1].right = m;
        }
      }
    }
    // Fill internal C-notches
    for (let i = 1; i < n - 1; i++) {
      const bridgeR = Math.min(rows[i - 1].right, rows[i + 1].right);
      if (rows[i].right < bridgeR) rows[i].right = bridgeR;
      const bridgeL = Math.max(rows[i - 1].left, rows[i + 1].left);
      if (rows[i].left > bridgeL) rows[i].left = bridgeL;
    }

    const rTop = Math.min(16, (rows[0].yBot - rows[0].yTop) / 2 - 1);
    const rBot = Math.min(16, (rows[n - 1].yBot - rows[n - 1].yTop) / 2 - 1);
    const p = [];
    p.push(`M ${(rows[0].left + rTop).toFixed(1)} ${rows[0].yTop.toFixed(1)}`);
    p.push(`L ${(rows[0].right - rTop).toFixed(1)} ${rows[0].yTop.toFixed(1)}`);
    p.push(`Q ${rows[0].right.toFixed(1)} ${rows[0].yTop.toFixed(1)} ${rows[0].right.toFixed(1)} ${(rows[0].yTop + rTop).toFixed(1)}`);

    for (let i = 0; i < n - 1; i++) {
      const x1 = rows[i].right, x2 = rows[i + 1].right, yM = rows[i].yBot, dx = x2 - x1;
      if (Math.abs(dx) < 0.5) {
        p.push(`L ${x1.toFixed(1)} ${yM.toFixed(1)}`);
      } else {
        const s = Math.sign(dx);
        const rY = Math.min(15, (rows[i].yBot - rows[i].yTop) / 2 - 1, (rows[i + 1].yBot - rows[i + 1].yTop) / 2 - 1);
        const rX = Math.min(20, Math.abs(dx) / 2);
        p.push(`L ${x1.toFixed(1)} ${(yM - rY).toFixed(1)}`);
        p.push(`Q ${x1.toFixed(1)} ${yM.toFixed(1)} ${(x1 + s * rX).toFixed(1)} ${yM.toFixed(1)}`);
        p.push(`L ${(x2 - s * rX).toFixed(1)} ${yM.toFixed(1)}`);
        p.push(`Q ${x2.toFixed(1)} ${yM.toFixed(1)} ${x2.toFixed(1)} ${(yM + rY).toFixed(1)}`);
      }
    }

    p.push(`L ${rows[n - 1].right.toFixed(1)} ${(rows[n - 1].yBot - rBot).toFixed(1)}`);
    p.push(`Q ${rows[n - 1].right.toFixed(1)} ${rows[n - 1].yBot.toFixed(1)} ${(rows[n - 1].right - rBot).toFixed(1)} ${rows[n - 1].yBot.toFixed(1)}`);
    p.push(`L ${(rows[n - 1].left + rBot).toFixed(1)} ${rows[n - 1].yBot.toFixed(1)}`);
    p.push(`Q ${rows[n - 1].left.toFixed(1)} ${rows[n - 1].yBot.toFixed(1)} ${rows[n - 1].left.toFixed(1)} ${(rows[n - 1].yBot - rBot).toFixed(1)}`);

    for (let i = n - 1; i > 0; i--) {
      const x1 = rows[i].left, x2 = rows[i - 1].left, yM = rows[i].yTop, dx = x2 - x1;
      if (Math.abs(dx) < 0.5) {
        p.push(`L ${x1.toFixed(1)} ${yM.toFixed(1)}`);
      } else {
        const s = Math.sign(dx);
        const rY = Math.min(15, (rows[i].yBot - rows[i].yTop) / 2 - 1, (rows[i - 1].yBot - rows[i - 1].yTop) / 2 - 1);
        const rX = Math.min(20, Math.abs(dx) / 2);
        p.push(`L ${x1.toFixed(1)} ${(yM + rY).toFixed(1)}`);
        p.push(`Q ${x1.toFixed(1)} ${yM.toFixed(1)} ${(x1 + s * rX).toFixed(1)} ${yM.toFixed(1)}`);
        p.push(`L ${(x2 - s * rX).toFixed(1)} ${yM.toFixed(1)}`);
        p.push(`Q ${x2.toFixed(1)} ${yM.toFixed(1)} ${x2.toFixed(1)} ${(yM - rY).toFixed(1)}`);
      }
    }

    p.push(`L ${rows[0].left.toFixed(1)} ${(rows[0].yTop + rTop).toFixed(1)}`);
    p.push(`Q ${rows[0].left.toFixed(1)} ${rows[0].yTop.toFixed(1)} ${(rows[0].left + rTop).toFixed(1)} ${rows[0].yTop.toFixed(1)} Z`);
    return p.join(' ');
  }

  // Approximate text width cleanly via canvas measureText (matches Manrope accurately)
  let _ctx = null;
  function measurePx(txt, weight, size) {
    try {
      if (!_ctx) _ctx = document.createElement('canvas').getContext('2d');
      _ctx.font = `${weight} ${size}px Manrope, -apple-system, BlinkMacSystemFont, sans-serif`;
      return _ctx.measureText(String(txt || '')).width;
    } catch {
      return String(txt || '').length * size * 0.56;
    }
  }

  function truncateLabel(txt, maxPx) {
    if (measurePx(txt, 650, 12.5) <= maxPx) return txt;
    let s = txt;
    while (s.length > 8 && measurePx(s + '…', 650, 12.5) > maxPx) s = s.slice(0, -1);
    return s.replace(/[\s,;:–—-]+$/, '') + '…';
  }

  function buildTimeMapper(m, X0, X1) {
    const W = X1 - X0;
    const pad = Math.max(7 * 86400000, m.span * 0.04);
    const tMin = m.minTs - pad;
    const tMax = m.maxTs + pad;
    const useAdaptive = state.scaleMode === 'adaptive' && m.gap;

    if (!useAdaptive) {
      return {
        toX: ts => X0 + ((ts - tMin) / Math.max(1, tMax - tMin)) * W,
        breakBand: null,
        tMin,
        tMax,
      };
    }

    // Adaptive piecewise linear: pre-gap (20%), compressed break (8%), post-gap (72%)
    const gStart = m.gap.start;
    const gEnd = m.gap.end;
    const preSpan = Math.max(14 * 86400000, gStart - m.minTs);
    const postSpan = Math.max(14 * 86400000, m.maxTs - gEnd);
    const preMin = m.minTs - preSpan * 0.14;
    const preMax = gStart + preSpan * 0.14;
    const postMin = gEnd - postSpan * 0.08;
    const postMax = m.maxTs + postSpan * 0.08;

    const xGapL = X0 + W * 0.21;
    const xGapR = X0 + W * 0.29;
    const toX = ts => {
      if (ts <= gStart) {
        const f = Math.max(0, Math.min(1, (ts - preMin) / Math.max(1, preMax - preMin)));
        return X0 + f * (xGapL - X0 - 8);
      }
      if (ts >= gEnd) {
        const f = Math.max(0, Math.min(1, (ts - postMin) / Math.max(1, postMax - postMin)));
        return xGapR + 8 + f * (X1 - (xGapR + 8));
      }
      const f = (ts - gStart) / Math.max(1, gEnd - gStart);
      return xGapL + f * (xGapR - xGapL);
    };
    const y1 = new Date(gStart).getUTCFullYear();
    const y2 = new Date(gEnd).getUTCFullYear();
    const gapLabel = y2 - y1 >= 2 ? `≈ ${y1 + 1}–${y2 - 1}` : '≈ gap';
    return { toX, breakBand: { xL: xGapL, xR: xGapR, label: gapLabel }, tMin, tMax };
  }

  function buildAxisTicks(m, mapper, X0, X1) {
    const ticks = [];
    const seenX = [];
    const addTick = (ts, label) => {
      const x = mapper.toX(ts);
      if (x < X0 + 10 || x > X1 - 10) return;
      if (mapper.breakBand && x > mapper.breakBand.xL - 18 && x < mapper.breakBand.xR + 18) return;
      if (seenX.some(px => Math.abs(px - x) < 74)) return;
      seenX.push(x);
      ticks.push({ x, ts, label });
    };

    // Place month ticks covering all active periods
    const d0 = new Date(m.minTs);
    const d1 = new Date(m.maxTs);
    let y = d0.getUTCFullYear(), mo = d0.getUTCMonth();
    const endY = d1.getUTCFullYear(), endMo = d1.getUTCMonth();
    let guard = 0;
    while ((y < endY || (y === endY && mo <= endMo + 1)) && guard++ < 180) {
      const ts = Date.UTC(y, mo, 1);
      if (ts >= m.minTs - 35 * 86400000 && ts <= m.maxTs + 35 * 86400000) {
        addTick(ts, `${MON[mo]} ${y}`);
      }
      mo++;
      if (mo > 11) { mo = 0; y++; }
    }
    return ticks;
  }

  // Slide-over detail drawer (<dialog closedby="any">)
  function ensureDrawer() {
    let dlg = document.getElementById('hbts-drawer');
    if (dlg) return dlg;
    dlg = document.createElement('dialog');
    dlg.id = 'hbts-drawer';
    dlg.className = 'hbts-drawer';
    dlg.setAttribute('closedby', 'any');
    dlg.setAttribute('aria-labelledby', 'hbts-drawer-title');
    dlg.addEventListener('click', ev => {
      if (ev.target !== dlg) return;
      const r = dlg.getBoundingClientRect();
      if (ev.clientX < r.left || ev.clientX > r.right || ev.clientY < r.top || ev.clientY > r.bottom) {
        dlg.close();
      }
    });
    dlg.addEventListener('close', () => {
      // Keep selection subtle when drawer closes
    });
    document.body.appendChild(dlg);
    return dlg;
  }

  function openEventDrawer(evId) {
    const m = state.model;
    if (!m) return;
    const ev = m.byId[evId];
    if (!ev) return;
    state.selectedId = ev.id;
    updateMapHighlight();

    const dlg = ensureDrawer();
    const st = setOf(ev.kind);
    const idx = m.events.findIndex(x => x.id === ev.id);
    const prev = idx > 0 ? m.events[idx - 1] : null;
    const next = idx >= 0 && idx < m.events.length - 1 ? m.events[idx + 1] : null;

    const dateLabel = ev.date
      ? `${fmtFull(ev.date)} · Study date`
      : ev.docDate
        ? `${fmtFull(ev.docDate)} · Document date`
        : 'Undated record';
    const pagesLabel = ev.pages.length ? `p. ${ev.pages.join(', ')}` : '';

    const hypsHTML = ev.hyps.length
      ? `<section class="hbts-drawer__section">
          <h3>Linked hypotheses (${ev.hyps.length})</h3>
          <div class="hbts-drawer__hyps">${ev.hyps.map(h =>
            `<button type="button" class="hbts-drawer__hyp" data-jump-hyp="${esc(h.id)}"><span>${esc(h.label)}</span><em data-rel="${esc(h.rel)}">${esc(h.rel)}</em></button>`
          ).join('')}</div>
        </section>`
      : '';

    const obsHTML = ev.obs.length
      ? `<section class="hbts-drawer__section">
          <h3>Measurements (${ev.obs.length}${ev.outOfRange ? ` · ${ev.outOfRange} out of range` : ''})</h3>
          <table class="hbts-drawer__obs-table">
            <thead><tr><th>Measurement</th><th>Value</th><th>Reference</th></tr></thead>
            <tbody>${ev.obs.map(o => {
              const flag = (o.status === 'high' || o.status === 'above') ? 'high' : (o.status === 'low' || o.status === 'below') ? 'low' : '';
              const val = o.value_number != null ? `${o.comparator || ''}${o.value_number}${o.unit ? ' ' + o.unit : ''}` : (o.value_text || '—');
              const ref = o.reference?.text || '—';
              return `<tr>
                <td>${esc(o.analyte || o.label || '—')}</td>
                <td class="hbts-drawer__val" data-flag="${flag}">${esc(val)}${flag ? `<span class="hbts-drawer__flag">${flag}</span>` : ''}</td>
                <td>${esc(ref)}</td>
              </tr>`;
            }).join('')}</tbody>
          </table>
        </section>`
      : '';

    const findsHTML = ev.finds.length
      ? `<section class="hbts-drawer__section">
          <h3>Clinical descriptions (${ev.finds.length})</h3>
          <ul class="hbts-drawer__findings">${ev.finds.map(f => `<li>${esc(f.text)}</li>`).join('')}</ul>
        </section>`
      : '';

    const emptyHTML = !ev.obs.length && !ev.finds.length
      ? `<p style="color:#5f5a66;font-size:.88rem;margin:0">No structured measurements or descriptions recorded for this event.</p>`
      : '';

    dlg.innerHTML = `
      <header class="hbts-drawer__head">
        <div style="min-width:0">
          <div class="hbts-drawer__meta">
            <span class="hbts-drawer__badge" style="--ts-tint:${st.tint};--ts-ink:${st.ink};--ts-stroke:${st.stroke}">${esc(st.label)}</span>
            <span class="hbts-drawer__date">${esc(dateLabel)}</span>
            ${pagesLabel ? `<span class="hbts-drawer__pages">· ${esc(pagesLabel)}</span>` : ''}
          </div>
          <h2 id="hbts-drawer-title" class="hbts-drawer__title">${esc(ev.title)}</h2>
        </div>
        <button type="button" class="hbts-drawer__close" aria-label="Close panel">&times;</button>
      </header>
      <div class="hbts-drawer__body">
        ${hypsHTML}
        ${obsHTML}
        ${findsHTML}
        ${emptyHTML}
      </div>
      <footer class="hbts-drawer__nav">
        <button type="button" data-step="${prev ? esc(prev.id) : ''}" ${prev ? '' : 'disabled'}>← Previous</button>
        <span style="font-size:.78rem;color:#5f5a66;font-variant-numeric:tabular-nums">${idx + 1} / ${m.events.length}</span>
        <button type="button" data-step="${next ? esc(next.id) : ''}" ${next ? '' : 'disabled'}>Next →</button>
      </footer>`;

    dlg.querySelector('.hbts-drawer__close')?.addEventListener('click', () => dlg.close());
    dlg.querySelectorAll('[data-step]').forEach(b => b.addEventListener('click', () => {
      if (b.dataset.step) openEventDrawer(b.dataset.step);
    }));
    dlg.querySelectorAll('[data-jump-hyp]').forEach(b => b.addEventListener('click', () => {
      dlg.close();
      const u = new URL(location.href);
      u.searchParams.set('view', 'overview');
      u.searchParams.set('hypothesis', b.dataset.jumpHyp);
      location.href = u.href;
    }));

    if (!dlg.open) dlg.showModal();
    dlg.scrollTop = 0;
  }

  let layoutCache = null;

  function updateGuide(evId) {
    const g = document.getElementById('hbts-guide');
    if (!g || !layoutCache) return;
    const item = layoutCache.itemsById[evId];
    if (!item) { g.innerHTML = ''; return; }
    const x = item.xMarker;
    const y0 = item.cy + 14;
    const y1 = layoutCache.axisY;
    const label = fmtFull(item.ev.effDate);
    const pw = Math.max(76, measurePx(label, 700, 11) + 18);
    const px = Math.max(layoutCache.X0, Math.min(layoutCache.X1 - pw, x - pw / 2));
    g.innerHTML = `
      <line x1="${x.toFixed(1)}" y1="${y0.toFixed(1)}" x2="${x.toFixed(1)}" y2="${y1.toFixed(1)}" stroke="${item.st.accent}" stroke-width="1.4" stroke-dasharray="3 3" stroke-opacity="0.55"/>
      <rect x="${px.toFixed(1)}" y="${(y1 + 5).toFixed(1)}" width="${pw.toFixed(1)}" height="22" rx="11" fill="${item.st.accent}"/>
      <text x="${(px + pw / 2).toFixed(1)}" y="${(y1 + 19.5).toFixed(1)}" text-anchor="middle" fill="#ffffff" font-size="11" font-weight="700">${esc(label)}</text>`;
  }

  function updateMapHighlight() {
    const root = document.getElementById('hb-timesets');
    if (!root) return;
    root.querySelectorAll('.hbts-ev').forEach(el => {
      const id = el.dataset.evId;
      const kind = el.dataset.kind;
      el.classList.toggle('is-selected', id === state.selectedId);
      el.classList.toggle('is-dim', Boolean(state.setFilter && kind !== state.setFilter));
    });
    root.querySelectorAll('.hbts-ribbon').forEach(el => {
      el.classList.toggle('is-dim', Boolean(state.setFilter && el.dataset.kind !== state.setFilter));
    });
    root.querySelectorAll('.hbts-set-pill').forEach(el => {
      const k = el.dataset.setFilter;
      el.setAttribute('aria-pressed', state.setFilter === k ? 'true' : 'false');
      el.classList.toggle('is-dim', Boolean(state.setFilter && state.setFilter !== k));
    });
    root.querySelectorAll('.hbts-undated-chip').forEach(el => {
      el.classList.toggle('is-selected', el.dataset.evId === state.selectedId);
    });
    updateGuide(state.hoveredId || state.selectedId);
  }

  function renderTimeSets(root, m) {
    const SVG_W = 1220;
    const GUTTER_W = 166;
    const X0 = GUTTER_W + 20;
    const X1 = SVG_W - 24;
    const ROW_H = 44;
    const PILL_H = 34;
    const TOP_PAD = 18;
    const AXIS_H = 40;

    const mapper = buildTimeMapper(m, X0, X1);
    const activeSets = SETS.filter(s => m.dated.some(e => e.kind === s.id));

    let cursorY = TOP_PAD;
    const ribbons = [];
    const items = [];

    for (let sIdx = 0; sIdx < activeSets.length; sIdx++) {
      const st = activeSets[sIdx];
      if (sIdx > 0) cursorY += 12;
      const evs = m.dated.filter(e => e.kind === st.id);
      const packed = [];
      const layerItems = [];

      for (const ev of evs) {
        const xMarker = mapper.toX(ev.ts);
        const dateTxt = fmtShort(ev.effDate, m.multiYear);
        const maxTitlePx = 228;
        const titleTxt = truncateLabel(ev.title, maxTitlePx);
        const dateW = measurePx(dateTxt, 700, 11);
        const titleW = measurePx(titleTxt, 650, 12.5);
        const extraDotW = ev.outOfRange ? 14 : 0;
        const totalTextW = dateW + 8 + titleW + extraDotW;

        let flipped = false;
        let textX, boxL, boxR;
        if (xMarker + 12 + totalTextW + 14 <= X1) {
          textX = xMarker + 12;
          boxL = xMarker - 13;
          boxR = textX + totalTextW + 14;
        } else {
          flipped = true;
          textX = Math.max(X0 + 18, xMarker - 12 - totalTextW);
          boxL = textX - (ev.outOfRange ? 18 : 12);
          boxR = xMarker + 13;
        }
        if (boxL < X0 - 6) {
          const sh = X0 - 6 - boxL;
          boxL += sh; boxR += sh; textX += sh;
        }
        if (boxR > X1 + 6) {
          const sh = boxR - (X1 + 6);
          boxL = Math.max(X0 - 6, boxL - sh);
          boxR -= sh;
          textX = Math.max(boxL + 12, textX - sh);
        }

        let rowIdx = 0;
        while (packed[rowIdx] && packed[rowIdx].some(b => !(boxR + 12 <= b.left || boxL >= b.right + 12))) rowIdx++;
        (packed[rowIdx] ||= []).push({ left: boxL, right: boxR });

        layerItems.push({ ev, st, xMarker, dateTxt, titleTxt, dateW, titleW, flipped, textX, boxL, boxR, rowIdx });
      }

      const rowCount = Math.max(1, packed.length);
      const yTop = cursorY;
      const rowsMeta = [];
      for (let r = 0; r < rowCount; r++) {
        const rTop = cursorY, rBot = cursorY + ROW_H;
        const rowEvs = layerItems.filter(it => it.rowIdx === r);
        const minL = rowEvs.length ? Math.min(...rowEvs.map(it => it.boxL)) - 8 : X0;
        const maxR = rowEvs.length ? Math.max(...rowEvs.map(it => it.boxR)) + 8 : X1;
        rowsMeta.push({ yTop: rTop, yBot: rBot, left: Math.max(X0 - 10, minL), right: Math.min(X1 + 10, maxR) });
        for (const it of rowEvs) {
          it.cy = rTop + ROW_H / 2;
          it.pillY = it.cy - PILL_H / 2;
          it.pillH = PILL_H;
          items.push(it);
        }
        cursorY = rBot;
      }
      ribbons.push({ st, count: evs.length, yTop, yBot: cursorY, path: buildSmoothRibbon(rowsMeta) });
    }

    const axisY = cursorY + 18;
    const svgH = axisY + AXIS_H;
    const ticks = buildAxisTicks(m, mapper, X0, X1);
    const itemsById = Object.fromEntries(items.map(it => [it.ev.id, it]));
    layoutCache = { X0, X1, axisY, itemsById };

    const gridSVG = ticks.map(t => `
      <line x1="${t.x.toFixed(1)}" y1="${TOP_PAD - 6}" x2="${t.x.toFixed(1)}" y2="${axisY}" stroke="#e7e3f0" stroke-width="1"/>
      <text x="${t.x.toFixed(1)}" y="${axisY + 20}" text-anchor="middle" fill="#6b6476" font-size="11.5" font-weight="600">${esc(t.label)}</text>`).join('');

    const breakSVG = mapper.breakBand ? (() => {
      const { xL, xR, label } = mapper.breakBand;
      const xm = (xL + xR) / 2;
      return `<g aria-hidden="true">
        <rect x="${xL.toFixed(1)}" y="${TOP_PAD - 6}" width="${(xR - xL).toFixed(1)}" height="${axisY - TOP_PAD + 6}" fill="#f3eff9" fill-opacity="0.72"/>
        <line x1="${xL.toFixed(1)}" y1="${TOP_PAD - 6}" x2="${xL.toFixed(1)}" y2="${axisY}" stroke="#c9bfd9" stroke-dasharray="4 4"/>
        <line x1="${xR.toFixed(1)}" y1="${TOP_PAD - 6}" x2="${xR.toFixed(1)}" y2="${axisY}" stroke="#c9bfd9" stroke-dasharray="4 4"/>
        <text x="${xm.toFixed(1)}" y="${axisY + 20}" text-anchor="middle" fill="#7c6f93" font-size="11" font-weight="700">${esc(label)}</text>
      </g>`;
    })() : '';

    const ribbonsSVG = ribbons.map(r => {
      const cy = (r.yTop + r.yBot) / 2;
      return `
        <g class="hbts-ribbon" data-kind="${r.st.id}">
          <path d="${r.path}" fill="${r.st.color}" fill-opacity="0.76" stroke="${r.st.stroke}" stroke-width="1.2"/>
          <g class="hbts-gutter-label" data-set-filter="${r.st.id}">
            <circle cx="18" cy="${(cy - 6).toFixed(1)}" r="4.5" fill="${r.st.accent}"/>
            <text x="30" y="${(cy - 2).toFixed(1)}" fill="${r.st.ink}" font-size="12.5" font-weight="750">${esc(r.st.label)} <tspan fill="#6c6578" font-weight="600">${r.count}</tspan></text>
            <text x="30" y="${(cy + 13).toFixed(1)}" fill="#777084" font-size="10.5" font-weight="500">${esc(r.st.sub)}</text>
          </g>
        </g>`;
    }).join('');

    const eventsSVG = items.map(it => {
      const { ev, st, xMarker, cy, pillY, pillH, boxL, boxR, textX, dateTxt, titleTxt, dateW, flipped } = it;
      const pillW = Math.max(40, boxR - boxL);
      const glyphSVG = ev.glyph === 'doc'
        ? `<polygon points="${xMarker.toFixed(1)},${(cy - 5.2).toFixed(1)} ${(xMarker + 5.2).toFixed(1)},${cy.toFixed(1)} ${xMarker.toFixed(1)},${(cy + 5.2).toFixed(1)} ${(xMarker - 5.2).toFixed(1)},${cy.toFixed(1)}" fill="#ffffff" stroke="${st.accent}" stroke-width="2"/>`
        : `<circle cx="${xMarker.toFixed(1)}" cy="${cy.toFixed(1)}" r="5" fill="${st.accent}" stroke="#ffffff" stroke-width="2"/>`;
      const dateX = flipped ? (textX + it.titleW + 8) : textX;
      const titleX = flipped ? textX : (textX + dateW + 8);
      const alertX = flipped ? (textX - 9) : (titleX + it.titleW + 8);
      const alertDot = ev.outOfRange
        ? `<circle cx="${Math.max(boxL + 9, Math.min(boxR - 8, alertX)).toFixed(1)}" cy="${cy.toFixed(1)}" r="3.4" fill="#d93025"><title>${ev.outOfRange} out-of-range measurements</title></circle>`
        : '';

      return `
        <g class="hbts-ev" data-ev-id="${esc(ev.id)}" data-kind="${st.id}" tabindex="0" role="button" aria-label="${esc(ev.title + ' — ' + fmtFull(ev.effDate))}" style="--ts-accent:${st.accent}">
          <rect class="hbts-ev__bg" x="${boxL.toFixed(1)}" y="${pillY.toFixed(1)}" width="${pillW.toFixed(1)}" height="${pillH}" rx="${(pillH / 2).toFixed(1)}" fill="#ffffff" fill-opacity="0.72" stroke="${st.stroke}" stroke-opacity="0.6" stroke-width="1"/>
          ${glyphSVG}
          <text x="${dateX.toFixed(1)}" y="${(cy + 4).toFixed(1)}" fill="${st.ink}" font-size="11" font-weight="700" opacity="0.82">${esc(dateTxt)}</text>
          <text x="${titleX.toFixed(1)}" y="${(cy + 4).toFixed(1)}" fill="#1f1a2b" font-size="12.5" font-weight="650">${esc(titleTxt)}</text>
          ${alertDot}
          <title>${esc(ev.title)} · ${esc(fmtFull(ev.effDate))}${ev.obs.length ? ` (${plural(ev.obs.length, 'value', 'values')})` : ''}</title>
        </g>`;
    }).join('');

    const period = m.dated.length ? `${fmtFull(m.dated[0].effDate)} — ${fmtFull(m.dated[m.dated.length - 1].effDate)}` : '';
    const scaleBtns = m.gap ? `
      <div class="hbts-scale" role="group" aria-label="Time scale">
        <button type="button" data-scale="adaptive" aria-pressed="${state.scaleMode === 'adaptive'}">Adaptive</button>
        <button type="button" data-scale="linear" aria-pressed="${state.scaleMode === 'linear'}">Linear</button>
      </div>` : '';

    const setPills = activeSets.map(s => {
      const cnt = m.dated.filter(e => e.kind === s.id).length;
      return `<button type="button" class="hbts-set-pill" data-set-filter="${s.id}" aria-pressed="${state.setFilter === s.id}" style="--ts-accent:${s.accent};--ts-ink:${s.ink};--ts-tint:${s.tint};--ts-stroke:${s.stroke}"><i></i><span>${esc(s.label)}</span><b>${cnt}</b></button>`;
    }).join('');

    const undatedHTML = m.undated.length ? `
      <div class="hbts-undated">
        <h3 class="hbts-undated__title">Documented records without an exact date · ${m.undated.length}</h3>
        <div class="hbts-undated__list">${m.undated.map(ev => {
          const st = setOf(ev.kind);
          const meta = [ev.obs.length ? plural(ev.obs.length, 'value', 'values') : '', ev.finds.length ? plural(ev.finds.length, 'note', 'notes') : ''].filter(Boolean).join(' · ');
          return `<button type="button" class="hbts-undated-chip" data-ev-id="${esc(ev.id)}" style="--ts-accent:${st.accent}"><i></i><span>${esc(ev.title)}</span>${meta ? `<small>${esc(meta)}</small>` : ''}</button>`;
        }).join('')}</div>
      </div>` : '';

    root.innerHTML = `
      <header class="hbts-head">
        <div>
          <h2>TimeSets</h2>
          <p>${esc(period)}${period ? ' · ' : ''}${plural(m.dated.length, 'dated record', 'dated records')}${m.undated.length ? ` · ${m.undated.length} undated` : ''}</p>
        </div>
        <div class="hbts-controls">
          ${scaleBtns}
          <div class="hbj-switch" role="group" aria-label="History view">
            <button type="button" data-ts-switch="journey" aria-pressed="false">Chronology</button>
            <button type="button" data-ts-switch="calendar" aria-pressed="true">TimeSets</button>
          </div>
        </div>
      </header>
      <div class="hbts-toolbar">
        <div class="hbts-sets" role="group" aria-label="Filter clinical set">${setPills}</div>
        <div class="hbts-glyph-key" aria-hidden="true">
          <span><svg width="12" height="12" viewBox="0 0 12 12"><circle cx="6" cy="6" r="4.5" fill="#523185"/></svg>Study date</span>
          <span><svg width="12" height="12" viewBox="0 0 12 12"><polygon points="6,1 11,6 6,11 1,6" fill="#fff" stroke="#523185" stroke-width="1.8"/></svg>Document date</span>
          <span><svg width="10" height="10" viewBox="0 0 10 10"><circle cx="5" cy="5" r="3.5" fill="#d93025"/></svg>Out-of-range labs</span>
        </div>
      </div>
      <div class="hbts-scroll" tabindex="0" role="region" aria-label="TimeSets clinical timeline">
        <svg class="hbts-svg" viewBox="0 0 ${SVG_W} ${svgH}" role="img" aria-label="TimeSets timeline">
          <defs>
            <linearGradient id="hbts-pill-grad" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="12%" stop-color="#ffffff"/>
              <stop offset="69%" stop-color="#fdfbff"/>
              <stop offset="100%" stop-color="#f2eafa"/>
            </linearGradient>
            <filter id="hbts-pill-shadow" x="-14%" y="-40%" width="128%" height="200%">
              <feDropShadow dx="0" dy="8" stdDeviation="6" flood-color="#5d3e89" flood-opacity="0.26"/>
            </filter>
          </defs>
          <g id="hbts-grid">${gridSVG}${breakSVG}<line x1="${X0}" y1="${axisY}" x2="${X1}" y2="${axisY}" stroke="#d6d0e3" stroke-width="1.2"/></g>
          <g id="hbts-ribbons">${ribbonsSVG}</g>
          <g id="hbts-guide"></g>
          <g id="hbts-events">${eventsSVG}</g>
        </svg>
      </div>
      ${undatedHTML}
      <p class="hbts-foot-hint">Click any event on a ribbon or undated capsule to open measurements, findings, and linked hypotheses in a side panel.</p>`;

    // Bind interactions
    root.querySelectorAll('[data-scale]').forEach(b => b.addEventListener('click', () => {
      state.scaleMode = b.dataset.scale;
      renderTimeSets(root, m);
      updateMapHighlight();
    }));
    root.querySelectorAll('[data-set-filter]').forEach(el => el.addEventListener('click', () => {
      const k = el.dataset.setFilter;
      state.setFilter = state.setFilter === k ? null : k;
      updateMapHighlight();
    }));
    root.querySelectorAll('[data-ts-switch="journey"]').forEach(b => b.addEventListener('click', () => {
      const jBtn = document.querySelector('#hb-journey [data-mode="journey"]');
      if (jBtn) jBtn.click();
    }));
    root.querySelectorAll('.hbts-ev').forEach(el => {
      el.addEventListener('mouseenter', () => { state.hoveredId = el.dataset.evId; updateGuide(state.hoveredId); });
      el.addEventListener('mouseleave', () => { state.hoveredId = null; updateGuide(state.selectedId); });
      el.addEventListener('click', () => openEventDrawer(el.dataset.evId));
      el.addEventListener('keydown', ev => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); openEventDrawer(el.dataset.evId); } });
    });
    root.querySelectorAll('.hbts-undated-chip').forEach(b => b.addEventListener('click', () => openEventDrawer(b.dataset.evId)));
    updateMapHighlight();
  }

  function sync() {
    const ws = document.querySelector('.hb-time-workspace');
    let root = document.getElementById('hb-timesets');
    const on = isTimeline() && ws;
    if (!on) {
      if (root) root.remove();
      document.documentElement.classList.remove('hbts-on');
      return;
    }
    const cid = currentCase();
    const pkg = window.HBUX?.loadCase(cid);
    if (!pkg) return;

    if (state.caseKey !== cid) {
      state.caseKey = cid;
      state.setFilter = null;
      state.selectedId = null;
      state.hoveredId = null;
      state.scaleMode = 'adaptive';
      state.model = buildCaseModel(pkg);
      if (root) root.dataset.rendered = '';
    }
    if (!state.model) return;

    const journeyActive = document.documentElement.classList.contains('hbj-on');
    document.documentElement.classList.toggle('hbts-on', !journeyActive);

    if (!root) {
      root = document.createElement('section');
      root.id = 'hb-timesets';
      root.className = 'hbts-root';
    }
    if (root.parentNode !== ws.parentNode) {
      ws.parentNode.insertBefore(root, ws.nextSibling);
    }
    if (!journeyActive && root.dataset.rendered !== cid) {
      renderTimeSets(root, state.model);
      root.dataset.rendered = cid;
    }
  }

  // Expose drawer opener for Chronology "Record and source" button too!
  window.HBTimeSets = {
    openRecord: (eventId) => {
      const cid = currentCase();
      if (state.caseKey !== cid || !state.model) {
        const pkg = window.HBUX?.loadCase(cid);
        if (pkg) { state.caseKey = cid; state.model = buildCaseModel(pkg); }
      }
      openEventDrawer(eventId);
    },
  };

  let q = false;
  const schedule = () => { if (q) return; q = true; setTimeout(() => { q = false; sync(); }, 20); };
  new MutationObserver(schedule).observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
  new MutationObserver(schedule).observe(document.documentElement, { subtree: true, childList: true });
  for (const fn of ['pushState', 'replaceState']) {
    const o = history[fn];
    history[fn] = function () { const r = o.apply(this, arguments); schedule(); return r; };
  }
  addEventListener('popstate', schedule);
  schedule();
})();
