"""Calcule la marche du scientifique-araignée sur le trône, sans aucune interpénétration -> assets/scientist-walk.bin
À relancer si le trône, sa position (STATION), sa taille (SCALE) ou celle du scientifique (WORLD_K) change :
    python tools/spider-walk/bake.py      (numpy + scipy)
Tout est dans le repère local du trône. SDF = distance signée au trône et aux meubles voisins (négative dedans).
"""
import json, struct, sys, time
from pathlib import Path
import numpy as np
from scipy.interpolate import CubicSpline
from scipy.ndimage import distance_transform_edt, gaussian_filter1d, label, map_coordinates
from scipy.spatial import cKDTree

ROOT = Path(__file__).resolve().parents[2]
STATION, SCALE, WORLD_K = np.array([2.72, -1.5, 2.75]), 1.35, 0.228   # à garder identiques dans scientist.js
K = WORLD_K / SCALE
LEG = 1.2                                 # pattes allongées, comme dans scientist.js
M = 900                                   # poses par tour
SWING, SINK = 0.42, -0.25
t0 = time.time()
log = lambda *a: print(f'[{time.time() - t0:5.1f}s]', *a, flush=True)
unit = lambda v: v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)
smoothstep = lambda x: x * x * (3 - 2 * x)

def glb(name):
    d = (ROOT / 'assets' / name).read_bytes(); n = struct.unpack('<I', d[12:16])[0]; j = json.loads(d[20:20 + n]); blob = d[28 + n:]
    def acc(i, w, t):
        a = j['accessors'][i]; v = j['bufferViews'][a['bufferView']]; o = v.get('byteOffset', 0) + a.get('byteOffset', 0); st = v.get('byteStride') or w * np.dtype(t).itemsize
        return np.ndarray((a['count'], w), t, blob, o, (st, np.dtype(t).itemsize)).copy()
    out = {}
    for node in j['nodes']:
        ps, fs, base = [], [], 0
        for p in j['meshes'][node['mesh']]['primitives']:
            v = acc(p['attributes']['POSITION'], 3, '<f4').astype(float); f = acc(p['indices'], 1, '<u2').reshape(-1, 3).astype(int)
            ps.append(v); fs.append(f + base); base += len(v)
        out[node['name']] = (np.concatenate(ps), np.concatenate(fs))
    return out

# ── Volume : trône + meubles ─────────────────────────────
V, F = glb('throne.glb')['chair']
rng = np.random.default_rng(1)
tri = V[F]; area = np.linalg.norm(np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0]), axis=1) / 2
cnt = np.maximum(1, np.ceil(area / 0.005 ** 2 * 1.5)).astype(int); idx = np.repeat(np.arange(len(F)), cnt)
r1, r2 = np.sqrt(rng.random(len(idx))), rng.random(len(idx))
cloud = np.concatenate([V, tri[idx, 0] * (1 - r1)[:, None] + tri[idx, 1] * (r1 * (1 - r2))[:, None] + tri[idx, 2] * (r1 * r2)[:, None]])
H = 0.014; LO, HI = np.array([-1.5, -0.1, -1.5]), np.array([1.5, 3.3, 1.35])
dims = np.ceil((HI - LO) / H).astype(int) + 1
solid = np.zeros(dims, bool); solid[tuple(np.round((cloud - LO) / H).astype(int).T)] = True
coarse = distance_transform_edt(~solid) * H
near = coarse < 0.06
centers = np.argwhere(near) * H + LO
dist = coarse.copy(); dist[near] = cKDTree(cloud).query(centers, workers=-1)[0]
free = dist > H * 0.87
lab, _ = label(free); inside = free & (lab != lab[-1, -1, -1])
inside |= (~free) & (distance_transform_edt(~inside) * H < H * 0.9)
log('trône :', len(cloud), 'points, volume plein', round(inside.mean() * 100, 2), '%')
# Meubles autour (boîtes, coordonnées monde : min puis max)
BOXES = np.array([[-2.95, .015, -.55, 2.95, .145, 1.55], [-2.951, -.5, 1.53, 2.951, .04, 1.625], [2.2, 1.19, .6, 2.86, 1.8, 1.16], [3.95, -.41, .3, 5.65, -.29, 4.7],
                  [4.12, -.19, 1.475, 4.65, 1.23, 3.525], [4.1, -.29, 2, 4.8, -.19, 3], [3.96, -.31, 1.875, 4.3, -.21, 2.925], [4.02, -.29, 3.155, 4.22, -.24, 3.285], [4.18, -.295, 3.9, 5.3, .855, 4.4],
                  [-9, -9, -9, 9, -1.49, 9]])
