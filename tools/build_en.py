#!/usr/bin/env python3
"""Build the English HematoBoard projection (CASE029, CASE027, CASE001) from the Ukrainian dist-public."""
import base64, glob, hashlib, json, re, shutil, subprocess, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
HB_V2 = ROOT.parent / 'hematoboard-v2'
SRC = Path(sys.argv[2]) if len(sys.argv) > 2 else (HB_V2 / 'ui' / 'dist-public')
UX = Path(sys.argv[3]) if len(sys.argv) > 3 else (HB_V2 / 'scripts' / 'premium-ux')
TR = ROOT / 'tools'
OUT = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT
CASES = ['case029', 'case027', 'case001']
CYR = re.compile('[А-Яа-яІіЇїЄєҐґ]')
KEEP_IN_OUT = {'.git', 'tools', 'README.md', '.gitignore'}

sys.path.insert(0, str(TR))
from overlay_en import SUBS, EN_PLURAL

# ---------- dictionary ----------
def load_dict():
    reg = json.load(open(TR / 'registry.json', encoding='utf-8'))
    out = {}
    sources = []
    merged = TR / 'translations.txt'
    if merged.exists():
        sources.append(str(merged))
    sources += sorted(glob.glob(str(TR / 'out/b*.txt'))) + sorted(glob.glob(str(TR / 'out/x*.txt')))
    for f in sources:
        for line in open(f, encoding='utf-8'):
            line = line.rstrip('\n')
            if line:
                i, _, t = line.partition('|')
                out[i] = t
    d = {}
    for k, uk in reg.items():
        en = out.get(k)
        if en is None:
            continue
        uk_r = uk.replace('\\n', '\n')
        en_r = en.replace('\\n', '\n')
        lead = uk_r[:len(uk_r) - len(uk_r.lstrip())]
        trail = uk_r[len(uk_r.rstrip()):]
        d[uk_r] = lead + en_r.strip() + trail
    for k, v in json.load(open(TR / 'extra.json', encoding='utf-8')).items():
        d[k] = v
    return d

D = load_dict()
D_STRIP = {k.strip(): v.strip() for k, v in D.items()}
D_LOWER = {}
for k, v in D.items():
    D_LOWER.setdefault(k.strip().lower(), v.strip().lower())
DATE_PFX = re.compile(r'^(\d{2}\.\d{2}\.\d{4}\.? ?)(.+)$', re.S)
SEPS = [' · ', '; ', ': ', '. ', ', ', ' — ', ' – ']

