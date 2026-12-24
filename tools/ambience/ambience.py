"""Ambiance de la pièce -> assets/ambience.mp3 : pluie, nappes et piano électrique, entièrement synthétisés (aucun droit d'auteur).
    python ambience.py [mix|pluie|piano] [sortie.mp3]   (numpy, soundfile, ffmpeg dans le PATH)
La boucle dure LOOP secondes et tout y est circulaire ; le fichier ajoute 2 s de reprise, main.js boucle entre 1 s et 1 s + LOOP."""
import subprocess, sys
from pathlib import Path
import numpy as np
SR, LOOP = 44100, 64; N = SR * LOOP; rng = np.random.default_rng(7); hz = lambda m: 440 * 2 ** ((m - 69) / 12)

def shape(x, gain): return np.fft.irfft(np.fft.rfft(x) * gain(np.fft.rfftfreq(N, 1 / SR)), N) # filtre circulaire : pas de couture
low = lambda fc, n=2: lambda f: 1 / np.sqrt(1 + (f / fc) ** (2 * n))
def put(buf, x, t): np.add.at(buf, (int(t * SR) + np.arange(len(x))) % N, x)

def rain():
    out = []
    for _ in range(2):
        hiss = shape(rng.standard_normal(N), lambda f: low(1100, 1)(f) * (f / (f + 180)) * low(5000)(f)); hiss /= hiss.std()
        t = np.arange(N) / N * 2 * np.pi; hiss *= 1 + .18 * np.sin(3 * t + rng.random() * 6) + .1 * np.sin(7 * t + rng.random() * 6)
        drops = np.zeros(N)
        for _ in range(LOOP * 9): # gouttes feutrées
            d = np.arange(int(.05 * SR)) / SR; put(drops, np.sin(2 * np.pi * rng.uniform(500, 1500) * d) * np.exp(-d / .008) * np.minimum(d / .002, 1) * rng.uniform(.1, 1) ** 2, rng.random() * LOOP)
        out.append(hiss * .5 + drops * 1.1)
    return np.array(out)

CHORDS = [[41, 57, 60, 64, 67], [40, 55, 59, 62, 67], [38, 57, 60, 65, 69], [43, 55, 59, 64, 69], [41, 57, 60, 64, 69], [40, 56, 62, 64, 71], [45, 55, 60, 64, 67], [43, 53, 59, 62, 69]]
def music():
    pad, keys = np.zeros((2, N)), np.zeros((2, N)); span = LOOP / len(CHORDS)
    for c, chord in enumerate(CHORDS):
        d = np.arange(int((span + 5) * SR)) / SR; env = np.sin(np.clip(d / 3, 0, 1) * np.pi / 2) ** 2 * np.cos(np.clip((d - span) / 5, 0, 1) * np.pi / 2) ** 2
        for i, m in enumerate(chord):
            for ch in (0, 1):
                f = hz(m) * (1 + (.0015 if ch else -.0015)); put(pad[ch], env * sum(np.sin(2 * np.pi * f * h * d + rng.random() * 6) / h ** 2.2 for h in (1, 2, 3)) * (1.3 if i == 0 else .6), c * span)
        for beat, note in ((.0, 1), (.5, 2), (1.5, 3), (3, 4), (4.5, 2), (5.5, 3)): # arpège lent, un peu irrégulier
            if rng.random() < .25: continue
            f, vel, pan = hz(chord[note] + 12 * (rng.random() < .2)), rng.uniform(.5, 1), rng.uniform(.35, .65); d = np.arange(int(4 * SR)) / SR
            x = np.sin(2 * np.pi * f * d + .7 * vel * np.exp(-d / .5) * np.sin(2 * np.pi * f * d)) * np.exp(-d / 1.3) * np.minimum(d / .012, 1) * np.minimum((4 - d) / .3, 1) * vel
            for ch, g in ((0, 1 - pan), (1, pan)):
                put(keys[ch], x * g, c * span + beat + rng.uniform(0, .05))
                for k in (1, 2, 3): put(keys[1 - ch if k % 2 else ch], x * g * .32 ** k * 1.3, c * span + beat + .42 * k)
    return np.array([shape(p, low(700)) for p in pad]) * .5 + np.array([shape(k, low(1700)) for k in keys]) * 1.5

kind, out = (sys.argv[1:] + ['mix'])[0], Path(sys.argv[2]) if len(sys.argv) > 2 else Path(__file__).parents[2] / 'assets' / 'ambience.mp3'
r, m = rain(), music(); r /= r.std(); m /= m.std()
y = {'mix': m + r * .33, 'pluie': r, 'piano': m}[kind]; y *= .1 / y.std(); y = np.tanh(y)
y = np.concatenate([y[:, -SR:], y, y[:, :SR]], 1) # 1 s de reprise de chaque côté
subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '2', '-i', '-', '-b:a', '96k', str(out)], input=y.T.astype('<f4').tobytes(), check=True)
