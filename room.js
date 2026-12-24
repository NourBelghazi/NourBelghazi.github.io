/* =====================================================
   room.js — suite de la pièce + rotation de la caméra
   Chargé après main.js (réutilise scene, camera, makeTex, makePhong…)
   ===================================================== */

const FLOOR = -1.5;

// ── MUR DU FOND (derrière la caméra) ─────────────────
pln(12, 9, matWall, 0, 1.5, 5.5, 0, Math.PI);

// Plinthes tout autour de la pièce
const matTrim = makePhong({ color: 0x1a0e06, shininess: 10 });
box(12, 0.22, 0.06, matTrim, 0, -1.39, 5.46);
box(0.06, 0.22, 10, matTrim, -5.96, -1.39, 0.5);
box(0.06, 0.22, 10, matTrim, 5.96, -1.39, 0.5);

// Lumière d'appoint pour la moitié arrière (portée courte : n'atteint pas le bureau)
const rearLight = new THREE.PointLight(0xffc890, 45, 5.5);
rearLight.position.set(0.2, 2.6, 4.4); scene.add(rearLight);

// Tapis
const rugTex = makeTex(512, 256, (ctx, w, h) => {
  ctx.fillStyle = '#6a2418'; ctx.fillRect(0, 0, w, h);
  [[10, '#b08040', 6], [26, '#2a1810', 10], [44, '#b08040', 3]].forEach(([m, c, lw]) => {
    ctx.strokeStyle = c; ctx.lineWidth = lw; ctx.strokeRect(m, m, w - 2 * m, h - 2 * m);
  });
  ctx.lineWidth = 4;
  for (let i = 0; i < 5; i++) {
    const x = 96 + i * 80;
    [[44, '#b08040'], [26, '#2a1810']].forEach(([r, c]) => {
      ctx.strokeStyle = c; ctx.beginPath();
      ctx.moveTo(x, h / 2 - r * 1.4); ctx.lineTo(x + r, h / 2); ctx.lineTo(x, h / 2 + r * 1.4); ctx.lineTo(x - r, h / 2);
      ctx.closePath(); ctx.stroke();
    });
  }
  for (let i = 0; i < 9000; i++) { ctx.fillStyle = `rgba(0,0,0,${rnd(0.05, 0.25)})`; ctx.fillRect(rnd(0, w), rnd(0, h), 1, rnd(1, 4)); }
});
pln(6.4, 2.7, makePhong({ map: rugTex, color: 0xa09080, shininess: 1 }), 0, FLOOR + 0.01, 3.6, -Math.PI / 2);

// ── HELPERS ──────────────────────────────────────────
// Un « poste » est un groupe dont l'avant (+z local) regarde vers le joueur
function station(x, y, z, ry) {
  const g = new THREE.Group();
  g.position.set(x, y, z); g.rotation.y = ry;
  scene.add(g); return g;
}
function addBox(g, w, h, d, mat, x, y, z, rx = 0, ry = 0, rz = 0) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z); m.rotation.set(rx, ry, rz);
  g.add(m); return m;
}
function addPlane(g, w, h, mat, x, y, z) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  m.position.set(x, y, z); g.add(m); return m;
}
// Zone cliquable invisible
function addHit(g, id, w, h, d, x, y, z) {
  const m = addBox(g, w, h, d, new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }), x, y, z);
  m.userData.clickId = id; hitTargets.push(m);
}
function loadTex(url) {
  const t = texLoader.load(url); t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8; return t;
}
function drawTex(w, h, fn) {
  const t = makeTex(w, h, fn); t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8; return t;
}
// Écran / affiche auto-éclairé ; tint compense l'exposition élevée de la scène
const lit = (map, tint) => new THREE.MeshBasicMaterial({ map, color: tint });

const matCase = makePhong({ color: 0x4a4030, shininess: 14 });
const matCaseDark = makePhong({ color: 0x14100c, shininess: 12 });
const matBench = makePhong({ map: woodTex, color: 0x4a2a14, shininess: 8 });

// ── DROITE : REAL-TIME 3D RENDERER ───────────────────
const gRender = station(4.3, 0, 2.5, -Math.PI / 2);
addBox(gRender, 4.4, 0.12, 1.7, matBench, 0, -0.35, -0.5);
[-2.05, 2.05].forEach(x => [-1.2, 0.2].forEach(z => addBox(gRender, 0.12, 1.1, 0.12, matMetal, x, -0.95, z)));
// Moniteur cathodique
addBox(gRender, 2.05, 1.42, 0.5, matCase, 0, 0.52, -0.1);
addBox(gRender, 1.6, 1.1, 0.7, matCase, 0, 0.5, -0.6);
addBox(gRender, 1.84, 1.1, 0.03, matCaseDark, 0, 0.6, 0.155);
addPlane(gRender, 1.74, 0.98, lit(loadTex('assets/renderer-split.jpg'), 0xb0b0b0), 0, 0.6, 0.175);
addBox(gRender, 0.05, 0.05, 0.03, new THREE.MeshBasicMaterial({ color: 0x20ff60 }), 0.85, -0.08, 0.16);
addBox(gRender, 1.0, 0.1, 0.7, matCaseDark, 0, -0.24, -0.15);
// Clavier + souris
addBox(gRender, 1.05, 0.05, 0.34, matCase, -0.1, -0.265, 0.17, 0.08);
for (let r = 0; r < 4; r++) for (let c = 0; c < 13; c++)
  addBox(gRender, 0.062, 0.03, 0.058, matCaseDark, -0.55 + c * 0.075, -0.232 - r * 0.006, 0.06 + r * 0.075, 0.08);