# Clinical English terminology & idiom polish applied deterministically after translation
EN_POLISH_SUBS = [
    # Hematology / bone marrow false friends & calques
    ('Myelogram · Myelogram', 'Bone marrow aspirate · Summary'),
    ('Myelogram and bone marrow immunocytology', 'Bone marrow aspirate smear and flow cytometry'),
    ('myelogram and bone marrow immunocytology', 'bone marrow aspirate smear and flow cytometry'),
    ('Myelogram · Neutrophilic granulocytes — segmented', 'Bone marrow aspirate · Segmented neutrophils'),
    ('Myelogram · Neutrophilic granulocytes — band', 'Bone marrow aspirate · Band neutrophils'),
    ('Myelogram · Neutrophilic granulocytes — myelocytes', 'Bone marrow aspirate · Myelocytes (neutrophilic)'),
    ('Myelogram · Neutrophilic granulocytes — metamyelocytes', 'Bone marrow aspirate · Metamyelocytes (neutrophilic)'),
    ('Myelogram · Normoblasts — oxyphilic', 'Bone marrow aspirate · Orthochromatic erythroblasts (normoblasts)'),
    ('Myelogram · Normoblasts — polychromatophilic', 'Bone marrow aspirate · Polychromatic erythroblasts (normoblasts)'),
    ('Myelogram · Normoblasts — basophilic', 'Bone marrow aspirate · Basophilic erythroblasts (normoblasts)'),
    ('Myelogram · Leuko-erythroid ratio', 'Bone marrow aspirate · Myeloid-to-erythroid (M:E) ratio'),
    ('Myelogram · Erythrokaryocyte maturation index', 'Bone marrow aspirate · Erythroid maturation index'),
    ('Myelogram · ', 'Bone marrow aspirate · '),
    ('Immunocytology · Erythrokaryocytes', 'Flow cytometry · Nucleated erythroid cells'),
    ('Immunocytology · ', 'Flow cytometry · '),
    ('bone marrow immunocytology', 'bone marrow flow cytometry'),
    ('Bone marrow trephine biopsy', 'Bone marrow core (trephine) biopsy'),
    ('bone marrow trephine biopsy', 'bone marrow core (trephine) biopsy'),
    ('Normoblasts — oxyphilic', 'Orthochromatic erythroblasts (normoblasts)'),
    ('Normoblasts — polychromatophilic', 'Polychromatic erythroblasts (normoblasts)'),
    ('Normoblasts — basophilic', 'Basophilic erythroblasts (normoblasts)'),
    ('Erythrokaryocytes', 'Nucleated erythroid cells'),
    ('erythrokaryocytes', 'nucleated erythroid cells'),
    ('Leuko-erythroid ratio', 'Myeloid-to-erythroid (M:E) ratio'),
    ('leuko-erythroid ratio', 'myeloid-to-erythroid (M:E) ratio'),
    ('Neutrophilic granulocytes — segmented', 'Segmented neutrophils'),
    ('Neutrophilic granulocytes — band', 'Band neutrophils'),
    ('Neutrophilic granulocytes — myelocytes', 'Myelocytes (neutrophilic)'),
    ('Neutrophilic granulocytes — metamyelocytes', 'Metamyelocytes (neutrophilic)'),
    # Neurology & lab calques
    ('Stimulation electroneuromyography', 'Nerve conduction studies (NCS)'),
    ('stimulation electroneuromyography', 'nerve conduction studies (NCS)'),
    ('Electroneuromyography', 'Nerve conduction studies / EMG'),
    ('electroneuromyography', 'nerve conduction studies / EMG'),
    ('Coagulogram', 'Coagulation panel'),
    ('coagulogram', 'coagulation panel'),
    # Case-specific prose calques
    ('allow a non-amyloid deposition disease', 'do not exclude a non-amyloid deposition disease'),
    ('The later description gives three segmental lesions', 'The later description reports three segmental lesions'),
    ('Review materials A and B together with experts', 'Joint pathology review of specimens A and B'),
    ('Notable is the involvement of all four limbs', 'Notably, all four limbs are involved'),
    ('restore the time sequence', 'reconstruct the clinical timeline'),
    ('Patient, 34 years: after a sore throat', 'A 34-year-old woman: after a sore throat'),
    ('Male, 55 years. Since April 2026, fever of unknown origin with temperature up to 38°C', 'A 55-year-old man. Since April 2026, fever of unknown origin up to 38°C'),
    # UI & section heading idioms
    ('Clinical history of the reasoning', 'Clinical reasoning record'),
    ('Source supports', 'Supporting literature'),
    ('Observation accounting', 'Observation audit'),
    ('Conclusion is preliminary', 'Preliminary assessment'),
    ('Working hypothesis available', 'Working hypothesis identified'),
    ('The full registry is available in History.', 'The full registry is available in Data.'),
]

EN_POLISH_REGEX = [
    (re.compile(r'\bMyelogram\b'), 'Bone marrow aspirate'),
    (re.compile(r'\bmyelogram\b'), 'bone marrow aspirate'),
    (re.compile(r'\bENMG\b'), 'NCS/EMG'),
]

def polish_en(s):
    for a, b in EN_POLISH_SUBS:
        if a in s:
            s = s.replace(a, b)
    for rx, rep in EN_POLISH_REGEX:
        if rx.search(s):
            s = rx.sub(rep, s)
    return s

