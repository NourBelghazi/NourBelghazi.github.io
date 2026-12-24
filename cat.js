/* =====================================================
   cat.js — le chat GitHub
   Saute partout dans la vue courante, fait des emotes ; un clic ouvre le profil GitHub et le calme :
   il va s'asseoir (sur la télé, dans la vue du bureau).
   Face au grand-père, il saute sur son genou et se fait chasser d'un revers de la main.
   Chargé après room.js (réutilise scene, camera, look, giant, hitTargets…)
   Modèle : « Secrete Agent Black Cat Female » par lawlietrecluze (CC BY 4.0)
   ===================================================== */
(async () => {
  const { smoothstep, clamp } = THREE.MathUtils;
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const pick = a => a[Math.random() * a.length | 0];
  LABELS.github = 'MY GITHUB';

  // Une entrée par vue (0 bureau, 1 renderer, 2 tableau, 3 grand-père) : taille, point d'entrée hors champ,
  // perchoirs assez dégagés pour ses bras, siège une fois calmé [x, y, z, orientation], et volumes [min, max] qu'il ne doit pas traverser
  const SCREENS = [
    { size: 0.46, from: [0, -0.9, 1.95],
      spots: [[-0.36, 0.6, 1.2], [0.42, 0.61, 1.22], [1.21, 1.12, 0.63], [-1.05, 0.57, 1.5]], seat: [-1.035, 1.077, 1.058, 0.24], narrowSeat: [-0.36, 0.6, 1.24, 0], // le casque, quand la télé est hors cadre (téléphone)
      solid: [[-2.01, 0.08, 0.1, -0.75, 1.07, 1.3], [0.12, 0.1, 0.89, 0.88, 0.6, 1.47], [-0.72, 0.1, 0.85, 0, 0.56, 1.55], [0.72, 0.1, 0, 2, 1.1, 1.1],
        [0.73, 0.1, 1.28, 1.27, 0.98, 1.82], [1.23, 0.1, 1.08, 1.77, 0.98, 1.62], [-1.14, 0.1, 1.41, -0.96, 0.55, 1.59], [-6, -0.4, -4, 3, 0.12, 1.58]] },
    { size: 1.0, from: [1.2, -2.6, 2.8], spots: [[4.4, 1.23, 2.5], [1.9, -1.49, 4.1]], seat: [4.25, 1.23, 2.75, -Math.PI / 2],
      solid: [[4.12, -0.3, 1.4, 4.7, 1.21, 3.6], [4.15, -0.3, 3.88, 5.35, 0.84, 4.42], [3.95, -0.45, 0.3, 5.65, -0.29, 4.7]] },
    { size: 0.95, from: [0.2, -2.6, 3.9], spots: [[-1.2, -1.49, 4.85], [0.2, -1.49, 4.9], [1.5, -1.49, 4.85], [2.5, -1.49, 4.7]], seat: [0.3, 2.3, 5.36, Math.PI],
      solid: [[-6, -1.5, 5.25, 6, 6, 5.6], [-0.6, 0.2, 4.6, 1.0, 1.8, 5.3]] },
    { size: 1.0, tint: 0x3a3a3a, from: [-0.9, -2.8, 2.6], solid: [] }, // vue très éclairée : pelage assombri,
  ];
  const GRAVITY = 11;

  // ── MODÈLE : le fichier est figé bras en croix, on lui fabrique un squelette ──
  let mesh;
  try {
    const { GLTFLoader } = await import('./lib/GLTFLoader.js');
    (await new GLTFLoader().loadAsync('assets/cat.glb')).scene.traverse(o => { if (o.isMesh) mesh = o; });
  } catch (e) { console.error('cat load failed:', e); return; }

  const geo = mesh.geometry.rotateY(-Math.PI / 2).translate(0, 0.5, 0); // regarde vers +z, pieds en y = 0, hauteur 1
  const B = {}, bones = [];
  const joint = (name, parent, x, y, z = 0) => {
    const b = B[name] = new THREE.Bone();
    b.userData.at = V(x, y, z); b.position.copy(b.userData.at);
    if (parent) { b.position.sub(B[parent].userData.at); B[parent].add(b); }
    b.userData.i = bones.push(b) - 1;
  };
  joint('hips', null, 0, 0.42); joint('chest', 'hips', 0, 0.48); joint('head', 'chest', 0, 0.705);
  [['L', 1], ['R', -1]].forEach(([s, k]) => {
    joint('arm' + s, 'chest', k * 0.1, 0.64); joint('fore' + s, 'arm' + s, k * 0.24, 0.64);
    joint('leg' + s, 'hips', k * 0.045, 0.27); joint('shin' + s, 'leg' + s, k * 0.045, 0.14);
  });
  const pos = geo.attributes.position, skinI = [], skinW = [];
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i), ax = Math.abs(x), s = x > 0 ? 'L' : 'R';
    let w;
    if (y > 0.5 && ax > 0.085 && y < 0.75) {
      // la manche seulement : le gilet juste en dessous ne doit pas suivre le bras
      const arm = smoothstep(ax, 0.085, 0.13) * (ax > 0.15 ? 1 : smoothstep(y, 0.575, 0.605)), fore = smoothstep(ax, 0.2, 0.28);
      w = { chest: 1 - arm, ['arm' + s]: arm * (1 - fore), ['fore' + s]: arm * fore };
    } else if (y > 0.4) {
      const head = smoothstep(y, 0.69, 0.72), chest = smoothstep(y, 0.42, 0.56);
      w = { head, chest: (1 - head) * chest, hips: (1 - head) * (1 - chest) };
    } else {
      // les jambes, sans entraîner l'ourlet de la jupe
      const leg = y < 0.21 ? 1 : Math.hypot(x, z) < 0.09 ? 1 - smoothstep(y, 0.22, 0.29) : 0;
      const shin = 1 - smoothstep(y, 0.1, 0.18);
      w = { hips: 1 - leg, ['leg' + s]: leg * (1 - shin), ['shin' + s]: leg * shin };
    }
    const e = Object.entries(w); while (e.length < 4) e.push(['hips', 0]);
    e.forEach(([n, v]) => { skinI.push(B[n].userData.i); skinW.push(v); });
  }
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinI, 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinW, 4));
  const { map, normalMap } = mesh.material;
  // Légèrement lumineux : un chat noir dans une pièce sombre se perdrait
  const body = new THREE.SkinnedMesh(geo, makePhong({ map, normalMap, color: 0x707070, shininess: 12, specular: 0x0c0a08, emissive: 0x504840, emissiveMap: map }));
  // Liseré chaud sur les contours, comme les objets éclairés de la pièce
  body.material.onBeforeCompile = sh => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <opaque_fragment>',
      `outgoingLight += vec3(0.11, 0.07, 0.04) * pow(1.0 - saturate(dot(normalize(vViewPosition), normal)), 2.5);
      #include <opaque_fragment>`);
  };
  body.castShadow = body.receiveShadow = true;
  body.frustumCulled = false;
  body.add(B.hips); body.updateMatrixWorld(true); body.bind(new THREE.Skeleton(bones));

  // root (position, orientation) > flip (tourne autour du bassin) > corps
  const root = new THREE.Group(), flip = new THREE.Group();
  flip.position.y = 0.42; body.position.y = -0.42;
  flip.add(body); root.add(flip); root.visible = false; scene.add(root);
  const hit = new THREE.Mesh(new THREE.BoxGeometry(0.75, 1.15, 0.6), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }));
  // Le lancer de rayon ignore `visible` : caché, il ne doit pas capter les clics
  hit.raycast = function (...args) { if (root.visible) THREE.Mesh.prototype.raycast.apply(this, args); };
  hit.position.y = 0.55; hit.userData.clickId = 'github'; root.add(hit);

  // Ombre de contact, sur la surface où il se tient
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({
    transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
    map: drawTex(128, 128, (ctx, w) => {
      const g = ctx.createRadialGradient(w / 2, w / 2, 4, w / 2, w / 2, w / 2);
      g.addColorStop(0, 'rgba(0,0,0,0.85)'); g.addColorStop(0.5, 'rgba(0,0,0,0.4)'); g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.clearRect(0, 0, w, w); ctx.fillStyle = g; ctx.fillRect(0, 0, w, w);
    }),
  }));
  shadow.visible = false; scene.add(shadow);

  // ── BULLES ───────────────────────────────────────────
  const bubbleTex = text => drawTex(512, 200, (ctx, w) => {
    ctx.fillStyle = '#f2e6c8'; ctx.strokeStyle = '#1a0e06'; ctx.lineWidth = 12; ctx.lineJoin = 'round';
    ctx.beginPath(); ctx.moveTo(14, 14); ctx.lineTo(w - 14, 14); ctx.lineTo(w - 14, 146); ctx.lineTo(w / 2 + 28, 146);
    ctx.lineTo(w / 2, 188); ctx.lineTo(w / 2 - 28, 146); ctx.lineTo(14, 146); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#1a0e06'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = 'bold 74px "Courier New", monospace'; ctx.fillText(text, w / 2, 84, w - 60);
  });
  const bubbles = Object.fromEntries(['HEY!', 'MY GITHUB', 'CLICK ME!', 'MEOW ♥', '♥ ♥ ♥', 'HI GIANT!', 'MEOOOW!!', '...?!', 'HELL NO!'].map(t => [t, bubbleTex(t)]));
  const bubble = new THREE.Sprite(new THREE.SpriteMaterial({ color: 0xb0b0b0, depthTest: false, transparent: true, fog: false }));
  bubble.center.set(0.5, 0); bubble.renderOrder = 10; bubble.visible = false; scene.add(bubble);
  let bubbleEnd = 0;
  const say = (text, seconds) => { bubble.material.map = bubbles[text]; bubble.material.needsUpdate = true; bubbleEnd = clock + seconds; };

  // ── POSES ────────────────────────────────────────────
  // Bras : [levé (0 = en croix, -1.2 = le long du corps, +1.2 = en l'air), vers l'avant], avant-bras : [levé, vers l'avant]
  const REST = { armL: [-1.15, 0], armR: [-1.15, 0], foreL: [-0.15, 0.2], foreR: [-0.15, 0.2], legL: 0, legR: 0, shinL: 0, shinR: 0,
    chestX: 0, chestY: 0, chestZ: 0, headX: 0, headY: 0, headZ: 0, hipsZ: 0, lift: 0, turn: 0, roll: 0 };
  const pose = structuredClone(REST);
  const s = Math.sin, up = (t, f) => Math.abs(s(t * f));
  const EMOTES = {
    wave: [2.0, t => ({ armR: [0.75, 0.2], foreR: [0.5 + s(t * 14) * 0.5, 0], headZ: 0.18, hipsZ: 0.05, lift: up(t, 7) * 0.03 }), 'HEY!'],
    cheer: [1.8, t => ({ armL: [1.0, 0], armR: [1.0, 0], foreL: [s(t * 16) * 0.3, 0], foreR: [s(t * 16) * 0.3, 0], lift: up(t, 8) * 0.22, legL: -up(t, 8) * 0.3, legR: up(t, 8) * 0.3, headX: -0.12 }), 'CLICK ME!'],
    dance: [2.6, t => ({ armL: [s(t * 9) * 0.8, 0.5], armR: [-s(t * 9) * 0.8, 0.5], foreL: [0.6, 0.4], foreR: [0.6, 0.4], hipsZ: s(t * 9) * 0.16, chestZ: -s(t * 9) * 0.2, headZ: s(t * 9) * 0.22, legL: Math.max(0, s(t * 9)) * -0.5, legR: Math.max(0, -s(t * 9)) * -0.5, shinL: Math.max(0, s(t * 9)) * 0.7, shinR: Math.max(0, -s(t * 9)) * 0.7, lift: up(t, 9) * 0.05 }), 'MY GITHUB'],
    twirl: [1.5, t => ({ armL: [0.1, 0], armR: [0.1, 0], turn: smoothstep(t, 0.1, 1.2) * Math.PI * 4, lift: s(clamp(t / 1.3, 0, 1) * Math.PI) * 0.12, headX: -0.1 })],
    backflip: [1.1, t => ({ armL: [0.9, 0.3], armR: [0.9, 0.3], roll: -smoothstep(t, 0.12, 0.75) * Math.PI * 2, lift: s(clamp((t - 0.08) / 0.75, 0, 1) * Math.PI) * 0.75, shinL: 0.6, shinR: 0.6 })],
    jacks: [1.9, t => { const k = up(t, 8); return { armL: [k * 2 - 1, 0], armR: [k * 2 - 1, 0], legL: 0, legR: 0, lift: k * 0.14, headZ: s(t * 8) * 0.1 }; }, 'CLICK ME!'],
    love: [1.9, t => ({ armL: [0.75, 0.1], armR: [0.75, 0.1], foreL: [0.95, 0], foreR: [0.95, 0], hipsZ: s(t * 5) * 0.12, headZ: s(t * 5) * 0.15 }), '♥ ♥ ♥'],
    scared: [3, t => ({ armL: [-0.3, 1.0], armR: [-0.3, 1.0], foreL: [0.9, 0.7], foreR: [0.9, 0.7], hipsZ: s(t * 45) * 0.02, headX: -0.25, headY: 0.35, headZ: s(t * 40) * 0.04 })],
    freeze: [1.1, t => ({ armL: [-0.7, 0.3], armR: [-0.7, 0.3], foreL: [0.3, 0.3], foreR: [0.3, 0.3], chestX: -0.12, headX: -0.1, headZ: smoothstep(t, 0.3, 0.7) * 0.22 }), '...?!'],
    nope: [0.75, t => ({ armL: [1.1, 0.2], armR: [1.1, 0.2], foreL: [0.3, 0], foreR: [0.3, 0], legL: -0.5, legR: 0.4, lift: s(clamp(t / 0.55, 0, 1) * Math.PI) * 0.4, headX: -0.25, headY: s(t * 38) * 0.35 }), 'HELL NO!'],
    bow: [1.6, t => ({ armL: [-0.6, 0.9], armR: [-0.3, -0.4], foreL: [0, 1.1], chestX: s(clamp(t / 1.4, 0, 1) * Math.PI) * 0.7, headX: s(clamp(t / 1.4, 0, 1) * Math.PI) * 0.25 }), 'MEOW ♥'],
  };
  // Assis au bord, jambes dans le vide, qui se balancent doucement ; turnHead : pour regarder le visiteur
  const SIT_DROP = 0.24;
  const sit = (t, turnHead) => ({
    lift: -SIT_DROP * smoothstep(t, 0, 0.45), legL: -1.5, legR: -1.5,
    shinL: 1.4 + s(t * 1.7) * 0.22, shinR: 1.4 - s(t * 1.7) * 0.22,
    armL: [-1.0, 0.1], armR: [-1.0, 0.1], foreL: [-0.05, 0.3], foreR: [-0.05, 0.3],
    chestX: 0.03 + s(t * 1.4) * 0.02, headX: s(t * 0.6) * 0.05, headY: turnHead + s(t * 0.45) * 0.18, headZ: s(t * 0.8) * 0.09,
  });
  const AIR = { armL: [0.7, 0], armR: [0.7, 0], legL: -0.45, legR: 0.35, shinL: 0.5, shinR: 0.5, headX: -0.1 };

  function applyPose(target, dt) {
    const k = 1 - Math.exp(-dt * 16);
    for (const key in REST) {
      const to = target[key] ?? REST[key];
      if (Array.isArray(to)) to.forEach((v, i) => { pose[key][i] += (v - pose[key][i]) * k; });
      else if (key === 'turn' || key === 'roll' || key === 'lift') pose[key] = to; // trajectoires exactes
      else pose[key] += (to - pose[key]) * k;
    }
    [['L', 1], ['R', -1]].forEach(([side, m]) => {
      const arm = pose['arm' + side], fore = pose['fore' + side];
      B['arm' + side].rotation.set(0, -m * arm[1], m * arm[0]);
      B['fore' + side].rotation.set(0, -m * fore[1], m * fore[0]);
      B['leg' + side].rotation.x = pose['leg' + side]; B['shin' + side].rotation.x = pose['shin' + side];
    });
    B.hips.rotation.z = pose.hipsZ;
    B.chest.rotation.set(pose.chestX, pose.chestY, pose.chestZ);
    B.head.rotation.set(pose.headX, pose.headY, pose.headZ);
    flip.position.y = 0.42 + pose.lift; flip.rotation.set(pose.roll, pose.turn, 0);
  }

  // ── COMPORTEMENT ─────────────────────────────────────
  let seat = null; // siège occupé
  let calm = false; // vrai après un clic, pour le reste de la visite
  let clock = 0, screen = -1, act = null, t = 0, spot = null, heading = 0, lastEmote = '';
  const at = V(0, -50, 0), tmp = V(0, 0, 0), vel = V(0, 0, 0);
  const hide = () => { root.visible = shadow.visible = bubble.visible = false; bubbleEnd = 0; at.set(0, -50, 0); root.position.copy(at); };
  const start = (kind, data = {}) => { act = { kind, ...data }; t = 0; };

  // Saut balistique : même gravité pour tous, la durée découle de la hauteur
  function along(out, from, to, time, v0, k) {
    const x = k * time;
    out.lerpVectors(from, to, k); out.y = from.y + v0 * x - GRAVITY * x * x / 2;
    return out;
  }
  const blocks = SCREENS.map(({ solid }) => solid.map(b => new THREE.Box3(V(...b.slice(0, 3)), V(...b.slice(3)))));
  const self = new THREE.Box3();
  function hop(to, then) {
    const from = at.clone(), { size } = SCREENS[screen], r = size * 0.14;
    let arc;
    // De plus en plus haut, jusqu'à passer au-dessus de tout
    for (let clear = size * 0.35, tries = 0; tries < 9; clear += size * 0.22, tries++) {
      const apex = Math.max(from.y, to.y) + clear;
      const v0 = Math.sqrt(2 * GRAVITY * (apex - from.y)), time = v0 / GRAVITY + Math.sqrt(2 * (apex - to.y) / GRAVITY);
      arc = { v0, time };
      let free = true;
      for (let i = 1; i < 30 && free; i++) {
        along(tmp, from, to, time, v0, i / 30);
        self.min.set(tmp.x - r, tmp.y + size * 0.04, tmp.z - r); self.max.set(tmp.x + r, tmp.y + size, tmp.z + r);
        free = !blocks[screen].some(b => b.intersectsBox(self));
      }
      if (free) break;
    }
    start('hop', { from, to, then, ...arc });
  }
  function emote(name, then) {
    lastEmote = name;
    const [time, , text] = EMOTES[name];
    if (text) say(text, time);
    start('emote', { name, time, then });
  }
  // Perchoirs visibles à l'écran (le cadre est étroit sur téléphone)
  function nextSpot() {
    const all = SCREENS[screen].spots.filter(p => p !== spot);
    const seen = all.filter(p => { tmp.set(...p).project(camera); return Math.abs(tmp.x) < 0.88 && Math.abs(tmp.y) < 0.95; });
    return spot = pick(seen.length ? seen : all);
  }
  const randomEmote = () => emote(pick(Object.keys(EMOTES).filter(n => n !== lastEmote && !['scared', 'freeze', 'nope'].includes(n))), wander);
  function settle() {
    const { seat: wide, narrowSeat } = SCREENS[screen];
    seat = narrowSeat && camera.aspect < 1.2 ? narrowSeat : wide;
    const [x, y, z] = seat;
    hop(V(x, y, z), () => { at.set(x, y, z); start('sit'); });
  }
  function wander() {
    if (calm) { settle(); return; }
    if (Math.random() < 0.3) randomEmote(); else hop(V(...nextSpot()), randomEmote);
  }
  // Vue du renderer : il découvre le scientifique sur le trône et fait demi-tour aussitôt, calme ou pas
  function flee() {
    at.set(1.2, -2.6, 2.4); scientist.prey = at;
    const spot = camera.aspect < 1 ? V(1.5, -1.49, 2.9) : V(1.9, -1.49, 4.1); // en portrait, plus près pour rester dans le cadre
    hop(spot, () => emote('freeze', () => emote('nope', () => {
      say('HELL NO!', 1.2);
      hop(V(0.7, -2.7, 2.1), () => { hide(); scientist.prey = null; start('gone'); });
    })));
  }
  function enter() {
    const { size, from, spots } = SCREENS[screen];
    body.material.color.set(SCREENS[screen].tint ?? 0x707070);
    root.scale.setScalar(size); root.visible = true; spot = null;
    if (screen === 1 && window.scientist) { flee(); return; }
    if (spots) {
      do nextSpot(); while (screen === 0 && spot[0] > 1); // les livres barrent l'accès direct à l'écran
      const to = V(...spot);
      at.set(...from); if (screen === 0) at.x = to.x;
      hop(to, () => { if (calm) settle(); else emote('wave', wander); }); return;
    }
    at.set(...from);
    // Le genou du grand-père : une danse, puis le revers de main
    hop(giant.perch.clone(), () => {
      emote('dance', () => emote('scared', () => {})); say('HI GIANT!', 1.5);
      giant.watch = 1;
      giant.swat(() => {
        if (screen !== 3 || !root.visible) return;
        say('MEOOOW!!', 1.1);
        vel.set(6.6, 5.2, 1.5); start('fly'); // vers la caméra, sans croiser les murs
      });
    });
  }

  window.cat = {
    calm() {
      say('MEOW ♥', 1.8);
      if (calm) return;
      calm = true;
      // En plein saut ou en l'air, il termine d'abord son mouvement ; face au grand-père, le gag suit son cours
      if (screen !== 3 && !(screen === 1 && window.scientist) && act.kind === 'emote' && pose.lift < 0.03) settle();
    },
    update(dt) {
      clock += dt; t += dt;
      if (look.screen !== screen) { // changement de vue : il quitte celle-ci et réapparaît dans la nouvelle
        screen = look.screen; giant.watch = 0; if (window.scientist) scientist.prey = null;
        hide(); start('wait');
      }
      if (act.kind === 'wait') {
        if (t > 0.7 && !document.getElementById('intro-screen') && (screen !== 3 || giant.ready)) enter();
        return;
      }
      if (act.kind === 'gone') return; // chassé : plus de chat ici tant qu'on ne change pas de vue

      let target = REST, squash = 0, ground = at.y;
      const toCam = Math.atan2(camera.position.x - at.x, camera.position.z - at.z);
      let face = toCam;
      if (act.kind === 'hop') {
        const { from, to, time, v0, then } = act, prep = 0.14, land = 0.14;
        const k = clamp((t - prep) / time, 0, 1);
        along(at, from, to, time, v0, k);
        const dir = Math.atan2(to.x - from.x, to.z - from.z);
        if (k < 0.8) face = toCam + clamp(Math.atan2(s(dir - toCam), Math.cos(dir - toCam)), -1, 1);
        if (t < prep) squash = t / prep; else if (k < 1) target = AIR; else squash = s(clamp((t - prep - time) / land, 0, 1) * Math.PI);
        ground = k < 0.5 ? from.y : to.y;
        if (t > prep + time + land) { at.copy(to); then(); }
      } else if (act.kind === 'emote') {
        if (screen === 3 && act.name === 'dance' && giant.windup()) act.then();
        if (act.name === 'freeze') { scientist.throne.getWorldPosition(tmp); face = Math.atan2(tmp.x - at.x, tmp.z - at.z); }
        const [time, fn] = EMOTES[act.name];
        target = fn(t);
        if (t > time) { target = REST; const { then } = act; act.then = () => {}; then(); }
      } else if (act.kind === 'sit') {
        face = seat[3];
        target = sit(t, clamp(Math.atan2(s(toCam - face), Math.cos(toCam - face)), -0.8, 0.8));
      } else if (act.kind === 'fly') {
        vel.y -= GRAVITY * dt; at.addScaledVector(vel, dt);
        target = { ...AIR, armL: [1, 0], armR: [0.3, 0], roll: -t * 11, turn: t * 5 };
        if (t > 1.1) { hide(); giant.watch = 0; start('gone'); return; }
      }
      heading += Math.atan2(s(face - heading), Math.cos(face - heading)) * (1 - Math.exp(-dt * 12));
      applyPose(target, dt);
      const size = SCREENS[screen].size, q = clamp(squash, 0, 1) * 0.22;
      root.position.copy(at); root.rotation.y = heading;
      root.scale.set(size * (1 + q * 0.6), size * (1 - q), size * (1 + q * 0.6));

      hit.position.y = 0.55 + pose.lift;
      const above = at.y - ground + Math.max(0, pose.lift) * size;
      shadow.visible = act.kind !== 'fly' && above < size * 0.8 && above > -0.01 && ground > -2;
      if (shadow.visible) {
        const fade = 1 - above / (size * 0.8);
        shadow.position.set(at.x, ground + 0.006, at.z);
        shadow.scale.setScalar(size * (0.62 - fade * 0.12)); shadow.material.opacity = fade;
      }

      bubble.visible = clock < bubbleEnd;
      if (bubble.visible) {
        const pop = Math.min(1, (bubbleEnd - clock) * 8) * size * 1.15;
        bubble.scale.set(pop, pop * 200 / 512, 1);
        bubble.position.set(at.x, at.y + (1.06 + pose.lift) * size, at.z);
        // garde la bulle dans l'écran : la pointe reste sur le chat
        tmp.copy(bubble.position).project(camera);
        const half = pop / 2 / (at.distanceTo(camera.position) * Math.tan(camera.fov * Math.PI / 360) * camera.aspect);
        const shift = clamp(tmp.x, -0.97 + half, 0.97 - half) - tmp.x;
        bubble.center.x = clamp(0.5 - shift / (2 * half), 0.08, 0.92);
      }
    },
  };
  hitTargets.push(hit);
  start('wait');
})();
