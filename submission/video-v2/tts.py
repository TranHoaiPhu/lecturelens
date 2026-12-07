"""Generate per-scene narration audio + word timings with edge-tts (free, no key)."""
import asyncio, json, sys, pathlib
import edge_tts
VOICE = sys.argv[1] if len(sys.argv) > 1 else "en-US-AndrewNeural"
OUT = pathlib.Path("audio"); OUT.mkdir(exist_ok=True)
scenes = json.load(open("narration.json"))
async def one(s):
    c = edge_tts.Communicate(s["text"], VOICE, rate="-3%", boundary="WordBoundary")
    words, audio = [], bytearray()
    async for ev in c.stream():
        if ev["type"] == "audio": audio += ev["data"]
        elif ev["type"] == "WordBoundary":
            words.append({"t": ev["text"], "start": ev["offset"] / 1e7, "dur": ev["duration"] / 1e7})
    (OUT / f"{s['id']}.mp3").write_bytes(audio)
    json.dump(words, open(OUT / f"{s['id']}.words.json", "w"))
    import subprocess
    d = float(subprocess.check_output(["ffprobe","-v","error","-show_entries","format=duration","-of","csv=p=0",str(OUT / f"{s['id']}.mp3")]))
    json.dump({"duration": d}, open(OUT / f"{s['id']}.meta.json", "w"))
    print(s["id"], len(words), "words", round(d,1), "s")
async def main():
    only = sys.argv[2:]
    for s in scenes:
        if not only or s['id'] in only: await one(s)
asyncio.run(main())
