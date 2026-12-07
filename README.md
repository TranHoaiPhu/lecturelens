# LectureLens

**Study from your own lecture PDFs, in any language.** A grounded study agent: students load their own lecture PDFs, slides and past exams. LectureLens answers questions **only from those files**, and every answer cites the exact page. It also writes practice exams in the style of the course's past exams, grades them, maps weak topics, and schedules spaced-repetition review.

**Live demo:** https://tranhoaiphu.github.io/lecturelens/?sample=1. This link opens the bundled English sample course (Data Structures and Algorithms). Use the language picker to switch the interface language (9 languages).

![Home dashboard](docs/home.png)

![Cited answer](docs/ask.png)

## Why

Students study from their lecturer's slides and the department's past exams, not from the open internet. General chatbots answer from the open web, in English-first phrasing, and without pointing back to the course material. That is a problem at exam time: if an answer doesn't match *your* lecturer's slides, it is the wrong answer. LectureLens takes the opposite approach. It retrieves from your files, quotes them word for word, and says "not in your materials" instead of guessing.

## Features

| | |
|---|---|
| **Cited Q&A** | BM25 retrieval over your documents (Vietnamese-aware: matches with or without diacritics, and handles two-syllable compounds). Offline answers are *extractive*: each sentence is quoted verbatim with document, page and section. Click a citation to see the rendered PDF page with the sentence highlighted. Off-topic questions are refused. |
| **Style-matched practice exams** | Learns the course's exam format from an uploaded past exam: question mix, points per question, duration, section names and essay verbs. It then generates a new exam in the same format. Multiple-choice options and true/false statements come from your own sentences. Every question links to its source. |
| **Grading** | Multiple-choice and true/false answers are graded exactly. Essays are graded by coverage of key ideas (complexity expressions, acronyms, high-IDF compounds), with the ideas you missed highlighted and a model answer quoted from the materials. |
| **Weak-topic map** | Every lecture section is a tile, coloured by a recency-weighted mastery estimate (a Beta posterior over your exam and review results). "Practise this" builds an exam focused on that section. |
| **Spaced repetition** | SM-2 scheduling. Missed exam questions go into the deck automatically. You can also build cards from definitions in your materials, or save any answer as a card. |
| **On-device multilingual AI** | `Xenova/multilingual-e5-small` runs in a Web Worker via transformers.js (downloaded once from Hugging Face, cached by the browser). Hybrid BM25 + embedding ranking lets an English question find a Vietnamese passage and vice versa. No key, no cost, documents never leave the device. Falls back to BM25 if the model can't load. |
| **9 languages** | English, Tiếng Việt, Español, Français, 日本語, 한국어, 简体中文, हिन्दी, Bahasa Indonesia, picked from the browser language; one JSON file per locale. |
| **5 themes** | Paper, Dark, High contrast, Ocean, Sakura, plus System; WCAG contrast tested. Try `?theme=dark`. |
| **5 sample courses** | DSA (English, original), Biology, Physics, Economics, General Chemistry (English Wikipedia excerpts), each with a sample exam. Try `?sample=biology-en`. |
| **Private by default** | Everything runs in the browser. Files and progress are stored in IndexedDB and localStorage. There is no server and nothing is uploaded. |
| **Optional: bring your own Gemini key** | Gemini paraphrases answers using only the numbered passages, and citations that don't match a passage are thrown out. It also transcribes photos of handwritten notes. The key is kept only in your browser. |
| **Study-aid disclaimer** | Shown on every screen: this is a study aid, can be wrong, and is not for use during exams. |

## Run locally

```bash
npm install
npm run dev          # http://localhost:5173/?sample=1
npm test             # 33 tests: extraction, retrieval, citations, exam style, grading, SM-2, mastery, LLM guard
npm run build        # static site in dist/
npm run preview      # serve dist/ on http://localhost:4173
```

Optional scripts:

```bash
npm run sample:pdf   # re-render sample-course/src/*.md into public/sample/*.pdf (uses Chrome)
npm run screenshots  # headless screenshots of the built app (needs `npm run preview` running)
```

## How it works

```
PDF ──pdf.js──▶ text lines + glyph sizes ──▶ pages, headings (size ≥ 1.18× body), footers removed
                                             │
                                             ▼
                      chunks (≤70 words, exact offsets, section topic carried across pages)
                                             │
                     ┌───────────────────────┼─────────────────────────┐
                     ▼                       ▼                         ▼
           BM25 (folded syllables      facts: "X là …" definitions,   past exam ─▶ style profile
           + bigrams + heading match)  complexity statements O(…)     (mix, points, time, verbs)
                     │                       │                         │
          extractive answer +           MCQ / T-F / essay generator ◀──┘
          coverage-based refusal              │
                     │                   grading ─▶ mastery per topic ─▶ topic map
                     ▼                        └──────▶ SM-2 cards ─▶ review
            citations (doc, page, verbatim span)
```