to_local = lambda p: np.stack([(p[..., 2] - STATION[2]), (p[..., 1] - STATION[1]), -(p[..., 0] - STATION[0])], -1) / SCALE   # trône tourné de -90°
sdf = np.where(inside, -dist, dist)
G = np.stack(np.meshgrid(*[np.arange(n) * H + LO[i] for i, n in enumerate(dims)], indexing='ij'), -1).astype(np.float32)
throne_sdf = sdf.copy()
for b in BOXES:
    a, c = to_local(b[:3]), to_local(b[3:]); lo, hi = np.minimum(a, c), np.maximum(a, c)
    q = np.abs(G - ((lo + hi) / 2).astype(np.float32)) - ((hi - lo) / 2).astype(np.float32)
    sdf = np.minimum(sdf, np.linalg.norm(np.maximum(q, 0), axis=-1) + np.minimum(q.max(-1), 0))
del G
grads = np.gradient(sdf, H)
def look(field, p): return map_coordinates(field, ((p - LO) / H).reshape(-1, 3).T, order=1, mode='nearest').reshape(p.shape[:-1])
phi = lambda p: look(sdf, p)
grad = lambda p: unit(np.stack([look(g, p) for g in grads], -1))
log('distance signée prête', dims)

# ── Trajet du corps ──────────────────────────────────────
# Points de passage approximatifs, ramenés ensuite sur la surface : dossier, par-dessus, derrière, côté droit, accoudoir, assise, accoudoir
ROUTE = np.array([[-.3, 1.5, -.05], [-.1, 1.8, -.08], [0, 2.1, -.1], [.02, 2.38, -.32], [.05, 2.1, -.6], [.12, 1.75, -.62], [.38, 1.5, -.62], [.72, 1.5, -.35],
                  [.5, 1.5, 0], [.55, 1.2, .12], [.48, 1.15, .32], [.2, 1.0, .32], [-.2, 1.0, .32], [-.48, 1.15, .32], [-.55, 1.2, .12]])
soft = gaussian_filter1d(gaussian_filter1d(gaussian_filter1d(throne_sdf, 4, axis=0), 4, axis=1), 4, axis=2); soft_g = np.gradient(soft, H)
soft_grad = lambda p: unit(np.stack([look_(g, p) for g in soft_g], -1))
look_ = lambda f, p: map_coordinates(f, ((p - LO) / H).T, order=1, mode='nearest')
c = CubicSpline(np.arange(len(ROUTE) + 1), np.concatenate([ROUTE, ROUTE[:1]]), bc_type='periodic')(np.linspace(0, len(ROUTE), 241)[:-1])
RIDE = 0.09                               # suit la surface à cette hauteur : de part et d'autre d'un dossier mince, les deux faces restent distinctes
for _ in range(60):
    c = c - soft_grad(c) * (look_(soft, c) - RIDE)[:, None] * 0.6; c = gaussian_filter1d(c, 1.2, axis=0, mode='wrap')
track = np.stack([c - soft_grad(c) * RIDE * 0.7, soft_grad(c)], 1)
P, Nrm = gaussian_filter1d(track[:, 0], 2, axis=0, mode='wrap'), gaussian_filter1d(track[:, 1], 5, axis=0, mode='wrap')
loop = lambda a: CubicSpline(np.arange(len(a) + 1), np.concatenate([a, a[:1]]), bc_type='periodic')
sp, sn = loop(P), loop(Nrm); fine = np.linspace(0, len(P), 20001); q = sp(fine)
arc = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(q, axis=0), axis=1))]); LENGTH = arc[-1]
u = np.interp(np.arange(M) / M * LENGTH, arc, fine)
pos, up = sp(u), unit(sn(u))
ahead = sp(u, 1); fwd = unit(ahead - (ahead * up).sum(-1, keepdims=True) * up)
def smooth_frames(fwd, up, sig):   # lisse les axes ensemble puis réorthogonalise
    for _ in range(3):
        fwd, up = gaussian_filter1d(fwd, sig, axis=0, mode='wrap'), gaussian_filter1d(up, sig, axis=0, mode='wrap')
        up = unit(up); fwd = unit(fwd - (fwd * up).sum(-1, keepdims=True) * up)
    return fwd, up
