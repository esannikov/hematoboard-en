# HematoBoard — English edition (unofficial)

Live: https://esannikov.github.io/hematoboard-en/

English translation of the public HematoBoard v2 clinician dashboard (v0.2.9.50) for three cases: **CASE029, CASE027, CASE001**.

- Everything visible in the interface and in the case data (including expanded details, tooltips and labels) was translated from Ukrainian.
- **This is not a clinician-reviewed translation.** The content is candidate reasoning for review, not a diagnosis.
- The Ukrainian originals and the Ukrainian publication are unchanged; this repository is a separate build.
- Audio narration is omitted (it is bound to the Ukrainian package).
- A few quoted source tokens (e.g. «МОС», «в/х») are kept as written in the source documents.

## Rebuild

`tools/build_en.py` reads the sibling `../hematoboard-v2/ui/dist-public` and `../hematoboard-v2/scripts/premium-ux` overlay, applies the dictionary (`tools/registry.json` + `tools/translations.txt` + `tools/extra.json`) and clinical English polish rules to case packages, the renderer, and the overlay, and writes the static site directly to the repository root (preserving `.git`, `tools/`, and `README.md`):

```sh
python3 tools/build_en.py
```

`tools/crawl_en.py` opens every view with details expanded and reports any remaining Cyrillic text or console errors.
