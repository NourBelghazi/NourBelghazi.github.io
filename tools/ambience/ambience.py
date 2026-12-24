"""Musique de fond de la pièce -> assets/ambience.mp3, à partir d'un morceau.
    python ambience.py morceau.mp3 [sortie.mp3]   (numpy, ffmpeg dans le PATH)
Retire le silence et le fondu de fin, enchaîne la fin sur le début, et ajoute 1 s de reprise de chaque côté :
main.js boucle entre 1 s et 1 s + la durée affichée (AMBIENCE.length)."""
import subprocess, sys
from pathlib import Path
import numpy as np
SR, FADE, NIVEAU = 44100, 8, .06 # durée de l'enchaînement (s) ; niveau moyen final

raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', sys.argv[1], '-ac', '2', '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True, check=True).stdout
x = np.frombuffer(raw, '<f4').reshape(-1, 2).T.astype(float)

# fin utile : dernière seconde à moins de 6 dB du niveau moyen
s = x.shape[1] // SR
db = 10 * np.log10((x[:, :s * SR] ** 2).mean(0).reshape(s, SR).mean(1) + 1e-12)
fin = np.nonzero(db > np.median(db) - 6)[0][-1] + 1

LOOP = int(fin - FADE); N, F = LOOP * SR, FADE * SR
y = x[:, :N].copy(); a = np.linspace(0, np.pi / 2, F)
y[:, :F] = y[:, :F] * np.sin(a) + x[:, N:N + F] * np.cos(a) # la fin continue sous le début
y *= NIVEAU / y.std()
assert abs(y).max() < .98, 'baisser NIVEAU'
y = np.concatenate([y[:, -SR:], y, y[:, :SR]], 1)
out = sys.argv[2] if len(sys.argv) > 2 else str(Path(__file__).parents[2] / 'assets' / 'ambience.mp3')
subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '2', '-i', '-', '-b:a', '112k', out], input=y.T.astype('<f4').tobytes(), check=True)
print('AMBIENCE.length =', LOOP)