fwd, up = smooth_frames(fwd, up, 20)
R = np.stack([np.cross(up, fwd), up, fwd], -1)            # colonnes = axes du corps
log('derrière le dossier :', round(float((up[:, 2] < -0.5).mean() * 100)), '% du tour')
log('trajet', round(LENGTH, 2), 'rotation max par pose', round(float(np.degrees(np.arccos(np.clip((np.einsum('mij,mij->m', R, np.roll(R, 1, 0)) - 1) / 2, -1, 1)).max())), 2), '°')

parts = glb('scientist.glb')
thin = lambda v, cell: v[np.unique(np.round(v / cell).astype(int), axis=0, return_index=True)[1]]   # un sommet par petite case
def rot(pitch, yaw=0):
    a, b = np.cos(pitch), np.sin(pitch); c, s = np.cos(yaw), np.sin(yaw)
    return np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]]) @ np.array([[1, 0, 0], [0, a, -b], [0, b, a]])
hp = np.array([0, 2.3, -0.5]); hv = thin(parts['head'][0], 0.42) - hp
LOOKS = [(0, 0), (-1, 0), (0.25, 0), (-0.4, 1.2), (-0.4, -1.2)]                # regards possibles à l'exécution
heads = np.concatenate([hv @ rot(p, y).T + hp for p, y in LOOKS]) * K
body = thin(parts['body'][0], 0.2) * K; torso = np.concatenate([body, heads])
front = gaussian_filter1d((up[:, 2] > -0.35).astype(float), 4, mode='wrap') > 0.98                # derrière le dossier la tête se baisse, inutile d'écarter le corps
skip = np.zeros((M, len(torso))); skip[~front, len(body):] = 9
origin = pos + SINK * K * up
def body_pts(o, v, step=1): return o[::step, None] + np.einsum('mij,vj->mvi', R[::step], v)
log('points de contrôle du corps', len(torso)); off = np.zeros((M, 3)); MARGIN = 0.016
for it in range(110):
    p = body_pts(origin + off, torso); d = phi(p) + skip; w = d.argmin(1); worst = d[np.arange(M), w]
    if it % 50 == 0: log('corps, enfoncement max', round(-worst.min(), 3))
    pen = np.maximum(MARGIN - worst, 0)
    g = grad(p[np.arange(M), w]); g = unit(0.6 * g + 0.4 * up * (pen > 0)[:, None])
    off += g * (pen * 0.6)[:, None]
    if it < 95: off = gaussian_filter1d(off, 3, axis=0, mode='wrap') if it % 3 == 0 else off
for _ in range(60):   # dernière passe : toute correction est étalée sur les poses voisines
    p = body_pts(origin + off, torso); d = phi(p) + skip; w = d.argmin(1); worst = d[np.arange(M), w]; pen = np.maximum(MARGIN * 0.6 - worst, 0)
    if pen.max() < 1e-4: break
    push = grad(p[np.arange(M), w]) * pen[:, None]; s = gaussian_filter1d(push, 5, axis=0, mode='wrap'); off += s * min(3, pen.max() / max(np.linalg.norm(s, axis=1).max(), 1e-9))
O = origin + off
log('corps final : distance min', round(float((phi(body_pts(O, torso)) + skip).min()), 4), ' soulevé de', round(float(np.linalg.norm(off, axis=1).max()), 3), 'max')

# ── Chemin continu de moindre coût (cyclique) ────────────
def viterbi(cost, jump, wrap):
    m, n = cost.shape; C = np.concatenate([cost] * 3); best = C[0].copy(); back = np.zeros((3 * m, n), int); shifts = range(-2, 3)
    for i in range(1, 3 * m):
        opts = np.stack([np.roll(best, k) + jump * k * k for k in shifts])
        if not wrap:
            for r, k in enumerate(shifts):
                if k > 0: opts[r, :k] = 1e9
                if k < 0: opts[r, k:] = 1e9
        c = opts.argmin(0); back[i] = (np.arange(n) - np.array(shifts)[c]) % n; best = opts[c, np.arange(n)] + C[i]
    path = np.zeros(3 * m, int); path[-1] = best.argmin()
    for i in range(3 * m - 1, 0, -1): path[i - 1] = back[i, path[i]]
    return path[m:2 * m]

