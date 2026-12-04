# LectureLens: demo video script (target 2:45, hard limit 4:00)

**Recording setup:** a browser at 1440×900 (or a phone for shot 9). Open https://tranhoaiphu.github.io/lecturelens/?sample=1 in a fresh profile, or run "Delete all data" in Settings first. Record with OBS or the built-in screen recorder and narrate live, or record the voice-over separately. The narration is in English with Vietnamese UI on screen; you can also record a Vietnamese version.

| # | Time | On screen | Narration (suggested) |
|---|------|-----------|------------------------|
| 1 | 0:00–0:15 | Your face or a title card: "LectureLens: study from your own lectures". | "Hi, I'm Phú, a student at UIT in Vietnam, and this is my first hackathon. Before exams we study from our lecturer's slides, but chatbots answer from the internet. The answers often don't match what we were taught, and there's no way to check them." |
| 2 | 0:15–0:35 | The library screen with the 4 sample PDFs. Hover the headings line and the "Past exam" tag. | "LectureLens only uses your own files. Here's a sample Data Structures course I wrote in Vietnamese: three lectures and a past midterm. Everything runs in the browser, with no server and no API key." |
| 3 | 0:35–1:05 | Ask: type `Trường hợp xấu nhất của sắp xếp nhanh là gì?`. The answer appears with citations [1] [2]. Click [1]; the drawer shows the rendered page 4 with the sentence highlighted. | "I ask in Vietnamese. 'What is the worst case of quicksort?' Every sentence in the answer is quoted from my lecture, with the page number. Click a citation and you see the actual PDF page, highlighted. No guessing." |
| 4 | 1:05–1:20 | Type the same question without diacritics: `sap xep nhanh truong hop xau nhat`, and get the same answer. Then type `Thủ đô của nước Pháp là gì?` and get the refusal. | "It understands Vietnamese typed without accents. And if I ask something my materials don't cover, like the capital of France, it says so instead of hallucinating." |
| 5 | 1:20–1:50 | Practice exam: point at "Style learned from 04-de-thi…: 3 multiple choice · 1 true/false · 3 written · 60 min". Click "New exam" and scroll the exam paper. | "Next, practice. LectureLens read the past exam and learned its style: the mix of question types, the points, the 60-minute limit, even the section names. Then it wrote a new exam in that format from my lectures. Every question is tied to a source sentence." |
| 6 | 1:50–2:10 | Answer a few questions, write a short essay, and click Submit. Show the score, a wrong answer with its citation, and the essay's key ideas in green and red. | "Submit, and it grades instantly. Each mistake shows the correct answer and the page to reread. Written answers are checked against the key ideas from the lecture." |
| 7 | 2:10–2:25 | The topic map with tiles coloured by mastery and the "Review first" list. Click "Practise this" on a weak topic. | "The topic map shows where I'm weak: quicksort and binary search trees. One click builds an exam on just that section." |
| 8 | 2:25–2:40 | Review: a missed question appears as a flashcard. Click "Show answer" and then "Good"; the next interval is shown. | "Missed questions become spaced-repetition cards automatically, so I review them right before they fade." |
| 9 | 2:40–2:55 | Switch to EN with the toggle, then show the phone layout. Settings: the Offline / Gemini (your key) choice and the disclaimer. | "There's a Vietnamese and English interface, it works on a phone, and it's private by default. If you have a Gemini key, you can add it for natural paraphrasing and photo OCR. Even then, it's only allowed to cite your passages, and bad citations are thrown out." |
| 10 | 2:55–3:05 | Title card with the GitHub and demo URLs. | "LectureLens is open source and free. It's a study aid you can check, built on your own lectures. Thanks!" |

**Tips**
- Keep the cursor slow and zoom (Ctrl/Cmd +) to 110% so the Vietnamese text is readable.
- Before recording, practise once so the exam you generate includes at least one wrong answer to show.
- Add captions; YouTube's auto-captions work for English narration.
- Upload as Public or Unlisted on YouTube and paste the link into Devpost.