addBox(gRender, 0.13, 0.05, 0.2, matCase, 0.72, -0.265, 0.18);
// Tour PC
addBox(gRender, 0.5, 1.15, 1.1, matCase, 1.65, 0.28, -0.45);
[0.68, 0.5].forEach(y => addBox(gRender, 0.38, 0.12, 0.02, matCaseDark, 1.65, y, 0.11));
for (let i = 0; i < 6; i++) addBox(gRender, 0.36, 0.018, 0.02, matCaseDark, 1.65, 0.2 - i * 0.06, 0.11);
addHit(gRender, 'renderer', 2.2, 1.6, 1.3, 0, 0.52, -0.2);

// ── GAUCHE : FIELD SHIFT ─────────────────────────────
const gField = station(-5.9, 0, 2.4, Math.PI / 2);
// Grand-père assis sur une chaise en bois
// Modèle : « Old Village Grandpa - Stylized Character » par atomizr (CC BY 4.0)
let grandpa = null; // os animés dans look.update
// Ce que cat.js utilise : perch = dessus du genou, watch = 1 pour qu'il regarde le chat, swat = revers de la main
const giant = { ready: false, perch: new THREE.Vector3(), watch: 0, looking: 0, swat() {}, windup: () => false, update() {} };
const SEAT_Y = -0.76, SEAT_Z = 2.15;
// Chaise + personnage agrandis ensemble, pieds au sol ; WALL_GAP laisse passer les câbles derrière
const SIZE = 3, WALL_GAP = 0.6;
const gSeat = new THREE.Group();
gSeat.scale.setScalar(SIZE);
gSeat.position.set(-0.5, FLOOR * (1 - SIZE), WALL_GAP - (SEAT_Z - 0.55) * SIZE);
gField.add(gSeat);
[-0.5, 0.5].forEach(x => {
  addBox(gSeat, 0.09, SEAT_Y - FLOOR, 0.09, matBench, x, (SEAT_Y + FLOOR) / 2, SEAT_Z + 0.16);
  addBox(gSeat, 0.09, 2.2, 0.09, matBench, x, FLOOR + 1.1, SEAT_Z - 0.5);
  addBox(gSeat, 0.05, 0.06, 0.6, matBench, x, FLOOR + 0.3, SEAT_Z - 0.17);
});
addBox(gSeat, 1.12, 0.08, 0.76, matBench, 0, SEAT_Y - 0.04, SEAT_Z - 0.16);
[0.3, 0.62, 0.94, 1.22].forEach(y => addBox(gSeat, 0.95, 0.15, 0.04, matBench, 0, SEAT_Y + y, SEAT_Z - 0.5));
const seatLight = new THREE.PointLight(0xffd8a8, 22, 9);
seatLight.position.set(1.6, 3.6, 5.2); gField.add(seatLight);
addHit(gSeat, 'fieldshift', 1.2, 2.2, 1.15, 0, -0.4, SEAT_Z + 0.05);

(async () => {
  try {
    const { GLTFLoader } = await import('./lib/GLTFLoader.js');
    const model = (await new GLTFLoader().loadAsync('assets/grandpa.glb')).scene;
    const bone = {};
    model.traverse(o => {
      const m = /^mixamorig(.+)_\d+$/.exec(o.name);
      if (m) bone[m[1]] = o;
      if (!o.isMesh) return;
      o.frustumCulled = false; // la pose sort de la boîte d'origine
      // Même type de matériau que la pièce : bien plus rapide que le PBR quand il remplit l'écran
      const { map, normalMap } = o.material;
      o.material = makePhong({ map, normalMap, color: 0x8a8a8a, shininess: 12, specular: 0x181410 });
    });
    const at = b => b.getWorldPosition(new THREE.Vector3());
    model.updateMatrixWorld(true);
    model.scale.setScalar(2.6 / at(bone.HeadTop_End).y); // taille debout, en unités de la pièce
    model.updateMatrixWorld(true);

    // Applique une rotation exprimée dans le repère du modèle (il regarde vers +z)
    const spin = (b, q) => {
      const parent = b.parent.getWorldQuaternion(new THREE.Quaternion());
      const world = b.getWorldQuaternion(new THREE.Quaternion());
      b.quaternion.copy(parent.invert().multiply(q).multiply(world));
      b.updateMatrixWorld(true);
    };
    // Oriente un os pour que son enfant se trouve dans la direction donnée
    const aim = (b, child, x, y, z) => {
      const from = at(child).sub(at(b)).normalize();
      spin(b, new THREE.Quaternion().setFromUnitVectors(from, new THREE.Vector3(x, y, z).normalize()));
    };
    const turnBy = (b, x, y, z, angle) =>
      spin(b, new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(x, y, z).normalize(), angle));

    const ankle = at(bone.LeftFoot).y;
    [['Left', 1], ['Right', -1]].forEach(([side, s]) => {
      const b = n => bone[side + n];
      const toe = at(b('ToeBase')).sub(at(b('Foot')));
      aim(b('UpLeg'), b('Leg'), s * 0.28, -0.08, 1);
      aim(b('Leg'), b('Foot'), s * 0.02, -1, 0.02);
      aim(b('Foot'), b('ToeBase'), toe.x, toe.y, toe.z);
      aim(b('Arm'), b('ForeArm'), s * 0.42, -1, 0.12);
      aim(b('ForeArm'), b('Hand'), s * -0.16, -0.6, 1);
      // Paumes posées sur les cuisses
      const wrist = at(b('Hand')).sub(at(b('ForeArm')));
      turnBy(b('ForeArm'), wrist.x, wrist.y, wrist.z, s * 1.3);
      turnBy(b('Hand'), wrist.x, wrist.y, wrist.z, s * 1.3);
      aim(b('Hand'), b('HandMiddle1'), s * -0.1, -0.22, 1);
    });
    turnBy(bone.Spine, 1, 0, 0, 0.06);
    // Pieds au sol, bassin au-dessus de l'assise
    model.position.set(0, FLOOR + ankle - at(bone.LeftFoot).y, SEAT_Z - 0.2 - at(bone.Hips).z);
    gSeat.add(model);
    gSeat.updateMatrixWorld(true);
    prepareSwat(model, bone, at, aim, turnBy);
    grandpa = [bone.Spine1, bone.Head].map(b => ({ b, rest: b.quaternion.clone() }));
  } catch (e) { console.error('grandpa load failed:', e); }
})();