# ── Tête : libre, ou baissée quand la place manque ───────
free_look = (0.012 - phi(body_pts(O, heads))).max(1) <= 0
tight = gaussian_filter1d((np.convolve(np.tile(~free_look, 3).astype(float), np.ones(41), 'same')[M:2 * M] > 0).astype(float), 6, mode='wrap')
nods = np.linspace(-1.2, 1.9, 63); c = np.stack([np.maximum(0.015 - phi(body_pts(O, (hv @ rot(a).T + hp) * K)), 0).max(1) for a in nods], 1)
pth = viterbi(c * 400 + nods ** 2 * 0.1, 0.3, False); nod = gaussian_filter1d(nods[pth], 4, mode='wrap')
log('tête : enfoncement max', round(float(c[np.arange(M), pth].max()), 4), ' libre sur', round(float((tight < 0.05).mean() * 100)), '% du tour')

# ── Pinces : angle qui évite le dossier ──────────────────
angles = np.linspace(-2.9, 1.2, 83); claw = []
for name, sx in (('clawL', -1), ('clawR', 1)):
    pv = np.array([sx * 1.4, 2.1, -0.9]); v = (thin(parts[name][0], 0.25) - pv) * 0.72
    c = np.stack([np.maximum(0.02 - phi(body_pts(O, (v @ (rot(a) @ rot(0, -sx * 0.15)).T + pv) * K)), 0).max(1) for a in angles], 1)
    pth = viterbi(c * 400 + (angles + 1.0) ** 2 * 0.15, 0.3, False); claw.append(gaussian_filter1d(angles[pth], 4, mode='wrap'))
    log(name, 'enfoncement max', round(float(c[np.arange(M), pth].max()), 4))

# ── Pattes ───────────────────────────────────────────────
HIP, KNEE, TIP = np.array([1.14, 1.9, -1.25]), np.array([2.62, 1.95, -0.5]), np.array([2.676, -0.473, -0.206])
A, B = np.linalg.norm(KNEE - HIP) * K * LEG, np.linalg.norm(TIP - KNEE) * K * LEG
def segment(name, a, b, side):            # sommets ramenés le long de +x, comme dans scientist.js
    x = unit(b - a); y = unit(side - side @ x * x); return (parts[name][0] - a) @ np.stack([x, y, np.cross(x, y)], 1) * K * LEG
SEG = segment('legUpper', HIP, KNEE, np.array([0, 1., 0])), segment('legBlade', KNEE, TIP, np.array([1., 0, 0]))
def profile(v, length, n=9):              # épaisseur du membre le long de son axe
    t = np.linspace(0.04, 0.97, n); r = np.hypot(v[:, 1], v[:, 2])
    return t, np.array([r[np.abs(v[:, 0] / length - x) < 0.09].max(initial=0.0) for x in t])
(tu, ru), (tb, rb) = profile(SEG[0], A), profile(SEG[1], B)
log('épaisseurs cuisse', ru.round(3), 'lame', rb.round(3))
STEPS = round(LENGTH / 0.44); PER = M / STEPS
surf = cloud[len(V):][::12]; n_s = grad(surf); ok = (phi(surf + n_s * 0.05) > 0.042) & (np.abs(look(throne_sdf, surf)) < 0.012) & (n_s[:, 1] > -0.45);   # pas en dessous
surf, n_s = surf[ok], n_s[ok]; tree = cKDTree(surf)
log('appuis possibles', len(surf), ' foulées', STEPS)
TH = np.arange(48) * 2 * np.pi / 48
def bones(hip, foot):
    d = foot - hip; L = np.clip(np.linalg.norm(d, axis=-1), (B - A) * 1.02, (A + B) * 0.995)[..., None]
    c = np.clip((A * A + L * L - B * B) / (2 * A * L), -1, 1); return unit(d), L, c * A, np.sqrt(1 - c * c) * A
