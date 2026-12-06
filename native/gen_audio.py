"""Generate neural TTS audio (Kokoro) for every text the app can speak.
Usage: gen_audio.py --texts audio_texts.json --shard 0 --shards 8 --out OUTDIR --model kokoro-v1.0.onnx --voices voices-v1.0.bin [--limit N]
Writes OUT/<sha>.ogg per text and OUT/index-<shard>.json mapping normalized text -> file.
Normalization MUST match native.js: trim, lowercase, collapse whitespace. Alias: trailing .!? stripped.
"""
import argparse, hashlib, json, os, re, subprocess, sys, tempfile

def norm(t):
    return ' '.join(str(t).strip().lower().split())

def key_for(t):
    return hashlib.sha1(norm(t).encode('utf-8')).hexdigest()[:16]

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--texts', required=True)
    ap.add_argument('--shard', type=int, default=0)
    ap.add_argument('--shards', type=int, default=1)
    ap.add_argument('--out', required=True)
    ap.add_argument('--model', default='kokoro-v1.0.onnx')
    ap.add_argument('--voices', default='voices-v1.0.bin')
    ap.add_argument('--voice', default='af_heart')
    ap.add_argument('--limit', type=int, default=0)
    a = ap.parse_args()

    os.makedirs(a.out, exist_ok=True)
    d = json.load(open(a.texts, encoding='utf-8'))
    texts = [t for i, t in enumerate(d['texts']) if i % a.shards == a.shard]
    if a.limit:
        texts = texts[:a.limit]
    print('shard', a.shard, 'of', a.shards, ':', len(texts), 'texts', flush=True)

    from kokoro_onnx import Kokoro
    import soundfile as sf
    k = Kokoro(a.model, a.voices)

    index = {}
    done = 0
    for t in texts:
        fn = key_for(t) + '.ogg'
        path = os.path.join(a.out, fn)
        index[norm(t)] = fn
        stripped = norm(t.rstrip('.!?').strip())
        if stripped and stripped != norm(t):
            index[stripped] = fn
        if not os.path.exists(path):
            try:
                samples, sr = k.create(t, voice=a.voice, speed=1.0, lang='en-us')
                with tempfile.NamedTemporaryFile(suffix='.wav', delete=False) as w:
                    sf.write(w.name, samples, sr)
                    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', w.name,
                                    '-c:a', 'libopus', '-b:a', '24k', '-ac', '1', path],
                                   check=True)
                    os.unlink(w.name)
            except Exception as e:
                print('FAILED', repr(t[:60]), e, flush=True)
                continue
        done += 1
        if done % 100 == 0:
            print('done', done, '/', len(texts), flush=True)
    json.dump(index, open(os.path.join(a.out, 'index-%d.json' % a.shard), 'w', encoding='utf-8'), ensure_ascii=False)
    print('shard', a.shard, 'complete:', done, flush=True)

if __name__ == '__main__':
    main()