// Revers de la main droite. Le poignet suit une trajectoire en coordonnées de la pièce, coude près du corps ;
// les poses du bras sont calculées une fois au chargement puis rejouées
function prepareSwat(model, bone, at, aim, turnBy) {
  const [upper, fore, hand] = ['RightArm', 'RightForeArm', 'RightHand'].map(n => bone[n]);
  const finger = bone.RightHandMiddle1, arm = [upper, fore, hand], rest = arm.map(b => b.quaternion.clone());
  const V = (x, y, z) => new THREE.Vector3(x, y, z), up = V(0, 1, 0);
  const knee = at(bone.RightLeg);
  const top = new THREE.Raycaster(V(knee.x - 0.1, 5, knee.z - 0.2), V(0, -1, 0)).intersectObject(model, true)[0];
  giant.perch.copy(top ? top.point : knee.clone().setY(knee.y + 0.5));

  const p = giant.perch, wrist = at(hand), pointing = at(finger).sub(wrist).normalize();
  const palmLocal = V(0, -1, 0).applyQuaternion(hand.getWorldQuaternion(new THREE.Quaternion()).invert()); // paume vers la cuisse au repos
  const lenA = at(upper).distanceTo(at(fore)), lenB = at(fore).distanceTo(wrist);
  // [instant, poignet, direction de la main, paume tournée (0 = vers le bas, 1 = dos de la main en avant)]
  const keys = [
    [1.0, wrist, pointing, 0],
    [1.32, V(p.x - 0.6, p.y + 1.35, p.z + 0.4), V(0.55, 0.8, -0.1), 0.6], // passe au-dessus du chat
    [1.62, V(p.x - 0.68, p.y + 1.45, p.z - 0.35), V(0.2, 0.35, -0.9), 1], // armé devant l'épaule opposée
    [1.8, V(p.x - 0.72, p.y + 1.48, p.z - 0.45), V(0.1, 0.4, -0.9), 1],
    [1.93, V(p.x - 0.55, p.y + 0.68, p.z + 0.02), V(0.8, -0.05, -0.5), 1], // contact
    [2.03, V(p.x - 0.58, p.y + 0.8, p.z + 0.5), V(0.85, 0.1, 0.4), 1],
    [2.18, V(p.x - 0.78, p.y + 1.05, p.z + 0.75), V(0.7, 0.4, 0.55), 1],
    [2.42, V(p.x - 0.8, p.y + 1.05, p.z + 0.75), V(0.75, 0.3, 0.5), 0.9],
    [2.8, V(p.x - 0.68, p.y + 0.6, p.z + 0.55), V(0.95, 0.05, 0.1), 0.2],
    [3.2, wrist, pointing, 0],
  ];
  const START = keys[0][0], CONTACT = keys[4][0], END = keys.at(-1)[0], FPS = 60;
  // Interpolation cubique : vitesse continue d'une étape à l'autre
  const sample = (t, get) => {
    let i = 0; while (i < keys.length - 2 && t > keys[i + 1][0]) i++;
    const slope = n => n === 0 || n === keys.length - 1 ? 0 : (get(keys[n + 1]) - get(keys[n - 1])) / (keys[n + 1][0] - keys[n - 1][0]);
    const h = keys[i + 1][0] - keys[i][0], k = (t - keys[i][0]) / h, k2 = k * k, k3 = k2 * k;
    return (2 * k3 - 3 * k2 + 1) * get(keys[i]) + (k3 - 2 * k2 + k) * h * slope(i) + (3 * k2 - 2 * k3) * get(keys[i + 1]) + (k3 - k2) * h * slope(i + 1);
  };
  const sampleV = (t, n) => V(sample(t, k => k[n].x), sample(t, k => k[n].y), sample(t, k => k[n].z));

  const solve = t => {
    arm.forEach((b, i) => b.quaternion.copy(rest[i])); upper.updateMatrixWorld(true);
    const shoulder = at(upper), dir = sampleV(t, 1).sub(shoulder);
    const d = THREE.MathUtils.clamp(dir.length(), Math.abs(lenA - lenB) * 1.05, (lenA + lenB) * 0.95); dir.normalize();
    const goal = shoulder.clone().addScaledVector(dir, d);
    const cos = (lenA * lenA + d * d - lenB * lenB) / (2 * lenA * d);
    const elbow = V(0.1, -1, 0.45); elbow.addScaledVector(dir, -elbow.dot(dir)).normalize(); // coude vers le bas et l'extérieur
    const u = dir.multiplyScalar(cos).addScaledVector(elbow, Math.sqrt(Math.max(0, 1 - cos * cos)));
    aim(upper, fore, u.x, u.y, u.z);
    const f = goal.sub(at(fore)).normalize(); aim(fore, hand, f.x, f.y, f.z);
    // La torsion se répartit entre l'avant-bras et le poignet
    const h = sampleV(t, 2).normalize(), side = up.clone().cross(h).normalize();
    const palm = V(0, -1, 0).lerp(side, THREE.MathUtils.clamp(sample(t, k => k[3]), 0, 1)); palm.addScaledVector(h, -palm.dot(h)).normalize();
    for (const share of [0.55, 0]) {
      aim(hand, finger, h.x, h.y, h.z);
      const now = palmLocal.clone().applyQuaternion(hand.getWorldQuaternion(new THREE.Quaternion())); now.addScaledVector(h, -now.dot(h)).normalize();
      const roll = Math.atan2(now.clone().cross(palm).dot(h), now.dot(palm));
      if (share) turnBy(fore, f.x, f.y, f.z, roll * share); else turnBy(hand, h.x, h.y, h.z, roll);
    }
    // Départ et arrivée exactement sur la pose de repos
    const mix = THREE.MathUtils.smoothstep(t, START, START + 0.25) * (1 - THREE.MathUtils.smoothstep(t, END - 0.4, END));
    return arm.map((b, i) => rest[i].clone().slerp(b.quaternion, mix));
  };
  const frames = Array.from({ length: Math.round((END - START) * FPS) + 1 }, (_, i) => solve(START + i / FPS));
  arm.forEach((b, i) => b.quaternion.copy(rest[i])); upper.updateMatrixWorld(true);

  let t = Infinity, onHit = null;
  giant.windup = () => t > START + 0.3 && t < CONTACT; // le chat voit venir la main
  giant.swat = fn => { onHit = fn; t = 0; };
  giant.update = dt => {
    giant.looking += (giant.watch - giant.looking) * (1 - Math.exp(-dt * 5));
    if (t > END) return;
    t += dt;
    if (t >= CONTACT && onHit) { const fn = onHit; onHit = null; fn(); }
    const x = THREE.MathUtils.clamp((t - START) * FPS, 0, frames.length - 1), i = Math.min(x | 0, frames.length - 2);
    arm.forEach((o, n) => o.quaternion.slerpQuaternions(frames[i][n], frames[i + 1][n], x - i));
  };
  giant.ready = true;
}