def tr_text(s, miss):
    if not CYR.search(s):
        return polish_en(s)
    if s in D:
        return polish_en(D[s])
    st = s.strip()
    if st in D_STRIP:
        return polish_en(s[:len(s) - len(s.lstrip())] + D_STRIP[st] + s[len(s.rstrip()):])
    if st.lower() == st and st in D_LOWER:
        return polish_en(s[:len(s) - len(s.lstrip())] + D_LOWER[st] + s[len(s.rstrip()):])
    m = DATE_PFX.match(s)
    if m:
        r = tr_text(m.group(2), None)
        if not CYR.search(r):
            return polish_en(m.group(1) + r)
    for sep in SEPS:
        if sep in s:
            parts = s.split(sep)
            res = [tr_text(p, None) if p else p for p in parts]
            if not any(CYR.search(r) for r in res):
                return polish_en(sep.join(res))
    if miss is not None:
        miss[s] = miss.get(s, 0) + 1
    return polish_en(s)

# ---------- renderer literals ----------
REGEX_PREV = set('(,=:[!&|?{};+-*%<>~^')

def make_tr_renderer():
    def run(code, miss):
        out = []
        n = len(code)
        def template(i):
            seg_start = i
            while i < n:
                ch = code[i]
                if ch == '\\':
                    i += 2; continue
                if ch == '`':
                    raw = code[seg_start:i]
                    out.append(tr_text(raw, miss) if CYR.search(raw) else raw); out.append('`')
                    return i + 1, False
                if ch == '$' and i + 1 < n and code[i+1] == '{':
                    raw = code[seg_start:i]
                    out.append(tr_text(raw, miss) if CYR.search(raw) else raw); out.append('${')
                    return i + 2, True
                i += 1
            raise ValueError('unterminated template')
        i = 0; stack = []; last_sig = ''
        while i < n:
            c = code[i]
            if stack and c == '}' and stack[-1] == 0:
                stack.pop(); out.append('}')
                i, opened = template(i + 1)
                if opened: stack.append(0)
                last_sig = '`'
                continue
            if stack:
                if c == '{': stack[-1] += 1
                elif c == '}': stack[-1] -= 1
            if c in '"\'':
                j = i + 1
                while j < n and code[j] != c:
                    j += 2 if code[j] == '\\' else 1
                raw = code[i+1:j]
                out.append(c + (tr_text(raw, miss) if CYR.search(raw) else raw) + c)
                i = j + 1; last_sig = c; continue
            if c == '`':
                out.append('`')
                i, opened = template(i + 1)
                if opened: stack.append(0)
                last_sig = '`'; continue
            if c == '/' and (last_sig in REGEX_PREV or last_sig in ('', 'return')) and i + 1 < n and code[i+1] not in '/*':
                j = i + 1; cls = False
                while j < n:
                    ch = code[j]
                    if ch == '\\': j += 2; continue
                    if ch == '[': cls = True
                    elif ch == ']': cls = False
                    elif ch == '/' and not cls: break
                    elif ch == '\n': break
                    j += 1
                out.append(code[i:j+1]); i = j + 1; last_sig = 'r'; continue
            out.append(c)
            if not c.isspace():
                last_sig = c
            i += 1
        return ''.join(out)
    return run

TR_RENDERER = make_tr_renderer()

# ---------- data ----------
def apply_language_edition(pkg):
    lang = pkg.get('publication', {}).get('clinician_language_uk')
    if not lang:
        return None
    ed = lang['edition']
    for e in ed.get('edits', []):
        for path in e['paths']:
            cur = pkg
            for k in path[:-1]:
                cur = cur[k]
            last = path[-1]
            assert cur[last] == e['before'], ('edit mismatch', path)
            if path[0] == 'patient_projection':
                cur['display_label_uk'] = e['after']
            else:
                cur[last] = e['after']
    cards = ed.get('card_explanations')
    del pkg['publication']['clinician_language_uk']
    return cards

def walk(x, miss, key=None):
    if isinstance(x, dict):
        return {k: walk(v, miss, k) for k, v in x.items()}
    if isinstance(x, list):
        return [walk(v, miss, key) for v in x]
    if isinstance(x, str):
        return tr_text(x, miss)
    return x

