# LectureLens: study from your own lectures, with every answer cited

**Tagline:** A grounded study agent for Vietnamese university courses. It answers from your own lecture PDFs with page citations, writes practice exams in your course's style, and tracks your weak topics.

**Links**
- Live demo (no sign-up, no key): https://tranhoaiphu.github.io/lecturelens/?sample=1
- Source code: https://github.com/TranHoaiPhu/lecturelens
- Demo video: _(YouTube link, to be added)_

**Category:** Education · Responsible AI. I am a first-time hackathon participant, built this solo, and am applying for **Best Beginner Hack**.

---

## Inspiration

I'm a student at UIT (University of Information Technology, VNU-HCM). Before every exam, my classmates and I study from the lecturer's slides and the department's past exams. When we ask a general chatbot for help, the answer often doesn't match what *our* lecturer taught. The notation is different, the definition is phrased differently, and a fact can be outright wrong. There is also no way to check the answer against the slides. And in a Vietnamese course, a correct English answer that doesn't follow the slides can still cost marks.

I wanted a study tool that treats the student's own course materials as the only source of truth. It should quote them, point to the page, and say "this isn't in your materials" instead of making something up.

## What it does

LectureLens is a study agent that runs entirely in the browser. You add your lecture PDFs, slides and a past exam, and then:

1. **Ask with citations.** Ask in Vietnamese, with or without diacritics, or in English. You get an answer made of sentences quoted from your files, each tagged with document, **page number** and section. Click a citation and the original PDF page opens with the sentence highlighted. If your materials don't cover the question (for example "What is the capital of France?"), LectureLens refuses and shows the closest passages instead.
2. **Practise in your course's exam style.** LectureLens reads your past exam and learns its format: how many multiple-choice, true/false and written questions it has, the points per question, the time limit, the section names ("Phần I. Trắc nghiệm") and the verbs used in essay prompts ("Trình bày", "So sánh"). It then generates a new exam in that format from your lecture content. Every question links to the sentence it was built from.
3. **Get graded.** Multiple-choice and true/false answers are graded exactly. Written answers are graded on coverage of key ideas. You see which ideas you hit and missed, plus a model answer quoted from the lecture.
4. **See your weak topics.** Each lecture section becomes a tile on a topic map, coloured by mastery: not practised, weak, improving, or solid. One click builds an exam focused on that section.
5. **Remember it.** Missed questions go into a spaced-repetition deck (SM-2) automatically. You can also build flashcards from the definitions in your lectures.

The interface is Vietnamese-first with a full English toggle. Every screen shows a study-aid disclaimer.

## How we built it

- **Frontend:** a static single-page app built with Vite, React 19 and TypeScript. There is no backend; it deploys to GitHub Pages.
- **Document understanding:** pdf.js extracts text with glyph sizes. Headings are detected by font size relative to the body text. Page footers are removed, and each section heading is carried across page breaks, so every passage knows its section and page.
- **Retrieval (the offline AI core):** BM25 over Vietnamese syllables and syllable bigrams, because Vietnamese words like *sắp xếp* ("sort") are two syllables. Matching works with and without diacritics, and stopwords are matched on accented forms so that *lá* ("leaf") isn't dropped like *là* ("is"). There is a boost when a query matches a section heading. A query-coverage score lets the agent **refuse** when a question isn't covered.
- **Grounded answering:** offline answers are extractive. The agent picks the most informative sentences within the section the question names. When a sentence is split by a page break, it joins the two halves and cites both pages. Every citation carries the exact character offsets in the page text, and the tests check that each one is quoted verbatim.
- **Question generation:** an extraction pipeline finds definitions ("X là …") and complexity statements (O(…)) and turns them into multiple-choice, cloze and true/false questions. Distractors come from other concepts in the same course. Essay prompts are built per section, and the model answer and key ideas are chosen by IDF and PMI-filtered compounds.
- **Learner model:** per-topic mastery is a recency-weighted Beta posterior, and review scheduling uses SM-2.
- **Optional LLM layer:** a pluggable provider interface. If the student pastes **their own** Gemini API key (stored only in their browser), Gemini paraphrases answers using only the numbered passages. The app parses its `[n]` citations and drops any that don't match a provided passage. If the model cites nothing, the app falls back to the extractive answer. The same key enables OCR of photographed handwritten notes. Without a key, everything above still works offline at zero cost.
- **Quality:** 33 automated tests (Vitest) cover PDF extraction, retrieval on a gold set of Vietnamese questions, verbatim citations and correct page numbers, refusal of off-topic questions, exam-style learning, question validity, reproducibility, weak-topic targeting, grading, SM-2 and the LLM citation guard.
- **Sample course:** to let judges try it instantly, I wrote an original Vietnamese mini-course on *Data Structures and Algorithms*: three lectures and a sample midterm, rendered to real PDFs. The demo runs those PDFs through the same pipeline as a user upload.