// Bacs de semis
[-2.5, 1.75].forEach(px => {
  addBox(gField, 0.9, 0.35, 0.6, matBench, px, FLOOR + 0.18, 1.1);
  addBox(gField, 0.8, 0.02, 0.5, makePhong({ color: 0x1a0e06 }), px, FLOOR + 0.36, 1.1);
  for (let i = 0; i < 14; i++) {
    const h = rnd(0.25, 0.6);
    const leaf = new THREE.Mesh(new THREE.ConeGeometry(0.045, h, 5), makePhong({ color: i % 3 ? 0x2c5a1c : 0x587a24 }));
    leaf.position.set(px + rnd(-0.34, 0.34), FLOOR + 0.36 + h / 2, 1.1 + rnd(-0.2, 0.2));
    leaf.rotation.set(rnd(-0.25, 0.25), 0, rnd(-0.25, 0.25)); gField.add(leaf);
  }
});

// ── CÂBLES DU PLAFOND : la suite ─────────────────────
// Les câbles de main.js s'arrêtent dans le vide. Les brins de chaque faisceau entrent dans un manchon,
// et une seule gaine par faisceau rejoint un boîtier mural, le même modèle que ceux de la vue de face.
// Extrémités dans le repère du modèle : position, direction de sortie, rayon
const CABLE_ENDS = {
  left: [
    [[0.387, -0.881, 1.317], [0.93, 0.02, 0.37], 0.117], [[-1.055, -1.057, 0.669], [0.94, 0.01, 0.34], 0.109],
    [[0.434, 1.312, -0.875], [0.94, 0.02, 0.33], 0.163], [[-1.482, -0.514, 0.462], [0.91, -0.14, 0.39], 0.119],
    [[1.35, -0.065, -0.916], [0.93, 0.06, 0.38], 0.075], [[-0.99, -1.209, 0.62], [0.99, -0.07, 0.13], 0.05],
    [[-1.401, -0.944, 0.493], [0.93, -0.28, 0.23], 0.05], [[-1.082, -1.216, 0.408], [0.94, 0, 0.35], 0.05],
    [[-1.496, -0.743, 0.223], [0.91, -0.16, 0.37], 0.05],
  ],
  right: [
    [[-14.028, -1.467, 0.237], [-0.91, -0.02, 0.41], 0.117], [[-14.014, -1.143, 0.959], [-0.93, -0.01, 0.37], 0.109],
    [[-14.364, 0.986, 1.037], [-0.84, -0.02, 0.54], 0.163], [[-14.471, 1.378, 0.078], [-0.9, 0.15, 0.41], 0.119],
    [[-12.602, -0.666, -0.364], [-0.9, -0.03, 0.44], 0.075], [[-14.383, -1.05, 0.903], [-0.94, -0.02, -0.34], 0.05],
    [[-13.959, 1.459, 0.029], [-0.71, 0.37, 0.61], 0.05], [[-14.735, -1.123, 0.815], [-0.97, -0.08, -0.23], 0.05],
    [[-14.084, 1.459, -0.084], [-0.9, 0.24, 0.36], 0.05], [[-13.454, -0.989, 1.211], [0.2, 0.02, 0.98], 0.05],
    [[-13.875, 1.626, 0.074], [-0.09, 0.63, 0.77], 0.05], [[-15.639, -0.869, 1.094], [-0.89, 0.03, 0.46], 0.05],
    [[-14.281, 1.439, 0.403], [-0.86, 0.35, 0.36], 0.05],
  ],
};
// Rangées de boîtiers : centre sur le mur (x, y, z), orientation, une gaine par boîtier
const BOX_STEP = 0.34, PIPE_DEPTH = 0.08, PIPE_R = 0.045;
const LEFT = Math.PI / 2, RIGHT = -Math.PI / 2, BACK = Math.PI;
const BOX_ROWS = {
  desk: [-6, 4.1, -1.3, LEFT, 6],
  shoulder: [-6, 4.1, 0.75, LEFT, 3],
  corner: [-6, 4.1, 4.6, LEFT, 3],
  shelf: [-4.3, 4.6, 5.5, BACK, 2],
  shelfFar: [-2.7, 4.6, 5.5, BACK, 2],
  rightA: [6, 4.45, 0.6, RIGHT, 8],
  rightB: [6, 4.45, 3.5, RIGHT, 8],
};
// Boîtiers à découper dans le modèle mural (main.js) : zone x/y, dans son repère
const BOX_SHAPES = [[-118, -96, -52, -12], [38, 56, -27, 12], [101, 119, 20, 60]];
const wallModel = new Promise(resolve => { window.wallModelReady = (geo, mat) => resolve({ geo, mat }); });

