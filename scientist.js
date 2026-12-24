/* =====================================================
   scientist.js — le trône et le scientifique-araignée (vue du renderer)
   Il parcourt une boucle sur le trône : dossier, par-dessus, derrière, puis côté, accoudoirs et assise. La marche entière (corps, genoux, pieds) est
   calculée hors ligne par tools/spider-walk/bake.py, qui garantit que rien ne traverse le trône ni les meubles ;
   ici on ne fait que la rejouer. Si la place ou la taille du trône change, la même valeur doit changer là-bas.
   Chargé après room.js.
   Modèles (CC BY 4.0, allégés) : « Real Scientist Toilet » par skibidi toilet maker, « Antique chair » par Darya-web
   ===================================================== */
(async () => {
  const { clamp } = THREE.MathUtils;
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const phong = (m, color = 0x8a8a8a) => makePhong({ map: m.map, normalMap: m.normalMap, color: m.map ? color : m.color, shininess: 24, specular: 0x1c1814, side: THREE.DoubleSide });

  const gThrone = station(2.72, FLOOR, 2.75, -Math.PI / 2); // devant l'écran du renderer, avec la place de passer derrière
  gThrone.scale.setScalar(1.35);
  let throne, model, walk;
  try {
    const { GLTFLoader } = await import('./lib/GLTFLoader.js');
    const load = async f => (await new GLTFLoader().loadAsync(f)).scene;
    const poses = async f => { const r = await fetch(f); if (!r.ok) throw new Error(f + ' ' + r.status); return new Int16Array(await r.arrayBuffer()); };
    [throne, model, walk] = await Promise.all([load('assets/throne.glb'), load('assets/scientist.glb'), poses('assets/scientist-walk.bin')]);
  } catch (e) { console.error('scientist load failed:', e); return; }
  let seat; throne.traverse(o => { if (o.isMesh) seat = o; });
  seat.material = phong(seat.material, 0x9a9a9a);
  gThrone.add(seat);
  addHit(gThrone, 'renderer', 1.3, 2.2, 1.2, 0, 1.1, 0); // il masque l'écran : cliquer dessus ouvre aussi la fiche
  const throneLight = new THREE.PointLight(0xffd8a8, 9, 5);
  throneLight.position.set(1.5, 1.4, 2.9); scene.add(throneLight);

  // Tout ce qui suit est exprimé dans le repère du trône ; K = taille du scientifique
  const K = 0.228 / 1.35, LEG = 1.2; // LEG : pattes allongées
  const spider = new THREE.Group(); spider.scale.setScalar(K); spider.visible = false; gThrone.add(spider);
  const part = {};
  ['body', 'head', 'clawL', 'clawR'].forEach(n => {
    part[n] = model.getObjectByName(n);
    part[n].traverse(o => { if (o.isMesh) o.material = phong(o.material, n === 'head' ? 0x70706c : 0x8a8a8a); });
  });
  // Tourne une pièce autour d'un point plutôt que de l'origine
  const pivot = (n, x, y, z) => {
    const g = new THREE.Group(); g.position.set(x, y, z);
    part[n].position.set(-x, -y, -z); g.add(part[n]); spider.add(g); return g;
  };
  spider.add(part.body);
  const head = pivot('head', 0, 2.3, -0.5), clawL = pivot('clawL', -1.4, 2.1, -0.9), clawR = pivot('clawR', 1.4, 2.1, -0.9);
  clawL.scale.setScalar(0.72); clawR.scale.setScalar(0.72);

  // ── PATTES : cuisse et lame, instanciées huit fois ───
  const HIP = V(1.14, 1.9, -1.25), KNEE = V(2.62, 1.95, -0.5), TIP = V(2.676, -0.473, -0.206);
  // Ramène un segment le long de +x, articulation à l'origine
  const segment = (name, from, to, side) => {
    const mesh = model.getObjectByName(name), geo = (mesh.isMesh ? mesh : mesh.children[0]).geometry.clone();
    const x = to.clone().sub(from).normalize(), y = side.clone().addScaledVector(x, -side.dot(x)).normalize(), z = x.clone().cross(y);
    geo.translate(-from.x, -from.y, -from.z).applyMatrix4(new THREE.Matrix4().makeBasis(x, y, z).transpose());
    const inst = new THREE.InstancedMesh(geo, phong((mesh.isMesh ? mesh : mesh.children[0]).material), 8);
    inst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    inst.frustumCulled = false; inst.visible = false; gThrone.add(inst); return inst;
  };
  const upper = segment('legUpper', HIP, KNEE, V(0, 1, 0)), blade = segment('legBlade', KNEE, TIP, V(1, 0, 0));
  // ── MARCHE PRÉCALCULÉE (tools/spider-walk/bake.py) ───
  // Par pose : corps (3), quaternion (4), angle des pinces (2), tête : angle imposé et à quel point (2), puis genou (3) et pied (3) pour chacune des 8 pattes
  const ROW = 59, POSES = walk.length / ROW, LENGTH = 4.62;
  const legs = [1, -1].flatMap(side => [0.2, -0.2, -0.65, -1.05].map(z => ({ side, hip: V(side * 0.95, 1.75, z), foot: V(0, 0, 0) })));
  const now = new Float32Array(ROW);

  // ── ANIMATION ────────────────────────────────────────
  const up = V(0, 0, 0), out = V(0, 0, 0), hip = V(0, 0, 0), knee = V(0, 0, 0), dir = V(0, 0, 0), side = V(0, 0, 0), z = V(0, 0, 0), size = V(K, K, K).multiplyScalar(LEG), basis = new THREE.Matrix4();
  // Un membre de `from` vers `to`, sa face large tournée vers `face`
  const place = (inst, i, from, to, face) => {
    dir.subVectors(to, from).normalize(); side.copy(face).addScaledVector(dir, -face.dot(dir)).normalize();
    basis.makeBasis(dir, side, z.crossVectors(dir, side)).scale(size).setPosition(from); inst.setMatrixAt(i, basis);
  };
  let s = 0, speed = 0, clock = 0, headYaw = 0, headPitch = 0;
  const target = V(0, 0, 0);
  let shown = 0;
  function update(dt) {
    const screen = window.look?.screen ?? 0;
    if (screen !== shown) { if (screen === 1) { s = LENGTH * 0.35; speed = 0.42; clock = 0; } shown = screen; } // entrée en scène : il sort de derrière le trône
    clock += dt;
    // Avance par à-coups, comme une araignée : course, puis arrêt pour observer
    const line = window.talk?.id === 'scientist' ? talk.line : -1; // dialogue.js
    const want = line >= 7 ? 0.85 : (clock % 5.2) < 3.7 ? 0.42 : 0; // « And look at me now! » : il file
    speed += (want - speed) * (1 - Math.exp(-dt * 5)); s = (s + speed * dt) % LENGTH;
    const x = s / LENGTH * POSES, i0 = Math.floor(x) % POSES, a = i0 * ROW, b = (i0 + 1) % POSES * ROW, t = x - Math.floor(x);
    const flip = walk[a + 3] * walk[b + 3] + walk[a + 4] * walk[b + 4] + walk[a + 5] * walk[b + 5] + walk[a + 6] * walk[b + 6] < 0 ? -1 : 1;
    for (let c = 0; c < ROW; c++) now[c] = (walk[a + c] * (1 - t) + walk[b + c] * (c > 2 && c < 7 ? flip : 1) * t) / 8192;

    spider.position.fromArray(now); spider.quaternion.fromArray(now, 3).normalize();
    up.set(0, 1, 0).applyQuaternion(spider.quaternion);
    legs.forEach((leg, i) => {
      hip.copy(leg.hip).multiplyScalar(K).applyQuaternion(spider.quaternion).add(spider.position);
      knee.fromArray(now, 11 + i * 6); leg.foot.fromArray(now, 14 + i * 6);
      out.set(leg.side, 0, 0).applyQuaternion(spider.quaternion);
      place(upper, i, hip, knee, up); place(blade, i, knee, leg.foot, out);
    });
    upper.instanceMatrix.needsUpdate = blade.instanceMatrix.needsUpdate = true;
    // La tête suit le chat s'il est là, sinon le visiteur (dès qu'il lui parle)
    target.copy(line < 2 && api.prey || camera.position); spider.updateMatrixWorld(); spider.worldToLocal(target);
    const yaw = clamp(Math.atan2(target.x, target.z), -1.2, 1.2);
    headYaw += (yaw - headYaw) * (1 - Math.exp(-dt * 6));
    // sur le dossier, il relève le visage vers nous
    const pitch = -clamp(Math.atan2(target.y - 3, Math.hypot(target.x, target.z)), -0.3, 1.05);
    headPitch += (pitch - headPitch) * (1 - Math.exp(-dt * 6));
    const loose = 1 - clamp(now[10], 0, 1); // derrière le dossier, il baisse la tête pour passer
    head.rotation.set(now[9] * (1 - loose) + (headPitch + Math.sin(clock * 2.1) * 0.04) * loose, headYaw * loose, Math.sin(clock * 1.3) * 0.05 * loose, 'YXZ');
    clawL.rotation.set(now[7] + Math.sin(clock * 3.1) * 0.06, 0.15, 0); clawR.rotation.set(now[8] + Math.sin(clock * 3.1 + 1.4) * 0.06, -0.15, 0);
  }
  const api = window.scientist = { prey: null, update, legs, throne: gThrone };
  update(0);
  spider.visible = upper.visible = blade.visible = true;
})();
