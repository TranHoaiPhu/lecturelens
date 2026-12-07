# LectureLens demo video v2: narration

English voiceover (Microsoft Edge neural voice `en-US-AndrewNeural`, generated with the free `edge-tts` package, no key). Real screen recording of the live site (https://tranhoaiphu.github.io/lecturelens/, commit b6504a0), 1920×1080 H.264 + AAC. Total length 2:50 (`lecturelens-demo-v2.mp4`). Captions: `lecturelens-demo-v2.srt`.

| # | Time | Scene | On screen | Narration |
|---|------|-------|-----------|-----------|
| 1 | 0:00–0:12 | Title card | Title card: LectureLens, "Study from your own lecture PDFs", Phú · UIT student · first hackathon · solo build. | Hi, I'm Phú, a student at UIT in Vietnam. This is LectureLens, my first hackathon project, built solo. It's a study agent that only answers from your own lectures. |
| 2 | 0:13–0:32 | Course picker | Onboarding with the five English sample courses; the cursor hovers each card, then opens Data Structures and Algorithms. | Before exams, I study from my lecturer's slides, but chatbots answer from the internet, and I can't check them. So LectureLens works only from your own PDFs. You can upload yours, or try one of five sample courses. I'll open Data Structures and Algorithms. |
| 3 | 0:32–0:48 | On-device AI | Home dashboard; the "AI model" chip in the header is highlighted while it goes from loading to "AI model ready · on-device". | Everything runs in the browser. A small multilingual AI model, multilingual-e5-small, loads on your device through transformers.js. There's no server, no API key and no cost, and your files never leave your computer. |
| 4 | 0:48–1:03 | Cited answer | Ask: type "What is the worst case of quicksort?" The cited answer appears. Click the citation: the PDF page opens with the sentence highlighted. | Let me ask, what is the worst case of quicksort? Every sentence of the answer is quoted from my lecture, tagged with the document and the page number. Click a citation, and the real PDF page opens, with the sentence highlighted. |
| 5 | 1:03–1:17 | Cross-language | Ask in Spanish: "¿Cómo funciona una tabla hash cuando hay colisiones?" The English passages on hash-table collisions are found ("Semantic match", 79%). | Now the multilingual part. I'll ask in Spanish: how does a hash table handle collisions? These lectures are in English, but the on-device model matches meaning, not just words, so it still finds the right passage. |
| 6 | 1:17–1:27 | Refusal | Ask "What is the capital of France?": "Not in your lectures", with the closest passages. | And if my materials don't cover something, like the capital of France, it says so, and shows the closest passages, instead of making something up. |
| 7 | 1:27–1:50 | Practice exam | Practice: style learned from 04-sample-midterm.pdf (3 MCQ, 1 T/F, 3 written, 60 min); New exam; answer a few questions and type a short essay. | Practice mode reads the past exam and learns its style: three multiple choice questions, one true or false, three written questions, sixty minutes. Then it writes a new exam in that format from my lectures. I'll answer a few questions, write a short essay, and submit. |
| 8 | 1:50–2:02 | Grading | Submit: score, correct/missed, correct answers, "View source" links. | It grades instantly. Multiple choice is exact, and written answers are scored on the key ideas from the lecture. Every mistake shows the correct answer, and the page to reread. |
| 9 | 2:02–2:15 | Progress and review | Progress topic map (weak topics by colour), then the spaced-repetition cards made from missed questions. | The progress map shows my weak topics, and one click builds an exam for just that section. Missed questions become spaced repetition cards automatically, so I review them right before I forget. |
| 10 | 2:15–2:26 | Languages and themes | Switch the UI to Japanese and back to English; open the theme menu: Warm Dark, then Sakura. | The interface comes in nine languages, picked from your browser. Here it is in Japanese, and back to English. There are also five themes. Here's dark, and here's sakura. |
| 11 | 2:26–2:39 | Settings | Settings: AI mode, Offline (default) vs Gemini (your own key). No key is entered. | Settings: you can optionally add your own Gemini key for natural paraphrasing and photo OCR. Even then, it may only cite your passages. Without a key, everything stays offline. |
| 12 | 2:39–2:50 | End card | End card: demo URL, GitHub URL, "Built with AI coding assistance (disclosed in the write-up)". | LectureLens is open source and free. Try the live demo, or read the code on GitHub. I built it with AI coding assistance, which I disclosed in the write-up. Thanks for watching! |

## Full voiceover text

**Title card.** Hi, I'm Phú, a student at UIT in Vietnam. This is LectureLens, my first hackathon project, built solo. It's a study agent that only answers from your own lectures.

**Course picker.** Before exams, I study from my lecturer's slides, but chatbots answer from the internet, and I can't check them. So LectureLens works only from your own PDFs. You can upload yours, or try one of five sample courses. I'll open Data Structures and Algorithms.

**On-device AI.** Everything runs in the browser. A small multilingual AI model, multilingual-e5-small, loads on your device through transformers.js. There's no server, no API key and no cost, and your files never leave your computer.

**Cited answer.** Let me ask, what is the worst case of quicksort? Every sentence of the answer is quoted from my lecture, tagged with the document and the page number. Click a citation, and the real PDF page opens, with the sentence highlighted.

**Cross-language.** Now the multilingual part. I'll ask in Spanish: how does a hash table handle collisions? These lectures are in English, but the on-device model matches meaning, not just words, so it still finds the right passage.

**Refusal.** And if my materials don't cover something, like the capital of France, it says so, and shows the closest passages, instead of making something up.

**Practice exam.** Practice mode reads the past exam and learns its style: three multiple choice questions, one true or false, three written questions, sixty minutes. Then it writes a new exam in that format from my lectures. I'll answer a few questions, write a short essay, and submit.

**Grading.** It grades instantly. Multiple choice is exact, and written answers are scored on the key ideas from the lecture. Every mistake shows the correct answer, and the page to reread.

**Progress and review.** The progress map shows my weak topics, and one click builds an exam for just that section. Missed questions become spaced repetition cards automatically, so I review them right before I forget.

**Languages and themes.** The interface comes in nine languages, picked from your browser. Here it is in Japanese, and back to English. There are also five themes. Here's dark, and here's sakura.

**Settings.** Settings: you can optionally add your own Gemini key for natural paraphrasing and photo OCR. Even then, it may only cite your passages. Without a key, everything stays offline.

**End card.** LectureLens is open source and free. Try the live demo, or read the code on GitHub. I built it with AI coding assistance, which I disclosed in the write-up. Thanks for watching!

## How it was made

1. `tts.py` generates one MP3 per scene plus word timings (edge-tts).
2. `record.mjs` drives the live site with playwright-core and /usr/bin/google-chrome (1280×720 CSS px at devicePixelRatio 1.5, captured as native 1920×1080 frames over CDP). It injects a visible cursor and click ripple, types with natural delays, and triggers each action from the narration's word timings so picture and voice stay in step.
3. `build.py` mixes the scene audio at the recorded scene start times, writes the SRT from the word timings, and encodes the MP4 (with and without burned-in captions).

Run: `python3 -m venv venv && venv/bin/pip install edge-tts`, `venv/bin/python tts.py`, `node record.mjs record`, `python3 build.py`.

Note: the cross-language demo uses Spanish. A Vietnamese question against the English lectures does not retrieve the right passage reliably, so it is not shown.