- `src/lib/text.ts` handles diacritic folding, stopwords (matched on accented forms, so *lá* "leaf" is kept while the copula *là* is dropped), and sentence spans with exact offsets.
- `src/lib/search.ts` does chunking, BM25, query coverage and key-phrase extraction (PMI-filtered compounds).
- `src/lib/answer.ts` builds the extractive answer. It focuses on the section a question names, stitches sentences split across page breaks (citing both pages), runs the LLM prompt and validates its citations.
- `src/lib/style.ts` learns the exam style; `src/lib/questions.ts` generates and grades questions.
- `src/lib/srs.ts` holds the SM-2 scheduler, and `src/lib/mastery.ts` the per-topic mastery model.
- `src/lib/llm.ts` is the pluggable provider interface, with Gemini as the only implementation.

## Sample content & licences

LectureLens ships with five English sample courses (one original, four from openly licensed Wikipedia excerpts) (three lectures + one sample past exam each) so anyone can test grounded Q&A, style-matched exams, and spaced repetition immediately via `?sample=1` or `?sample=<id>` (e.g. `?sample=biology-en`, `?sample=physics-en`, `?sample=economics-en`, `?sample=chemistry-en`; the retired ids `dsa-vi` and `quimica-es` map to `dsa-en` and `chemistry-en`). `npm run sample:pdf` renders `sample-course/*/0*.md` into `public/sample/`.

**Note:** MIT OpenCourseWare (MIT OCW) is **not** used anywhere in LectureLens.

| Course | Doc lang | Licence | Source articles & permanent revisions | Changes made |
|---|---|---|---|---|
| **Data Structures and Algorithms** (`dsa-en`) | EN | [MIT](https://opensource.org/license/mit) | Original lecture notes (`01-complexity-and-sorting.pdf`, `02-linear-structures.pdf`, `03-trees-and-hash-tables.pdf`) and sample midterm (`04-sample-midterm.pdf`) written by the LectureLens team. | Original material. |
| **Introduction to Biology** (`biology-en`) | EN | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) | English Wikipedia excerpts by Wikipedia contributors: [Cell (biology)](https://en.wikipedia.org/w/index.php?oldid=1388978924) (`01-the-cell.pdf`), [Photosynthesis](https://en.wikipedia.org/w/index.php?oldid=1389142709) (`02-photosynthesis.pdf`), [Cellular respiration](https://en.wikipedia.org/w/index.php?oldid=1389458640) (`03-cellular-respiration.pdf`). Sample midterm (`04-sample-midterm.pdf`) written by the LectureLens team (MIT). | Sections selected, headings renumbered, math markup removed; rendered to PDF. |
| **Introduction to Physics: Mechanics** (`physics-en`) | EN | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) | English Wikipedia excerpts by Wikipedia contributors: [Newton's laws of motion](https://en.wikipedia.org/w/index.php?oldid=1383155631) (`01-newton-s-laws-of-motion.pdf`), [Kinetic energy](https://en.wikipedia.org/w/index.php?oldid=1370969006) (`02-kinetic-energy.pdf`), [Momentum](https://en.wikipedia.org/w/index.php?oldid=1381438396) (`03-momentum.pdf`). Sample midterm (`04-sample-midterm.pdf`) written by the LectureLens team (MIT). | Sections selected, headings renumbered, math markup removed; rendered to PDF. |
| **Principles of Economics** (`economics-en`) | EN | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) | English Wikipedia excerpts by Wikipedia contributors: [Supply and demand](https://en.wikipedia.org/w/index.php?oldid=1389136575) (`01-supply-and-demand.pdf`), [Price elasticity of demand](https://en.wikipedia.org/w/index.php?oldid=1384088214) (`02-price-elasticity-of-demand.pdf`), [Gross domestic product](https://en.wikipedia.org/w/index.php?oldid=1385889182) (`03-gross-domestic-product.pdf`). Sample midterm (`04-sample-midterm.pdf`) written by the LectureLens team (MIT). | Sections selected, headings renumbered, math markup removed; rendered to PDF. |
| **General Chemistry** (`chemistry-en`) | EN | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) | English Wikipedia excerpts by Wikipedia contributors: [Atom](https://en.wikipedia.org/w/index.php?oldid=1386107569) (`01-the-atom.pdf`), [Periodic table](https://en.wikipedia.org/w/index.php?oldid=1386639974) (`02-the-periodic-table.pdf`), [Chemical bond](https://en.wikipedia.org/w/index.php?oldid=1368837112) (`03-chemical-bonds.pdf`). Sample midterm (`04-sample-midterm.pdf`) written by the LectureLens team (MIT). | Sections selected, headings renumbered, math markup removed; rendered to PDF. |

## Limitations

- Offline answers quote sentences; they don't synthesise across sections. Bring-your-own-key mode paraphrases but is still restricted to the retrieved passages.
- Offline essay grading checks coverage of key ideas, not reasoning. Treat it as guidance.
- Scanned PDFs without a text layer need photo OCR, which requires a Gemini key.
- Without the on-device model (disabled or failed to load), retrieval is lexical, so cross-language questions only match shared terms such as *quicksort* or *FIFO*. Bundled samples are English; uploaded Vietnamese and Spanish PDFs are supported (see `tests/fixtures/vi/`).

## AI disclosure

LectureLens was built with AI coding assistance (Grok Bot). See [`submission/DEVPOST.md`](submission/DEVPOST.md#ai-tools-used) for the full list.

MIT License.