def knees(hip, foot, upv, out, e=None):
    d, L, along, h = bones(hip, foot); want = upv + 0.8 * out; want = want - (want * d).sum(-1, keepdims=True) * d
    if e is None: e = unit(want)
    dirs = np.cos(TH)[:, None] * e[..., None, :] + np.sin(TH)[:, None] * np.cross(d, e)[..., None, :]
    dev = np.linalg.norm(want, axis=-1)[..., None] - (dirs * want[..., None, :]).sum(-1)     # écart au genou naturel : en haut, vers l'extérieur
    return (hip + d * along)[..., None, :] + h[..., None] * dirs, dev * 0.004
def carried(hip, foot):                   # repère transporté le long du trajet : ne se retourne jamais d'un coup
    d = unit(foot - hip); e = np.zeros_like(d); e[0] = unit(np.cross(d[0], [0.3, 0.5, 0.81]))
    step = lambda v, k: unit(v - v @ d[k] * d[k])
    for k in range(1, M): e[k] = step(e[k - 1], k)
    back = step(e[-1], 0); twist = np.arctan2(np.cross(e[0], back) @ d[0], e[0] @ back); a = (-twist * np.arange(M) / M)[:, None]
    return np.cos(a) * e + np.sin(a) * np.cross(d, e)
def limb_pen(hip, knee, foot):            # enfoncement (épaisseur comprise) le long de la cuisse et de la lame
    a = hip[..., None, :] + (knee - hip)[..., None, :] * tu[:, None]; b = knee[..., None, :] + (foot - knee)[..., None, :] * tb[:, None]
    return np.maximum(np.maximum(ru * 0.9 - phi(a), 0).max(-1), np.maximum(rb * 0.9 - phi(b), 0).max(-1))