// Isole un boîtier et ses boutons, face vers +z, dos en z = 0
function cutBox(geo, [x0, x1, y0, y1]) {
  const pos = geo.attributes.position, idx = geo.index.array, keep = [];
  const inside = i => pos.getX(i) > x0 && pos.getX(i) < x1 && pos.getY(i) > y0 && pos.getY(i) < y1;
  for (let i = 0; i < idx.length; i += 3) {
    if (inside(idx[i]) && inside(idx[i + 1]) && inside(idx[i + 2])) keep.push(idx[i], idx[i + 1], idx[i + 2]);
  }
  const box = new THREE.BufferGeometry();
  for (const name of ['position', 'normal', 'uv']) {
    const a = geo.attributes[name], out = new Float32Array(keep.length * a.itemSize);
    keep.forEach((v, i) => { for (let c = 0; c < a.itemSize; c++) out[i * a.itemSize + c] = a.array[v * a.itemSize + c]; });
    box.setAttribute(name, new THREE.BufferAttribute(out, a.itemSize));
  }
  box.setIndex(keep.map((_, i) => i));
  box.rotateY(Math.PI).scale(0.0162, 0.0162, 0.0162).computeBoundingBox();
  const { min, max } = box.boundingBox;
  box.translate(-(min.x + max.x) / 2, -(min.y + max.y) / 2, -min.z);
  box.userData.half = (max.y - min.y) / 2;
  return box;
}

window.extendCables = async (bundles, material) => {
  const { mergeGeometries } = await import('./lib/BufferGeometryUtils.js');
  const wall = await wallModel;
  let seed = 7; // tirage fixe : même pièce à chaque visite
  const rand = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const V = (x, y, z) => new THREE.Vector3(x, y, z);

  // Géométries regroupées par mur et par matériau : quelques appels de dessin en tout
  const mats = { cable: material, box: wall.mat, metal: makePhong({ color: 0x2c2a26, shininess: 40 }) };
  const parts = {};
  const add = (side, mat, geo) => ((parts[side] ??= {})[mat] ??= []).push(geo);
  const tube = (side, pts, r, detail, sides) =>
    add(side, 'cable', new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, false, 'centripetal'), detail, r, sides));

  // Une rangée renvoie les entrées du haut de ses boîtiers ; un fil relie chaque boîtier au suivant par le bas
  const shapes = BOX_SHAPES.map(zone => cutBox(wall.geo, zone));
  const rows = {};
  Object.entries(BOX_ROWS).forEach(([name, [x, y, z, ry, count]]) => {
    const side = ry === RIGHT ? 'right' : 'left';
    const frame = new THREE.Matrix4().makeRotationY(ry).setPosition(x, y, z);
    const at = (px, py) => V(px, py, PIPE_DEPTH).applyMatrix4(frame);
    const gland = (px, py) => add(side, 'metal', new THREE.CylinderGeometry(0.06, 0.06, 0.09, 8).translate(px, py, PIPE_DEPTH).applyMatrix4(frame));
    const boxes = Array.from({ length: count }, (_, i) => {
      const shape = shapes[Math.floor(rand() * shapes.length)], px = (i - (count - 1) / 2) * BOX_STEP, py = (rand() - 0.5) * 0.12;
      add(side, 'box', shape.clone().translate(px, py, 0).applyMatrix4(frame));
      gland(px, py + shape.userData.half + 0.03);
      return { px, top: py + shape.userData.half, low: py - shape.userData.half };
    });
    boxes.slice(1).forEach((b, i) => {
      const a = boxes[i], x0 = a.px + 0.05, x1 = b.px - 0.05, sag = Math.min(a.low, b.low) - 0.2 - rand() * 0.2;
      tube(side, [at(x0, a.low + 0.02), at(x0, a.low - 0.1), at((x0 + x1) / 2, sag), at(x1, b.low - 0.1), at(x1, b.low + 0.02)], 0.014, 14, 5);
    });
    rows[name] = boxes.map(b => at(b.px, b.top));
  });

  // Arrivée verticale dans un boîtier
  const drop = g => [V(g.x, g.y + 0.4, g.z), V(g.x, g.y + 0.15, g.z), g];
  const pipe = (side, pts) => tube(side, pts, PIPE_R, pts.length * 7, 8);

  // Brins d'un faisceau réunis dans un manchon ; renvoie le départ de la gaine
  const gather = (side, bundle) => {
    const ends = CABLE_ENDS[side].map(([p, d, r]) => ({
      p: bundle.localToWorld(V(...p)), d: V(...d).transformDirection(bundle.matrixWorld), r: r * bundle.scale.x,
    }));
    const mid = V(0, 0, 0), dir = V(side === 'left' ? -1 : 1, 0.1, 0).normalize();
    ends.forEach(e => mid.addScaledVector(e.p, 1 / ends.length));
    const reach = Math.max(...ends.map(e => e.p.clone().sub(mid).dot(dir)));
    const sleeve = mid.addScaledVector(dir, reach + 0.55);
    ends.forEach(({ p, d, r }, i) => {
      const a = i * 2.4, o = V(0, Math.cos(a), Math.sin(a)).multiplyScalar(i ? 0.06 : 0);
      const into = sleeve.clone().add(o);
      const gap = p.distanceTo(into);
      tube(side, [p, p.clone().addScaledVector(d, gap * 0.3), into.clone().addScaledVector(dir, -gap * 0.25), into], r, 14, r > 0.03 ? 6 : 4);
    });
    const collar = new THREE.CylinderGeometry(0.1, 0.14, 0.34, 10)
      .applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), dir));
    add(side, 'metal', collar.translate(sleeve.x, sleeve.y, sleeve.z));
    return [sleeve, sleeve.clone().addScaledVector(dir, 0.45)];
  };

  bundles.forEach(b => b.updateMatrixWorld(true));
  const byDepth = [...bundles].sort((a, b) => a.position.z - b.position.z || a.position.x - b.position.x);

  // Gauche : le long du mur, au-dessus du dossier de la chaise, puis dans le coin
  const slots = ['desk', 'shoulder', 'corner', 'shelf', 'shelfFar'].flatMap(name =>
    rows[name].map((g, i, all) => ({ name, g: name === 'desk' || name === 'shoulder' ? all[all.length - 1 - i] : g })));
  byDepth.forEach((bundle, n) => {
    const start = gather('left', bundle), { name, g } = slots[n];
    if (n < 9) { pipe('left', [...start, V(-5.3, g.y + 0.75, g.z), ...drop(g)]); return; }
    const y = 5.2 + (n - 9) * 0.11;
    const run = [V(-5.3, y, 0.55), V(-5.91, y, 1.4), V(-5.91, y, 2.4), V(-5.91, y, 3.5)];
    if (name !== 'corner') run.push(V(-5.91, y, 4.9), V(-5.4, y, 5.41), V(g.x - 0.4, y, 5.41));
    pipe('left', [...start, ...run, ...drop(g)]);
  });
  // Colliers qui tiennent les gaines au mur
  [1.6, 2.5, 3.4].forEach(z => add('left', 'metal', new THREE.BoxGeometry(0.17, 0.84, 0.06).translate(-5.92, 5.53, z)));

  // Droite : directement dans les deux rangées du haut du mur
  const rightSlots = [...rows.rightA, ...rows.rightB].sort((a, b) => a.z - b.z);
  bundles.map(b => gather('right', b)).sort((a, b) => a[0].z - b[0].z).forEach((start, n) => {
    const g = rightSlots[n];
    pipe('right', [...start, V(5.2, g.y + 0.65, g.z), ...drop(g)]);
  });

  Object.values(parts).forEach(group => Object.entries(group).forEach(([mat, geos]) => {
    scene.add(new THREE.Mesh(mergeGeometries(geos), mats[mat]));
    geos.forEach(g => g.dispose());
  }));
};

