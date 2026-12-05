# LectureLens redesign brief: visual-first, low-text

**Problem (from Phú):** the current UI is text-heavy and editorial. It is hard to picture what the app does, and there are no images. Goal: friendly, professional, visual and "smart", with every feature kept.

## Research highlights
- **NotebookLM** (Webby 2026, Best AI UX; design lead Jason Spielman, jasonspielman.com/notebooklm). It is built on one mental model, *Inputs → Chat → Outputs*. Sources, chat and studio are three panels, and numbered citations jump to the quoted passage. → LectureLens copies the model: *Tài liệu → Hỏi → Luyện*, with citations as chips that open the page.
- **Duolingo** (blog.duolingo.com/improving-the-streak; botsi.com teardown). Keeping the streak takes one action, and the daily goal is separate. You never see an empty streak on day 0; the streak appears once earned. The home screen highlights one next step, and empty states use a small illustration with short copy. → The streak only shows after the first activity. Home has one primary "next step" card.
- **Quizlet flashcards** (help.quizlet.com). A big tappable card flips, there is a progress line, the Know / Still-learning colours are green and orange, keyboard shortcuts are Space and the arrow keys, and a summary donut shows at the end. → The Review screen becomes a big flip card with a progress bar, keyboard shortcuts 1–4 and Space, and an end-of-session donut.
- **Empty states** (northbase.design audit of 119 states; atlassian.design empty-state guidelines). Use a 3–5 word headline, at most 1–2 sentences, and one primary CTA with an imperative verb. Use illustrations only for onboarding and celebration. → Illustrations go only on onboarding, the empty review deck, and "done for today".
- **Modern web guidance** (developer.chrome.com/docs/modern-web-guidance; web.dev: same-document View Transitions became Baseline in Oct 2025; react.dev ViewTransition):
  - Wrap view changes in `document.startViewTransition` behind feature detection, and move focus to the new view heading.
  - Respect `prefers-reduced-motion`.
  - Use container queries for cards, `<dialog>` for the source viewer, `:focus-visible`, and only animate transform and opacity.

## Information architecture (4 primary destinations)
| Icon (lucide) | VI | EN | Contains |
|---|---|---|---|
| `House` | Trang chủ | Home | Dashboard: greeting, streak, 3 progress rings, today's review card, weak topics, quick ask, recent materials |
| `MessageCircleQuestion` | Hỏi đáp | Ask | Cited Q&A. Answer card with citation chips; the source opens in a `<dialog>` drawer |
| `PencilLine` | Luyện tập | Practice | Segmented tabs: **Đề thi** (exam) / **Thẻ ôn** (review) |
| `ChartPie` | Tiến độ | Progress | Mastery bar chart per lecture + visual topic map (tiles with mini rings) |

Secondary items in the top bar: `FolderOpen` Tài liệu (materials manager, also reached from Home), `Settings`, and the VI/EN toggle. Desktop has a slim icon and label rail of 76–88 px; mobile has a bottom tab bar with the same 4 items.

## Onboarding and empty state (no materials)
A full-width welcome:
- Hero illustration (`illustrations/hero.webp`).
- H1 "Ôn thi từ chính bài giảng của bạn".
- One line: "Hỏi gì cũng có trích dẫn đúng trang."
- Two CTAs: **Dùng khóa học mẫu** (primary) and **Tải PDF lên** (secondary).
- Below that, a 3-step visual explainer of cards with illustrations: `step-upload` "1 · Thêm tài liệu", `step-ask` "2 · Hỏi & xem nguồn", `step-practice` "3 · Luyện đề, theo dõi tiến độ". Each card has a 4–6 word caption and nothing else.

## Home dashboard
- Header: "Chào buổi sáng 👋" is NOT allowed (no emoji). Use the course name as the title, and a streak pill with a flame icon showing "3 ngày", shown only if the streak is ≥ 1.
- **3 progress rings** (SVG, animated stroke): *Nắm vững* (mastery % averaged over practised topics), *Ôn hôm nay* (reviewed / (reviewed + due)), *Đề đã làm* (count, ring = latest score %).
- **Next step card** (primary, accent background): due cards → "Ôn 6 thẻ · ~3 phút" [Bắt đầu]. Else no exam yet → "Làm đề đầu tiên" [Tạo đề]. Else "Hỏi một câu".
- **Weak topics**: up to 3 chips with mini progress bars → Practise.
- **Quick ask** input with 3 suggestion chips.
- **Materials strip**: small doc cards (file-type icon, title, page count).