LEGS = [(s, hz, fz, fx, 0.5 if (i + side) % 2 else 0.0) for side, s in enumerate((1, -1)) for i, (hz, fz, fx) in enumerate([(0.2, 3.0, 3.0), (-0.2, 1.05, 3.8), (-0.65, -1.2, 3.8), (-1.05, -3.2, 3.0)])]
feet, kneeP, holds_all = [], [], []
for li, (s, hz, fz, fx, phase) in enumerate(LEGS):
    hip = O + np.einsum('mij,j->mi', R, np.array([s * 0.95, 1.75, hz]) * K); out = R[:, :, 0] * s
    holds, options = [], []
    for n in range(STEPS):
        at = lambda x: int(round((n + phase + x) * PER)) % M
        mid = at((1 - SWING) / 2); ks = [at(x) for x in np.linspace(-0.02, 1 - SWING + 0.02, 6)]
        home = O[mid] + R[mid] @ (np.array([s * fx, -0.3, fz]) * K)
        dd, cand = tree.query(home, 2500); dd = dd - dd.min(); f = surf[cand]
        reach = np.stack([np.linalg.norm(f - hip[k], axis=1) for k in ks]); bad = np.maximum(reach - (A + B) * 0.96, 0).max(0) + np.maximum((B - A) * 1.8 - reach, 0).max(0)
        loc = (f - O[mid]) @ R[mid] / K; wrong = np.maximum(1.6 - loc[:, 0] * s, 0) * 0.08
        prior = dd * 0.5 + bad * 30 + wrong + np.maximum(-0.1 - n_s[cand] @ up[mid], 0) * 0.4
        for other in holds_all:           # pas deux pieds au même endroit
            for (o_mid, o_f) in other:
                gap = abs((o_mid - mid + M / 2) % M - M / 2)
                if gap < PER * 0.6: prior = prior + np.maximum(0.11 - np.linalg.norm(f - o_f, axis=1), 0) * 2
        top = np.argsort(prior)[::3][:170]; f, c = f[top], prior[top].copy(); lift = n_s[cand[top]] * 0.006
        kk = np.array(ks); hh = np.broadcast_to(hip[kk][:, None], (len(ks), len(f), 3)); ff = np.broadcast_to(f + lift, hh.shape)
        kn, dev = knees(hh, ff, np.broadcast_to(up[kk][:, None], hh.shape), np.broadcast_to(out[kk][:, None], hh.shape))
        pen = limb_pen(np.broadcast_to(hh[..., None, :], kn.shape), kn, np.broadcast_to(ff[..., None, :], kn.shape))
        c += ((pen * 12 + dev * 2).min(-1)).max(0)
        options.append((mid, f, c))
    # la suite d'appuis la moins chère, enjambées comprises : l'arc entre deux appuis doit passer au-dessus du trône
    w8 = np.linspace(0.1, 0.9, 9); hop = []
    for n in range(STEPS):
        (_, f0, _), (_, f1, _) = options[n], options[(n + 1) % STEPS]; ks = [int(round((n + phase + 1 - SWING + SWING * x) * PER)) % M for x in w8]
        arc_ = f0[:, None, None] + (f1[None] - f0[:, None])[:, :, None] * smoothstep(w8)[:, None] + up[ks] * (np.sin(w8 * np.pi) * 0.17)[:, None]
        far = np.maximum(np.linalg.norm(arc_ - hip[ks], axis=-1) - (A + B) * 0.95, 0)
        close = np.maximum((B - A) * 1.7 - np.linalg.norm(arc_ - hip[ks], axis=-1), 0); cross = np.maximum(0.12 - ((arc_ - hip[ks]) * out[ks]).sum(-1), 0)
        hop.append((np.maximum(0.03 - phi(arc_), 0) * 2 + far + close + cross * 0.4).sum(-1) * 1.5)
    best, back = options[0][2].copy(), []
    for k in range(3 * STEPS):
        t = best[:, None] + hop[k % STEPS]; back.append(t.argmin(0)); best = t.min(0) + options[(k + 1) % STEPS][2]
    b = best.argmin(); order = [b]
    for k in range(3 * STEPS - 1, -1, -1): b = back[k][b]; order.append(b)
    order = order[::-1][STEPS:2 * STEPS]; holds = [(options[n][0], options[n][1][order[n]]) for n in range(STEPS)]
    holds_all.append(holds); hp_ = np.array([h[1] for h in holds])
    # pied à chaque pose : planté, puis lancer au-dessus de la surface
    x = np.arange(M) / PER - phase; n = np.floor(x).astype(int); w = np.clip((x - n - (1 - SWING)) / SWING, 0, 1)
    a, b = hp_[n % STEPS], hp_[(n + 1) % STEPS]; arch = np.sin(w * np.pi)
    foot = a + (b - a) * smoothstep(w)[:, None] + up * (arch * 0.1 * K / 0.13)[:, None]; fly = w > 0
    for it in range(260):
        d = phi(foot); push = np.maximum(arch * 0.05 - d, 0) * fly
        foot = foot + unit(grad(foot) + up * np.where(d < 0, 2.0, 0.3)[:, None]) * push[:, None] * 0.7   # par-dessus l'obstacle, jamais au travers
        if it < 254:
            sm = (np.roll(foot, 1, 0) + 2 * foot + np.roll(foot, -1, 0)) / 4; foot = np.where(fly[:, None], sm, foot)
        v = foot - hip; L = np.linalg.norm(v, axis=1); close = fly & (L < (B - A) * 1.7)      # contourne la hanche par l'extérieur
        foot = np.where(close[:, None], foot + out * (((B - A) * 1.7 - L) * np.minimum(arch * 1.5, 1))[:, None] * 0.6, foot)
        v = foot - hip; L = np.linalg.norm(v, axis=1); foot = np.where((fly & (L > (A + B) * 0.985))[:, None], hip + v / L[:, None] * (A + B) * 0.985, foot)
    # genou : meilleur angle à chaque instant, sans à-coup
    for tries in range(6):
        ref = carried(hip, foot); kn, dev = knees(hip, foot, up, out, ref); pen = limb_pen(np.broadcast_to(hip[:, None], kn.shape), kn, np.broadcast_to(foot[:, None], kn.shape))
        pth = viterbi(pen * 60 + dev * 6, 0.004, True); left = pen[np.arange(M), pth]
        bad = (left > 0.004) & fly
        if tries == 5: break
        if not bad.any(): break
        foot = foot + up * (gaussian_filter1d(bad.astype(float), 2, mode='wrap') * 0.03 * np.minimum(arch * 2, 1))[:, None]   # lève plus haut
    ang = np.unwrap(TH[pth]); turns = round((ang[-1] - ang[0]) / (2 * np.pi)); ramp = np.arange(M) / M * turns * 2 * np.pi
    ang = gaussian_filter1d(ang - ramp, 2.5, mode='wrap') + ramp
    d, L, along, h = bones(hip, foot); foot = hip + d * L
    knee = hip + d * along + h * (np.cos(ang)[:, None] * ref + np.sin(ang)[:, None] * np.cross(d, ref))
    feet.append(foot); kneeP.append(knee)
    log(f'patte {li}: reste {left.max():.3f}, pied planté à {np.abs(phi(foot)[~fly]).max():.3f} de la surface, tours {turns}')