// ── DERRIÈRE : BLENDER (tableau noir) ────────────────
const chalkTex = drawTex(1536, 896, (ctx, w, h) => {
  ctx.fillStyle = '#14211b'; ctx.fillRect(0, 0, w, h);
  // Traces de brosse
  for (let i = 0; i < 70; i++) {
    ctx.save(); ctx.translate(rnd(0, w), rnd(0, h)); ctx.rotate(rnd(-0.5, 0.5));
    ctx.fillStyle = `rgba(200,215,205,${rnd(0.004, 0.022)})`;
    ctx.fillRect(-rnd(80, 260), -20, rnd(160, 520), rnd(18, 60)); ctx.restore();
  }
  ctx.textAlign = 'center';
  ctx.fillStyle = '#f0a050'; ctx.font = 'bold 120px "Courier New"'; ctx.fillText('BLENDER', w / 2, 140);
  // Grain de craie : retire de la matière
  for (let i = 0; i < 26000; i++) { ctx.fillStyle = `rgba(20,33,27,${rnd(0.2, 0.7)})`; ctx.fillRect(rnd(0, w), rnd(0, h), rnd(1, 2.4), rnd(1, 2.4)); }
});
const gBlend = station(0.2, 0, 5.42, Math.PI);
addBox(gBlend, 3.7, 2.2, 0.08, matFrame, 0, 1.2, 0);
addPlane(gBlend, 3.5, 2.04, lit(chalkTex, 0x909090), 0, 1.2, 0.045);
addBox(gBlend, 3.5, 0.05, 0.16, matFrame, 0, 0.08, 0.1);
[[-0.9, 0xf0f0e8], [-0.7, 0xd88030], [1.0, 0x80b0c8]].forEach(([x, c]) =>
  addBox(gBlend, 0.13, 0.025, 0.025, makePhong({ color: c }), x, 0.12, 0.12, 0, rnd(-0.3, 0.3)));