def normalize_analyte_keys(pkg):
    """Replace Cyrillic/mixed-script analyte_key values consistently with English lowercase analyte labels."""
    ch = pkg.get('clinical_history')
    if not isinstance(ch, dict):
        return
    mapping = {}
    for obs in ch.get('observations') or []:
        ak = obs.get('analyte_key')
        label = obs.get('analyte')
        if isinstance(ak, str) and CYR.search(ak) and isinstance(label, str) and label.strip():
            new_key = re.sub(r'\s+', ' ', label.strip().lower())
            mapping.setdefault(ak, new_key)
    if not mapping:
        return
    def replace_keys(obj):
        if isinstance(obj, dict):
            if isinstance(obj.get('analyte_key'), str) and obj['analyte_key'] in mapping:
                obj['analyte_key'] = mapping[obj['analyte_key']]
            for v in obj.values():
                replace_keys(v)
        elif isinstance(obj, list):
            for item in obj:
                replace_keys(item)
    replace_keys(pkg)

def main():
    miss_r, miss_d, miss_ux = {}, {}, {}
    if OUT.exists():
        for p in OUT.iterdir():
            if p.name in KEEP_IN_OUT:
                continue
            shutil.rmtree(p) if p.is_dir() else p.unlink()
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / 'assets').mkdir(exist_ok=True)

    # data
    idx = json.load(open(SRC / 'case-index.json', encoding='utf-8'))
    idx['cases'] = [c for c in idx['cases'] if c['key'] in CASES]
    idx['cases'].sort(key=lambda c: CASES.index(c['key']))
    for c in CASES:
        pkg = json.load(open(SRC / c / 'public-dashboard.v1.json', encoding='utf-8'))
        cards = apply_language_edition(pkg)
        pkg = walk(pkg, miss_d)
        normalize_analyte_keys(pkg)
        if cards:
            pkg['publication']['english_translation'] = {
                'notice': 'Unofficial English translation of the Ukrainian clinician projection. Not reviewed by a clinician.',
                'card_explanations': {k: tr_text(v, miss_d) for k, v in cards.items()}}
        (OUT / c).mkdir(exist_ok=True)
        (OUT / c / 'public-dashboard.v1.json').write_text(json.dumps(pkg, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
    (OUT / 'case-index.json').write_text(json.dumps(walk(idx, miss_d), ensure_ascii=False, indent=1), encoding='utf-8')

    # Empty valid audio-briefings manifest to eliminate HTTP 404 on page load (audio omitted in EN build)
    empty_audio = {'schema_version': 'hematoboard.audio-briefings/2.0', 'briefings': []}
    (OUT / 'audio-briefings.v2.json').write_text(json.dumps(empty_audio, indent=2) + '\n', encoding='utf-8')

    # overlay
    js_parts, css_parts = [], []
    for f in sorted(UX.iterdir()):
        t = f.read_text(encoding='utf-8')
        for a, b in SUBS.get(f.name, []):
            assert a in t, (f.name, a)
            t = t.replace(a, b)
        # Replace BOTH Slavic pluralizer signatures (one/few/many AND a/b/c)
        t = re.sub(r"\(n, one, few, many\) => \{[^\n]*?\};", EN_PLURAL + ";", t)
        t = re.sub(r"\(n, one, few, many\) => \{[^\n]*?\}(,)", EN_PLURAL + r"\1", t)
        t = re.sub(r"\(n, a, b, c\) => \{[^\n]*?\};", EN_PLURAL + ";", t)
        (js_parts if f.suffix == '.js' else css_parts).append(f'/* {f.name} */\n' + t)

    js_parts.append('''/* en notice & case selector polish */
(() => {
  const put = () => {
    const strip = document.querySelector('.hb-case-strip');
    if (strip && !strip.parentElement.querySelector('.hb-en-notice')) {
      const p = document.createElement('p');
      p.className = 'hb-en-notice';
      p.textContent = 'Unofficial English translation of the Ukrainian HematoBoard projection. Not reviewed by a clinician; candidate reasoning for review, not a diagnosis.';
      strip.insertAdjacentElement('afterend', p);
    }
  };
  new MutationObserver(() => setTimeout(put, 16)).observe(document.documentElement, { childList: true, subtree: true });
  setTimeout(put, 200);
})();''')

    css_parts.append('''/* en layout & typography polish */
.hb-en-notice {
  margin: 4px 0 12px;
  font-size: .78rem;
  line-height: 1.4;
  color: var(--hb-on-surface-variant, #5f5a66);
}
html body .hb-app .hb-case-strip .hb-case-source-mode {
  font-size: .78rem;
  line-height: 1.35;
  padding: 2px 0 0 !important;
  opacity: .9;
}
@media (min-width: 761px) {
  html body .hb-app .hb-graph-scope {
    flex-wrap: nowrap !important;
    width: auto !important;
    flex-shrink: 0 !important;
  }
  html body .hb-app .hb-graph-scope > .MuiButton-root {
    flex: 0 0 auto !important;
    white-space: nowrap !important;
  }
}
html body .hb-app .hbs-cite .hbs-short {
  line-height: 1.35;
  font-weight: 600;
}
.hb-case-opt-sub {
  margin-left: 8px;
  font-size: .75rem;
  color: var(--hb-on-surface-variant, #5f5a66);
  font-weight: 400;
}''')

    ux_js = '\n'.join(js_parts); ux_css = '\n'.join(css_parts)
    for m in re.finditer(r"[^\n]*[А-Яа-яІіЇїЄєҐґ][^\n]*", ux_js + ux_css):
        line = m.group(0).strip()
        if not (line.startswith('//') or line.startswith('/*')):
            miss_ux[line[:160]] = 1
    hjs = hashlib.sha256(ux_js.encode()).hexdigest()[:16]
    hcss = hashlib.sha256(ux_css.encode()).hexdigest()[:16]
    (OUT / f'assets/ux-en-{hjs}.js').write_text(ux_js, encoding='utf-8')
    (OUT / f'assets/ux-en-{hcss}.css').write_text(ux_css, encoding='utf-8')
    subprocess.run(['node', '--check', str(OUT / f'assets/ux-en-{hjs}.js')], check=True)
    for a in (SRC / 'assets').glob('case-selector-*.css'):
        t = a.read_text(encoding='utf-8')
        (OUT / 'assets' / a.name).write_text(t, encoding='utf-8')

    # index / renderer
    h = (SRC / 'index.html').read_text(encoding='utf-8')
    m = re.search(r'(<script type="text/plain" id="premium-renderer">)(.*?)(</script>)', h, re.S)
    code = m.group(2)
    code = code.replace('Intl.DateTimeFormat(`uk-UA`', 'Intl.DateTimeFormat(`en-GB`')
    code = code.replace(',`uk`)', ',`en`)')
    code = code.replace('clinician_language_uk?.edition.card_explanations', 'english_translation?.card_explanations')
    code = TR_RENDERER(code, miss_r)

    PL = [
     ('n!==1&&r>1&&r<5?i=t.few:n!==1&&r===1&&(i=t.one)', 'e===1&&(i=t.one)'),
     ('return!n&&t===1?`year`:!n&&t>=2&&t<=4?`years`:`years`', 'return e===1?`year`:`years`'),
     ('i>=11&&i<=14?r:a===1?t:a>=2&&a<=4?n:r', 'e===1?t:r'),
    ]
    for a, b in PL:
        assert a in code, a
        code = code.replace(a, b)
    code = code.replace('`uk-UA`', '`en-GB`')

    # Targeted EN renderer translation, date-format & UI fixes
    RENDERER_SUBS = [
        # Fix "Expanded 8 with 14 records..." ("з" -> "of")
        ('`Expanded ${b.visible.length} with ${b.dated.length} records with an exact date · daily scale`',
         '`Showing ${b.visible.length} of ${b.dated.length} dated records · daily scale`'),
        # Calendar navigation & guidance wording
        ('"aria-label":`Previous event`,onClick:()=>E(b.ordered[S-1]),children:`Back`',
         '"aria-label":`Previous event`,onClick:()=>E(b.ordered[S-1]),children:`Previous`'),
        ('`Move the map horizontally between data and hypotheses.`',
         '`Scroll horizontally between data and hypotheses.`'),
        ('`Select a record on the track. “Record and source” opens the full text. The calendar can be scrolled sideways.`',
         '`Select a record on the track. “Record and source” opens the full text. Scroll horizontally to browse the calendar.`'),
        # Unify Calendar track labels with Chronology
        ('{id:`laboratory`,label:`Labs & markers`}', '{id:`laboratory`,label:`Labs`}'),
        ('{id:`pathology`,label:`Tissue & IHC`}', '{id:`pathology`,label:`Morphology`}'),
        # Unify top-bar questions pill across all 6 tabs
        ('m===`graph`||m===`timeline`?J9(le,`questions`,`questions`,`questions`):J9(le,`open question`,`open questions`,`open questions`)',
         'J9(le,`open question`,`open questions`,`open questions`)'),
        # Clearer undated trend values label
        ('[`Undated · `,e.undated.length,`: `', '[`Date unknown (`,e.undated.length,`): `'),
        # Unify ALL dates to unambiguous "24 Nov 2023" / "Nov 2023"
        ('new Intl.DateTimeFormat(`en-GB`,{day:`2-digit`,month:`2-digit`,year:`numeric`,timeZone:`UTC`})',
         'new Intl.DateTimeFormat(`en-GB`,{day:`numeric`,month:`short`,year:`numeric`,timeZone:`UTC`})'),
        ('`${e.slice(5)}.${e.slice(0,4)} · to the month`',
         '`${new Intl.DateTimeFormat(`en-GB`,{month:`short`,year:`numeric`,timeZone:`UTC`}).format(new Date(`${e}-01T00:00:00Z`))} · month only`'),
        ('`${e.slice(5)}.${e.slice(0,4)}`',
         'new Intl.DateTimeFormat(`en-GB`,{month:`short`,year:`numeric`,timeZone:`UTC`}).format(new Date(`${e}-01T00:00:00Z`))'),
        ('let[t,n,r]=e.slice(0,10).split(`-`);return r&&n&&t?`${r}.${n}.${t}`:n&&t?`${n}.${t}`:e',
         'const _m=[`Jan`,`Feb`,`Mar`,`Apr`,`May`,`Jun`,`Jul`,`Aug`,`Sep`,`Oct`,`Nov`,`Dec`];let[t,n,r]=e.slice(0,10).split(`-`);return r&&n&&t?`${Number(r)} ${_m[Number(n)-1]} ${t}`:n&&t?`${_m[Number(n)-1]} ${t}`:e'),
        ('let[t,n,r]=e.split(`-`);return r&&n&&t?`${r}.${n}.${t}`:n&&t?`${n}.${t}`:e',
         'const _m=[`Jan`,`Feb`,`Mar`,`Apr`,`May`,`Jun`,`Jul`,`Aug`,`Sep`,`Oct`,`Nov`,`Dec`];let[t,n,r]=e.split(`-`);return r&&n&&t?`${Number(r)} ${_m[Number(n)-1]} ${t}`:n&&t?`${_m[Number(n)-1]} ${t}`:e'),
        # Widen Measurement column in All measurements DataGrid and add hover title
        ('{field:`analyte`,headerName:`Measurement`,flex:1.6,minWidth:190,renderCell:e=>(0,q.jsxs)(vk,{direction:`row`,spacing:.75,sx:{alignItems:`center`,minWidth:0},children:[(0,q.jsx)(`span`,{style:{fontWeight:600,overflow:`hidden`,textOverflow:`ellipsis`},children:e.row.analyte})',
         '{field:`analyte`,headerName:`Measurement`,flex:2.6,minWidth:320,renderCell:e=>(0,q.jsxs)(vk,{direction:`row`,spacing:.75,sx:{alignItems:`center`,minWidth:0},children:[(0,q.jsx)(`span`,{title:e.row.analyte,style:{fontWeight:600,overflow:`hidden`,textOverflow:`ellipsis`},children:e.row.analyte})'),
        ('{field:`value_number`,headerName:`Value`,width:210,',
         '{field:`value_number`,headerName:`Value`,width:130,'),
        ('{field:`unit`,headerName:`Unit`,width:88,',
         '{field:`unit`,headerName:`Unit`,width:78,'),
        ('{field:`reference`,headerName:`Reference`,width:168,',
         '{field:`reference`,headerName:`Reference`,width:140,'),
        # Case selector: show concise clinical subtitle in dropdown menu while keeping closed trigger compact
        ('slotProps:{select:{inputProps:{"aria-label":`Select case`}}},children:i.cases.map(e=>(0,q.jsxs)(qD,{value:e.key,children:[e.case_id,e.review_hold?` · paused`:``]},e.key))',
         'slotProps:{select:{inputProps:{"aria-label":`Select case`},renderValue:v=>{let c=i.cases.find(x=>x.key===v);return c?c.case_id:v}}},children:i.cases.map(e=>{const sub={case029:`66F · Neuropathy / amyloidosis`,case027:`34F · Nephrotic syndrome / FSGS`,case001:`55M · Fever of unknown origin`}[e.key];return(0,q.jsxs)(qD,{value:e.key,children:[e.case_id,e.review_hold?` · paused`:``,sub&&(0,q.jsx)(`span`,{className:`hb-case-opt-sub`,children:sub})]},e.key)})'),
    ]
    for a, b in RENDERER_SUBS:
        assert a in code, ('RENDERER_SUBS miss:', a[:100])
        code = code.replace(a, b)

    (OUT / 'renderer.js.check').write_text(code, encoding='utf-8')
    subprocess.run(['node', '--check', '--input-type=module'], input=code.encode(), check=True)
    (OUT / 'renderer.js.check').unlink()
    h = h[:m.start(2)] + code + h[m.end(2):]
    h = re.sub(r'<html lang="uk"', '<html lang="en"', h)
    h = re.sub(r'assets/ux-[0-9a-f]{16}\.css', f'assets/ux-en-{hcss}.css', h)
    h = re.sub(r'assets/ux-[0-9a-f]{16}\.js', f'assets/ux-en-{hjs}.js', h)
    h = h.replace('Не вдалося відкрити каталог кейсів.', 'Could not open the case catalog.')
    h = h.replace('read-only клінічна проєкція з джерельними опорами та протоколом міркувань.',
                  'read-only clinical projection with supporting literature and a reasoning protocol (unofficial English translation).')

    # remaining Cyrillic in the html shell outside the renderer
    shell = h[:m.start(1)] + h[m.start(1) + len(m.group(1)) + len(code):]
    for mm in re.finditer(r"[^\n<>]*[А-Яа-яІіЇїЄєҐґ][^\n<>]*", shell):
        miss_ux['HTML: ' + mm.group(0).strip()[:160]] = 1
    (OUT / 'index.html').write_text(h, encoding='utf-8')

    # offline catalog
    cat = {
        'case-index.json': base64.b64encode((OUT / 'case-index.json').read_bytes()).decode(),
        'audio-briefings.v2.json': base64.b64encode((OUT / 'audio-briefings.v2.json').read_bytes()).decode(),
    }
    for c in CASES:
        cat[f'{c}/public-dashboard.v1.json'] = base64.b64encode((OUT / c / 'public-dashboard.v1.json').read_bytes()).decode()
    (OUT / 'file-catalog.js').write_text('window.hbFileCatalog=' + json.dumps(cat) + ';\n', encoding='utf-8')
    (OUT / '.nojekyll').write_text('')

    print('Build OK | renderer untranslated:', len(miss_r), '| data untranslated:', len(miss_d), '| ux untranslated:', len(miss_ux))
    if miss_r or miss_d or miss_ux:
        print('Sample missing:', list(miss_r)[:5], list(miss_d)[:5], list(miss_ux)[:5])

if __name__ == '__main__':
    main()
