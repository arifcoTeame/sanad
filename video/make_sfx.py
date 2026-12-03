"""يبني مسار الصوت: ضغطات حقيقية مقطّعة من تسجيل كتابة لابتوب، ونقرة ماوس حقيقية، على توقيت أحداث التسجيل.
الاستخدام: python3 make_sfx.py <إزاحة المقدمة بالثواني> <المدة الكلية>"""
import json, os, subprocess, sys, wave, numpy as np
HERE = os.path.dirname(os.path.abspath(__file__)); ASSETS = os.path.join(HERE, "..", "assets", "sfx")
from scipy.signal import butter, sosfilt, find_peaks
SR = 44100; rng = np.random.default_rng(5)
def load(f, ch=1):
    raw = subprocess.run(["ffmpeg","-v","error","-i",f,"-f","f32le","-ac","1","-ar",str(SR),"-"],capture_output=True).stdout
    return np.frombuffer(raw, np.float32).astype(np.float64)
x = load(os.path.join(ASSETS, "laptop-typing-cc0.ogg"))
hp = sosfilt(butter(2, 80, btype="high", fs=SR, output="sos"), x)
env = np.convolve(np.abs(hp), np.ones(int(.004*SR))/int(.004*SR), mode="same")
peaks, props = find_peaks(env, height=env.max()*0.18, distance=int(.07*SR))
hits = []
for p in peaks:
    a = max(0, p - int(.008*SR)); b = min(len(hp), p + int(.085*SR))
    seg = hp[a:b].copy()
    if len(seg) < int(.05*SR): continue
    fade = np.ones(len(seg)); n = int(.012*SR); fade[-n:] = np.linspace(1, 0, n); fade[:int(.002*SR)] = np.linspace(0,1,int(.002*SR))
    seg *= fade; seg /= np.abs(seg).max(); hits.append(seg)
print("hits", len(hits))
click = load(os.path.join(ASSETS, "mouse-click-cc0.wav")); click = sosfilt(butter(2, 60, btype="high", fs=SR, output="sos"), click); click /= np.abs(click).max()
offset, total = float(sys.argv[1]), float(sys.argv[2])
ev = json.load(open(os.path.join(HERE, "demo_events.json")))
tr = np.zeros(int(total*SR) + SR)
KEY, SPACE, CLK = 10**(-22/20), 10**(-20/20), 10**(-18/20)
last = -1
for kind, t in ev:
    if kind == "end": continue
    if kind == "click": s = click * CLK * rng.uniform(.85, 1)
    else:
        j = rng.integers(len(hits))
        if j == last: j = (j + 1) % len(hits)
        last = j; s = hits[j] * (SPACE if kind == "space" else KEY) * rng.uniform(.6, 1)
    i = int((t + offset + rng.uniform(0, .004)) * SR); tr[i:i+len(s)] += s
tr = np.clip(tr, -.95, .95)
with wave.open(os.path.join(HERE, "sfx.wav"),"wb") as w:
    w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR); w.writeframes((tr*32767).astype(np.int16).tobytes())
print("peak dBFS", round(20*np.log10(np.abs(tr).max()),1))