addBox(gBlend, 0.28, 0.07, 0.1, matCaseDark, 0.5, 0.14, 0.11);
addHit(gBlend, 'blender', 3.7, 2.2, 0.2, 0, 1.2, 0);
// Œil orange au milieu du tableau, à moitié encastré (« Cartoon Eye » par MushyDay, CC BY 4.0) : il regarde partout et cligne
let blenderEye = null;
// Fabrique la position « paupières fermées » : la peau autour de l'ouverture tourne vers l'avant du globe
function closeLids(geo) {
  const SEAM = -0.22, FAR = 1.9, CY = -0.009, CZ = -0.004, BINS = 40; // SEAM : angle où les paupières se touchent
  const p = geo.attributes.position, n = p.count, angle = i => Math.atan2(p.getY(i) - CY, p.getZ(i) - CZ);
  const bin = x => THREE.MathUtils.clamp(Math.round((x / 0.12 + 1) * BINS / 2), 0, BINS);
  const rims = [new Array(BINS + 1).fill(FAR), new Array(BINS + 1).fill(-FAR)]; // bord haut, bord bas
  for (let i = 0; i < n; i++) {
    const a = angle(i); if (Math.abs(a) > 1.4) continue;
    for (let b = Math.max(0, bin(p.getX(i)) - 1); b <= Math.min(BINS, bin(p.getX(i)) + 1); b++) {
      if (a > SEAM) rims[0][b] = Math.min(rims[0][b], a); else rims[1][b] = Math.max(rims[1][b], a);
    }
  }
  // symétrique, pour que les deux coins ferment pareil
  const even = (list, pick) => list.map((v, b) => pick(v, list[BINS - b]));
  rims[0] = even(rims[0], Math.min); rims[1] = even(rims[1], Math.max);
  const shut = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const x = p.getX(i), y = p.getY(i) - CY, z = p.getZ(i) - CZ, a = angle(i), top = a > SEAM, rim = rims[top ? 0 : 1][bin(x)], end = top ? FAR : -FAR;
    const k = Math.abs(rim) >= FAR ? 0 : THREE.MathUtils.clamp((end - a) / (end - rim), 0, 1);
    const to = a + (SEAM + (top ? -0.1 : 0.04) - rim) * k, r = Math.hypot(y, z) * (1 + 0.13 * k); // passe devant la cornée
    shut.set([x, CY + Math.sin(to) * r, CZ + Math.cos(to) * r], i * 3);
  }
  const closed = geo.clone(); closed.setAttribute('position', new THREE.BufferAttribute(shut, 3)); closed.computeVertexNormals();
  geo.morphAttributes.position = [closed.attributes.position]; geo.morphAttributes.normal = [closed.attributes.normal];
}
import('./lib/GLTFLoader.js').then(({ GLTFLoader }) => new GLTFLoader().loadAsync('assets/eye.glb')).then(({ scene: model }) => {
  const eye = new THREE.Group(), ball = new THREE.Group(), CENTER = new THREE.Vector3(0, -0.009, -0.004);
  ball.position.copy(CENTER); eye.add(ball);
  let lids;
  model.updateMatrixWorld(true);
  const parts = []; model.traverse(o => { if (o.isMesh) parts.push(o); });
  parts.forEach(o => {
    const { map, name } = o.material, geo = o.geometry.clone().applyMatrix4(o.matrixWorld), skin = name.startsWith('Eye_skin');
    if (skin) closeLids(geo); else geo.translate(-CENTER.x, -CENTER.y, -CENTER.z);
    const mat = name.startsWith('Eye.glass')
      ? new THREE.MeshPhongMaterial({ color: 0x000000, specular: 0x665544, shininess: 90, transparent: true, opacity: 0.25, blending: THREE.AdditiveBlending, depthWrite: false })
      : makePhong({ map, color: map ? 0x8a8a8a : 0x4c4a46, shininess: 30, side: THREE.DoubleSide, ...(map && { emissive: 0xffffff, emissiveMap: map, emissiveIntensity: 0.12 }) });
    if (skin) { mat.color.setRGB(1, 1.55, 0.7); mat.emissive.setRGB(1.3, 1.9, 0.8); } // l'éclairage chaud le faisait virer au rouge
    const mesh = new THREE.Mesh(geo, mat); (skin ? eye : ball).add(mesh); if (skin) lids = mesh;
  });
  eye.scale.setScalar(6.9); eye.position.set(0, 1.06, 0.16); gBlend.add(eye);
  addHit(gBlend, 'blender', 1.5, 1.5, 0.7, 0, 1.0, 0.4);

  let yaw = 0, pitch = 0, toYaw = 0, toPitch = 0, hold = 1, wait = 1.5, blink = 1; // blink : 0 → 1 pendant un clignement
  const seen = new THREE.Vector3();
  blenderEye = { lids, ball, update(dt) {
    if ((hold -= dt) <= 0) {
      if (Math.random() < 0.25) { // de temps en temps, il fixe le visiteur
        eye.worldToLocal(seen.copy(camera.position)).sub(CENTER);
        toYaw = Math.atan2(seen.x, seen.z); toPitch = -Math.atan2(seen.y, Math.hypot(seen.x, seen.z)); hold = rnd(1.2, 2.2);
      } else {
        const a = rnd(0, Math.PI * 2), r = rnd(0.55, 1); // n'importe quelle direction, plutôt vers les bords
        toYaw = Math.cos(a) * r * 0.62; toPitch = Math.sin(a) * r * 0.42 + 0.08; hold = rnd(0.45, 1.5);
      }
      if (Math.abs(toYaw - yaw) > 0.7 && blink >= 1 && Math.random() < 0.5) blink = 0; // un grand coup d'œil fait souvent cligner
    }
    const k = 1 - Math.exp(-dt * 16);
    yaw += (toYaw - yaw) * k; pitch += (toPitch - pitch) * k; ball.rotation.set(pitch, yaw, 0, 'YXZ');
    if ((wait -= dt) <= 0) { blink = 0; wait = Math.random() < 0.2 ? 0.34 : rnd(2.4, 6); } // parfois deux fois de suite
    blink = Math.min(1, blink + dt / 0.26);
    lids.morphTargetInfluences[0] = Math.sin(Math.PI * Math.pow(blink, 0.7)); // se ferme vite, se rouvre plus lentement
  } };
}).catch(e => console.error('eye load failed:', e));
// Porte
const matDoor = makePhong({ map: woodTex, color: 0x3a2010, shininess: 8 });
addBox(gBlend, 1.7, 3.5, 0.08, matTrim, -3.6, FLOOR + 1.75, 0);
addBox(gBlend, 1.45, 3.3, 0.1, matDoor, -3.6, FLOOR + 1.65, 0.02);
[0.95, 2.4].forEach(y => addBox(gBlend, 1.05, 1.15, 0.03, matFrame, -3.6, FLOOR + y, 0.08));
const knob = new THREE.Mesh(new THREE.SphereGeometry(0.06, 14, 10), makePhong({ color: 0x9a7430, shininess: 60 }));
knob.position.set(-3.04, FLOOR + 1.65, 0.14); gBlend.add(knob);
// Étagère remplie de boîtes
[0.05, 0.95, 1.85, 2.75].forEach(y => addBox(gBlend, 2.0, 0.06, 0.6, matBench, 3.6, FLOOR + y, 0.3));
[2.6, 4.6].forEach(x => addBox(gBlend, 0.06, 2.85, 0.6, matBench, x, FLOOR + 1.42, 0.3));
const boxCols = [0x5a3a1c, 0x2c3a40, 0x4a2018, 0x3c3c28, 0x20302a, 0x6a5430];
[0.08, 0.98, 1.88].forEach(y => {
  let x = 2.68;
  while (x < 4.3) {
    const w = rnd(0.12, 0.34), h = rnd(0.35, 0.72);
    addBox(gBlend, w, h, 0.42, makePhong({ color: boxCols[Math.random() * boxCols.length | 0] }), x + w / 2, FLOOR + y + h / 2, 0.3);
    x += w + 0.025;
  }
});