## Screens (keep all features)
- **Ask:**
  - A large rounded input with a search icon, plus suggestion chips.
  - The answer is a card: question as a small label, answer text at 18px.
  - Citations are numbered pills: "[1] Bài 1 · tr.4". Each source is a compact card with a page badge, the highlighted quote and "Xem trang".
  - The refusal state uses a `SearchX` icon and a 4-word headline.
  - Meta: an offline/Gemini badge, a confidence bar, and "Lưu thẻ" with a `BookmarkPlus` icon.
- **Practice → Đề thi:**
  - A style summary as 4 stat chips with icons: `ListChecks` 3 trắc nghiệm, `ToggleLeft` 1 đúng/sai, `PenLine` 3 tự luận, `Timer` 60'.
  - Length segmented control, weak-topic toggle switch, [Tạo đề].
  - Questions are cards, one per question, with a progress bar of answered / total pinned at the top. Options are big tappable tiles.
  - The result shows a score ring plus a breakdown bar; each card shows a correct/wrong icon and a collapsible "Xem nguồn".
- **Practice → Thẻ ôn:**
  - Large flip card (3D rotateY, disabled with reduced motion) and a progress bar.
  - 4 grade buttons with colours and intervals, keyboard 1–4, Space to flip.
  - Empty deck uses `step-review`. "Done" shows a celebration with the illustration and a donut of again/hard/good/easy.
- **Progress:**
  - A horizontal mastery bar chart per lecture (SVG or CSS).
  - A topic map grid: each tile has a mini ring, section number and short name, coloured by level, with a legend of 4 dots.
  - "Ôn trước" (review first) list with action buttons.
- **Materials:** a drop zone with an illustration-sized icon, and doc cards in a responsive grid (container queries) with a PDF/TXT badge, page and section counts, and an exam tag.
- **Settings:** grouped cards: Language, AI mode (two radio cards), Privacy + reset.
- **Source viewer:** a `<dialog>` side sheet showing the rendered PDF page and the highlighted text. It closes with Esc or a click on the backdrop.
- **Disclaimer:** a compact info line with a `ShieldCheck` icon at the bottom of the rail and the bottom of each page. Short copy: "Công cụ hỗ trợ học tập · có thể sai · không dùng trong phòng thi."

## Microcopy rules
- Vietnamese first, sentence case. Headlines are ≤ 6 words, helper text is ≤ 1 line, and buttons are 1–3 words with an imperative verb.
- Replace paragraphs with icons, numbers and chips. No ledes longer than one line.

## Visual system
- **Colour:**
  - Background `#F7F5EF` (warm paper), surface `#FFFFFF`, ink `#1F2421`, muted `#6B7069`, lines `#E6E2D8`.
  - Primary forest `#1E4D3B` (hover `#173D2F`), primary-soft `#E3EDE7`, accent mustard `#E8C766` (highlight and streak), terracotta `#C2582E` (weak / wrong), amber `#C9962B` (improving), green `#2F7A55` (solid / correct).
  - No purple, no gradient hero.
- **Type:** Be Vietnam Pro for UI (400/500/600/700). Source Serif 4 is optional and only for quotes. Scale: 12 / 14 / 16 / 18 / 22 / 28 / 36, with `clamp()` on h1. Use tabular numerals for stats.
- **Shape:** radius 12px for cards, 999px for pills, 16px for the flip card. Shadows are soft: `0 1px 2px rgb(0 0 0/.04), 0 8px 24px -12px rgb(30 40 30/.18)`. Use an 8px spacing grid.
- **Motion:** 150–250ms ease-out. View Transitions cross-fade between views. Ring stroke animates on mount, the card flips, and correct/wrong answers get a gentle scale. Everything is off with `prefers-reduced-motion`.
- **Icons:** `lucide-react` at 1.75 stroke width, 18–22px.
- **Illustrations:** flat editorial vector with subtle paper grain, using the palette above; a friendly Vietnamese student hero. Files are in `public/illustrations/*.webp`, hero 1200px and spots 560px, all under 50 KB, with `loading="lazy"`, width/height set and alt text.
- **Accessibility:**
  - Contrast ≥ 4.5:1, focus rings, and 44px touch targets.
  - `aria-current` on nav, `aria-live` for answers and grading, and `<dialog>` for the drawer.
  - The lang attribute follows the toggle.
