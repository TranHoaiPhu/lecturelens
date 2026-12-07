"""Assemble lecturelens-demo-v2.mp4 (+ .srt) from frames/, frames.json, marks.json and audio/*.mp3."""
import json, re, subprocess, sys
LEAD = 0.35          # same AUDIO_LEAD as record.mjs
fr = json.load(open("frames.json")); mk = json.load(open("marks.json"))
narr = json.load(open("narration.json"))
zero = mk["t0epoch"] + mk["trim0"]
marks = {m["id"]: m for m in mk["marks"]}
end_t = marks["end"]["end"] - mk["trim0"] + 0.2
# ---- video: concat of jpeg frames with real durations
rows = [(f["f"], f["ts"] - zero) for f in fr]
keep, last_before = [], None
for r in rows:
    if r[1] <= 0: last_before = r
    else: keep.append(r)
keep = ([(last_before[0], 0.0)] if last_before else []) + keep
with open("concat.txt", "w") as o:
    for i, (f, t) in enumerate(keep):
        nxt = keep[i + 1][1] if i + 1 < len(keep) else end_t
        nxt = min(nxt, end_t)
        d = max(nxt - t, 0.001)
        if t >= end_t: break
        o.write(f"file '{f}'\nduration {d:.4f}\n")
    o.write(f"file '{keep[-1][0]}'\n")
# ---- audio mix
inputs, filt, labels = [], [], []
for i, s in enumerate(narr):
    m = marks[s["id"]]
    delay = int((m["start"] - mk["trim0"] + LEAD) * 1000)
    inputs += ["-i", f"audio/{s['id']}.mp3"]
    filt.append(f"[{i}:a]adelay={delay}|{delay},aresample=48000[a{i}]")
    labels.append(f"[a{i}]")
filt.append("".join(labels) + f"amix=inputs={len(narr)}:normalize=0:duration=longest,loudnorm=I=-16:TP=-1.5:LRA=11,atrim=0:{end_t:.3f}[aout]")
subprocess.run(["ffmpeg", "-y", "-v", "error", *inputs, "-filter_complex", ";".join(filt), "-map", "[aout]", "-c:a", "aac", "-b:a", "160k", "-ar", "48000", "audio_mix.m4a"], check=True)
# ---- SRT from word timings
def ts(x):
    x = max(x, 0); h = int(x // 3600); m = int(x % 3600 // 60); s = x % 60
    return f"{h:02d}:{m:02d}:{int(s):02d},{int(round((s - int(s)) * 1000)):03d}"
cues = []
for s in narr:
    base = marks[s["id"]]["start"] - mk["trim0"] + LEAD
    words = json.load(open(f"audio/{s['id']}.words.json"))
    # edge-tts word boundaries drop punctuation; re-attach it from the original text
    toks = re.findall(r"\S+", s["text"])
    n = min(len(toks), len(words))
    cur = []
    def flush():
        global cur
        if cur:
            cues.append((base + cur[0][1], base + cur[-1][2], " ".join(w for w, _, _ in cur).replace("transformers dot js", "transformers.js")))
            cur = []
    for i in range(n):
        w = words[i]
        cur.append((toks[i], w["start"], w["start"] + w["dur"]))
        text = " ".join(x for x, _, _ in cur)
        if re.search(r"[.?!]$", toks[i]) or (re.search(r"[,:;]$", toks[i]) and len(text) > 38) or len(text) > 70:
            flush()
    flush()
# fix overlaps / stretch end slightly
out = []
for i, (a, b, t) in enumerate(cues):
    nxt = cues[i + 1][0] if i + 1 < len(cues) else b + 1
    b = min(b + 0.25, nxt - 0.02)
    out.append(f"{i+1}\n{ts(a)} --> {ts(b)}\n{t}\n")
open("lecturelens-demo-v2.srt", "w").write("\n".join(out))
# ---- final encodes
common = ["-i", "audio_mix.m4a", "-t", f"{end_t:.3f}", "-c:v", "libx264", "-preset", "slow", "-crf", "21", "-pix_fmt", "yuv420p",
          "-r", "30", "-c:a", "copy", "-movflags", "+faststart"]
style = "Fontname=Noto Sans,Fontsize=11,Bold=1,PrimaryColour=&H00FFFFFF,OutlineColour=&HAA000000,BackColour=&H66000000,BorderStyle=1,Outline=1.6,Shadow=0.6,MarginV=16,Alignment=2"
subprocess.run(["ffmpeg", "-y", "-v", "error", "-f", "concat", "-safe", "0", "-i", "concat.txt", *common,
                "-vf", "fps=30,scale=1920:1080:flags=lanczos:in_range=pc:out_range=tv,format=yuv420p", "lecturelens-demo-v2-nosubs.mp4"], check=True)
subprocess.run(["ffmpeg", "-y", "-v", "error", "-f", "concat", "-safe", "0", "-i", "concat.txt", *common,
                "-vf", f"fps=30,scale=1920:1080:flags=lanczos:in_range=pc:out_range=tv,subtitles=lecturelens-demo-v2.srt:force_style='{style}',format=yuv420p", "lecturelens-demo-v2.mp4"], check=True)
print("duration", end_t)