Object.assign(LABELS, {
  renderer: 'REAL-TIME 3D RENDERER',
  fieldshift: 'FIELD SHIFT — NASA SPACE APPS',
  blender: 'BLENDER CONTRIBUTIONS',
});

// ═════════════════════════════════════════════════════
// ROTATION — glisser, flèches du clavier ou boutons
// ═════════════════════════════════════════════════════
const look = (() => {
  const QUARTER = Math.PI / 2, DRAG_PX = 6;
  const HOME = camera.position.clone(), FACING = new THREE.Vector3(0.45, HOME.y, 3.0); // léger recul face au grand-père, même hauteur
  const start = new THREE.Euler().setFromQuaternion(camera.quaternion, 'YXZ');
  const canvas = renderer.domElement;
  const hint = document.getElementById('look-hint');
  let yaw = start.y, pitch = start.x, toYaw = yaw, toPitch = pitch;
  let ptr = null, x0 = 0, y0 = 0, px = 0, py = 0;
  const state = { dragging: false, dragged: false, screen: 0 }; // screen : 0 bureau, 1 droite, 2 fond, 3 grand-père

  canvas.style.touchAction = 'none'; // glisser au doigt sans défiler la page

  canvas.addEventListener('pointerdown', e => {
    if (ptr !== null || _modalOpen || e.button !== 0) return;
    ptr = e.pointerId; state.dragged = false;
    x0 = px = e.clientX; y0 = py = e.clientY;
    canvas.setPointerCapture(ptr);
  });
  canvas.addEventListener('pointermove', e => {
    if (e.pointerId !== ptr) return;
    if (!state.dragging) {
      if (Math.hypot(e.clientX - x0, e.clientY - y0) < DRAG_PX) return;
      state.dragging = state.dragged = true;
      lblEl.classList.remove('visible');
      document.body.style.cursor = 'grabbing';
      hint.classList.add('done');
    }
    const k = 1.8 / window.innerHeight;
    toYaw += (e.clientX - px) * k;
    toPitch = THREE.MathUtils.clamp(toPitch + (e.clientY - py) * k, -0.75, 0.6);
    px = e.clientX; py = e.clientY;
  });
  const end = e => {
    if (e.pointerId !== ptr) return;
    ptr = null;
    if (state.dragging) { state.dragging = false; hoverID = null; document.body.style.cursor = 'crosshair'; }
  };
  canvas.addEventListener('pointerup', end);
  canvas.addEventListener('pointercancel', end);

  // dir = +1 vers la droite, -1 vers la gauche ; s'aligne sur le mur suivant
  function turn(dir) {
    if (_modalOpen) return;
    const side = Math.round((start.y - toYaw) / QUARTER) + dir;
    const front = side % 4 === 0; // la vue de départ garde son cadrage d'origine
    toYaw = (front ? start.y : 0) - side * QUARTER;
    if (Math.abs(side % 4) === 2 && camera.aspect < 1) toYaw += 0.18; // téléphone : recentre le tableau noir
    if (((side % 4) + 4) % 4 === 1 && camera.aspect < 1) toYaw -= 0.11; // … et le trône
    const grandpaWall = ((side % 4) + 4) % 4 === 3;
    toPitch = front ? start.x : grandpaWall ? 0.27 : -0.06; // lève les yeux vers le grand-père
    hint.classList.add('done');
    lblEl.classList.remove('visible');
  }
  document.querySelectorAll('[data-turn]').forEach(b => b.addEventListener('click', e => {
    e.stopPropagation(); // sinon le clic traverse vers la scène 3D
    turn(+b.dataset.turn);
  }));
  document.addEventListener('keydown', e => {
    if (e.repeat || document.getElementById('intro-screen')) return;
    if (e.key === 'ArrowLeft') turn(-1);
    else if (e.key === 'ArrowRight') turn(1);
  });

  let last = performance.now();
  state.update = () => {
    const now = performance.now(), dt = Math.min((now - last) / 1000, 0.1); last = now;
    const k = 1 - Math.exp(-dt * (state.dragging ? 22 : 7)); // indépendant du framerate
    yaw += (toYaw - yaw) * k; pitch += (toPitch - pitch) * k;
    camera.rotation.set(pitch, yaw, start.z, 'YXZ');
    const away = THREE.MathUtils.smoothstep(Math.sin(yaw), 0.1, 1);
    camera.position.lerpVectors(HOME, FACING, away);
    state.screen = ((Math.round((start.y - toYaw) / QUARTER) % 4) + 4) % 4;
    giant.update(dt);
    if (!_modalOpen) blenderEye?.update(dt);
    if (!_modalOpen) window.cat?.update(dt); // cat.js
    if (!_modalOpen && state.screen !== 3) window.scientist?.update(dt); // scientist.js
    if (grandpa) { // respiration et petits mouvements de tête
      const s = now / 1000, [chest, head] = grandpa;
      chest.b.quaternion.copy(chest.rest); chest.b.rotateX(Math.sin(s * 1.5) * 0.012);
      head.b.quaternion.copy(head.rest);
      head.b.rotateY((Math.sin(s * 0.31) * 0.14 + Math.sin(s * 0.83) * 0.05) * (1 - giant.looking) - giant.looking * 0.4);
      head.b.rotateX(Math.sin(s * 0.47) * 0.04 + 0.3 + giant.looking * 0.2);
    }
  };
  return state;
})();
window.look = look; // lu par main.js