## Challenges we ran into

- **Vietnamese text processing.** Off-the-shelf tokenizers treat each syllable as a word, and diacritics are frequently dropped when typing. I indexed folded syllables plus bigrams, and matched stopwords on accented forms. Without that, *thủ đô* ("capital city") matched *dò* ("probe"), and *Pháp* ("France") matched *phương pháp* ("method").
- **Sentences split across pages.** A citation has to give one page, but lecture sentences run across page breaks. The agent detects the fragments and quotes both halves, each with its own page.
- **Grounded without an LLM.** Making the free, offline mode actually useful took real work. That meant choosing the right section for a question, preferring complete sentences, boosting sentences with complexity notation when the question asks about complexity, and refusing questions the materials don't cover.
- **Matching an exam's "style"** from a single past exam: parsing "Câu 5 (2 điểm)", spotting option lists, telling true/false from essay questions, and reusing the section titles and essay verbs.

## Accomplishments that we're proud of

- Every offline answer is quoted from the student's own files, and the citation offsets are checked by automated tests.
- The app refuses to answer questions the materials don't cover, instead of hallucinating.
- It works fully offline, for free, with no account. That matters to students who can't pay for AI subscriptions.
- The interface is designed like a calm, printed study booklet rather than a chat widget, and it works on a phone.

## What we learned

- Responsible AI here meant reducing the space where a model can go wrong. Retrieval decides what is allowed, citations are checked mechanically, and the LLM is optional rather than the foundation.
- Small algorithmic details, like diacritics, syllable bigrams and page-break handling, matter more for Vietnamese than model size.

## What's next for LectureLens

- A small multilingual embedding model running in the browser (for example via WebGPU) to match English questions to Vietnamese lectures.
- Slide (.pptx) import, and an OCR fallback for scanned PDFs that runs on-device.
- Shared class decks, where a lecturer publishes slides and students practise against them.
- Pilots with UIT study groups before the January exam season.

---

## AI tools used

Disclosed as required by the SLAY HACKS rules.

**During development**
- **Grok Bot** (AI coding assistant) helped write and refactor the TypeScript code, the tests, the CSS, the original Vietnamese sample lecture notes, and drafts of this write-up and the demo script. I directed the product and design, reviewed the output, and tested the app.
- **Antigravity CLI (`agy`)** with the **modern-web-guidance** plugin did the visual redesign: the Home dashboard with progress rings, the four-tab navigation, the illustrated onboarding and empty states, and the `<dialog>` source viewer. It worked from a design brief based on my research (`submission/DESIGN_BRIEF.md`). Grok Bot reviewed and tested its diff and fixed the layout problems it left.
- **Image generation** (through Grok Bot) made the original flat illustrations in `public/illustrations/`.

**Inside the product**
- **No AI model is called by default.** The offline "AI" is classical information retrieval and NLP written for this project: BM25 ranking, extractive answer selection, rule- and extraction-based question generation, keyword- and IDF-based grading, a Bayesian mastery model and SM-2 scheduling.
- **Optional: Google Gemini API** (default model `gemini-2.5-flash-lite`; the user can change it), called only if the user enters their own API key. It is used for grounded paraphrasing of answers with citation validation, and for OCR of note photos. Requests go directly from the user's browser to Google. LectureLens has no server.

**Libraries:** React, lucide-react (icons), Vite, TypeScript, pdf.js (`pdfjs-dist`), idb-keyval, Vitest, Playwright (screenshots and rendering the sample PDFs), marked (sample PDFs), and the Be Vietnam Pro and Source Serif 4 fonts (SIL OFL, via Fontsource).

**Data:** the sample course was written for this project. No external datasets were used.

## Responsible use and limitations

- LectureLens is a **study aid**, not a source of truth or an exam tool. The disclaimer is on every screen.
- Offline answers quote sentences and do not reason across sections. Essay grading measures coverage of key ideas, not correctness of reasoning.
- The user's files and API key never leave their device, except for calls to Google when they enable bring-your-own-key mode.
- Built during the official SLAY HACKS period (after 7 Nov 2026).