# ── Contrôle sur les vrais sommets ───────────────────────
def limb_mesh(v, a, b, side):
    x = unit(b - a); y = unit(side - (side * x).sum(-1, keepdims=True) * x); return a[:, None] + np.einsum('mij,vj->mvi', np.stack([x, y, np.cross(x, y)], -1), v)
report = {'corps': phi(body_pts(O, parts['body'][0] * K))}
spread = np.mean([np.linalg.norm(f - O, axis=1) for f in feet]) / K; print('  écartement moyen des pieds', round(float(spread), 2))
for li, (s, hz, *_r) in enumerate(LEGS):
    hip = O + np.einsum('mij,j->mi', R, np.array([s * 0.95, 1.75, hz]) * K)
    report[f'cuisse{li}'] = phi(limb_mesh(SEG[0], hip, kneeP[li], up)); report[f'lame{li}'] = phi(limb_mesh(SEG[1], kneeP[li], feet[li], R[:, :, 0] * s))
for k, d in report.items():
    m = d.min(1); print(f'  {k:8s} pire {-m.min() * SCALE * 100:5.1f} cm   poses > 1 cm : {(m < -0.0074).mean() * 100:4.1f} %   pose {m.argmin()}')
for li in range(8):
    for nm, a in (('pied', feet[li]), ('genou', kneeP[li])):
        v = np.linalg.norm(a - np.roll(a, 1, 0), axis=1); print(f'  {nm}{li} saut max {v.max():.3f} poses', [(int(i), round(float(v[i]), 2)) for i in np.argsort(-v)[:4]])
    x = np.arange(M) / PER - LEGS[li][4]; n = np.floor(x).astype(int); pl = (x - n) < 1 - SWING; h = np.array([q[1] for q in holds_all[li]])[n % STEPS]
    g = np.linalg.norm(feet[li] - h, axis=1) * pl; print('     glisse', round(float(g.max()), 3), 'poses', np.flatnonzero(g > 0.01)[:12])
bd = phi(body_pts(O, torso)).min(1); print('  distance corps-trône médiane', np.median(bd).round(3), 'max', bd.max().round(3))
vit = max(np.linalg.norm(np.diff(f, axis=0, append=f[:1]), axis=1).max() for f in feet + kneeP)
print('  déplacement max entre deux poses', round(float(vit), 4))

# ── Sortie : Int16, 59 valeurs : corps 3, quaternion 4, pinces 2, tête baissée 1, tête contrainte 1, puis genou 3 + pied 3 par patte par pose ──────────────────
qs = []
for r in R:   # matrice -> quaternion, signe continu
    w = np.sqrt(max(0, 1 + r[0, 0] + r[1, 1] + r[2, 2])) / 2; x = np.sqrt(max(0, 1 + r[0, 0] - r[1, 1] - r[2, 2])) / 2; y = np.sqrt(max(0, 1 - r[0, 0] + r[1, 1] - r[2, 2])) / 2; z = np.sqrt(max(0, 1 - r[0, 0] - r[1, 1] + r[2, 2])) / 2
    x, y, z = np.copysign(x, r[2, 1] - r[1, 2]), np.copysign(y, r[0, 2] - r[2, 0]), np.copysign(z, r[1, 0] - r[0, 1]); v = np.array([x, y, z, w]); v /= np.linalg.norm(v)
    qs.append(v if not qs or v @ qs[-1] >= 0 else -v)
row = np.concatenate([O, np.array(qs), np.stack(claw, 1), np.stack([nod, tight], 1)] + [np.concatenate([k, f], 1) for k, f in zip(kneeP, feet)], 1)
(ROOT / 'assets' / 'scientist-walk.bin').write_bytes(np.round(row * 8192).astype('<i2').tobytes())
log('écrit', row.shape, 'LENGTH =', round(LENGTH, 3), 'STEPS =', STEPS)
