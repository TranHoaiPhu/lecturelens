from PIL import Image, ImageDraw, ImageFont
import textwrap, subprocess, os
S="/workspace/lecturelens/submission/screenshots/"
F="/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"
FB="/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
W,H=1920,1080
BG=(246,243,236); INK=(28,32,38)
def title(lines,name):
    im=Image.new("RGB",(W,H),BG); d=ImageDraw.Draw(im)
    y=380
    for i,(t,sz) in enumerate(lines):
        f=ImageFont.truetype(FB if i==0 else F,sz); w=d.textlength(t,font=f)
        d.text(((W-w)/2,y),t,font=f,fill=INK); y+=sz+40
    im.save(name)
def shot(img,cap,name):
    im=Image.new("RGB",(W,H),BG); s=Image.open(S+img).convert("RGB")
    s.thumbnail((W-160,H-260)); im.paste(s,((W-s.width)//2,40))
    d=ImageDraw.Draw(im); f=ImageFont.truetype(F,34)
    lines=textwrap.wrap(cap,95); y=H-200+ (3-len(lines))*22
    d.rectangle([0,H-215,W,H],fill=INK)
    for l in lines:
        w=d.textlength(l,font=f); d.text(((W-w)/2,y),l,font=f,fill=(250,250,250)); y+=46
    im.save(name)
scenes=[
 ("T",[("LectureLens",110),("Study from your own lectures",48),("SLAY HACKS 2026",36)],6),
 ("course-biology-en-00-onboarding-picker.png","LectureLens only uses your own files. Upload your lecture PDFs, or pick one of five sample courses in Vietnamese, English or Spanish. Everything runs in the browser.",12),
 ("desktop-vi-01-home.png","The Home dashboard shows mastery, today's review and exams at a glance, plus one clear next step.",9),
 ("desktop-vi-03-ask.png","Ask a question: every sentence in the answer is quoted from the lecture, with the page number.",11),
 ("desktop-vi-04-source-page.png","Click a citation to see the actual PDF page, with the sentence highlighted. No guessing.",9),
 ("desktop-vi-05-ask-refuses.png","Ask something the materials don't cover, and it says so instead of hallucinating.",8),
 ("course-biology-en-03-ask.png","Real on-device AI: a multilingual embedding model runs in your browser. No key, no cost, and your documents never leave your device. English questions can even find Vietnamese passages.",13),
 ("desktop-vi-07-exam.png","Practice exams: it learns the past exam's style (question mix, points, time limit) and writes a new exam in that format.",12),
 ("course-quimica-es-05-exam.png","It works for English and Spanish courses too, with questions in the document's language.",9),
 ("desktop-vi-08-exam-graded.png","Instant grading. Each mistake shows the correct answer and the page to reread.",10),
 ("desktop-vi-09-progress.png","The progress map shows weak topics. One click builds an exam on just that section.",9),
 ("desktop-vi-11-review-answer.png","Missed questions become spaced-repetition cards automatically.",8),
 ("desktop-ja-01-home.png","Nine interface languages, picked automatically from your browser.",7),
 ("theme-dark-01-home.png","Five themes, including dark and high contrast, all checked for WCAG contrast.",7),
 ("mobile-vi-12-home-after-practice.png","It works on a phone too.",6),
 ("desktop-en-13-settings.png","Private by default. Optionally add your own Gemini key; even then it may only cite your passages.",9),
 ("T",[("LectureLens",90),("github.com/TranHoaiPhu/lecturelens",40),("tranhoaiphu.github.io/lecturelens",40),("Built with AI coding assistance (disclosed in writeup)",28)],8),
]
lst=open("list.txt","w")
for i,(img,cap,dur) in enumerate(scenes):
    n=f"f{i:02d}.png"
    title(cap,n) if img=="T" else shot(img,cap,n)
    lst.write(f"file '{n}'\nduration {dur}\n")
lst.write(f"file '{n}'\n"); lst.close()
subprocess.run(["ffmpeg","-y","-loglevel","error","-f","concat","-safe","0","-i","list.txt","-vf","fps=30,format=yuv420p","-c:v","libx264","-crf","20","lecturelens-demo-draft.mp4"],check=True)
