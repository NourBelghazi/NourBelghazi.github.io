/* =====================================================
   dialogue.js — répliques des personnages : voix et sous-titres
   Pour ajouter un personnage : une entrée dans SCRIPTS, ses fichiers assets/voice/<id>-<n>.mp3 (voir tools/voice/),
   puis talk.play('<id>') au bon moment. Les sous-titres défilent même son coupé.
   Chargé après room.js.
   ===================================================== */
window.talk = (() => {
  // [sous-titre, silence avant la réplique (s), durée de secours si la voix n'a pas pu être chargée]
  const SCRIPTS = {
    karl: {
      name: 'KARL', screen: 3, // vue où il parle ; la quitter le fait taire, y revenir relance tout
      lines: [
        ["Get outta here, you little rascal!", 0, 2.5],
        ["Ah, you're finally awake, little man.", 1.1, 2.7],
        ["Been meaning to thank you for that app of yours.", 0.35, 2.9],
        ["Field… Swap? No, Field… Change?", 0.4, 3.2],
        ["Ah, hell, Crop Shift or whatever you call it.", 0.4, 3.1],
        ["Heard you got yourself a Global Nominee award from that NASA Space Apps thing.", 0.8, 5.1],
        ["Now, they might've lied about the moon landing…", 0.7, 3.1],
        ["but they sure as hell got this one right.", 0.35, 2.9],
      ],
    },
    blender: { // l'œil ; une seule prise découpée dans ses pauses, d'où les silences à 0
      name: 'BLENDER', screen: 2, auto: true, // auto : parle dès qu'on arrive sur sa vue
      lines: [
        ["Look, I appreciate all your contributions.", 1.7, 2.9],
        ["I really do.", 0, 1.5],
        ["But man… you gotta slow down a little.", 0, 3.1],
        ["I see you more than I see my own mom at this point.", 0, 2.8],
        ["Go touch some grass.", 0, 1.6],
        ["Real grass.", 0, 1.1],
        ["Don't you dare model it.", 0, 1.5],
        ["That fucking cat's getting on my nerves.", 6, 2.4], // bien après, l'œil baissé vers le chat (room.js)
        ["If only I had hands.", 0, 1.8],
      ],
    },
    scientist: { // même principe ; les deux premières s'adressent au chat, puis il se tourne vers le visiteur (scientist.js)
      name: 'SCIENTIST', screen: 1, auto: true,
      lines: [
        ["Pssst! Pssst! Pssst!", 0.7, 1.6],
        ["Haha! Gotcha, you little!", 0, 2.4],
        ["Oh! Oh my god! It's you!", 0, 2.9],
        ["I've been meaning to thank you.", 0, 1.6],
        ["That real-time 3D renderer of yours?", 0, 2.9],
        ["Oh, you have no idea how much you've helped me.", 0, 3.3],
        ["I was able to simulate every single component of my spider prosthesis before going through with the surgery.", 0, 5.8],
        ["And look at me now!", 0, 1.1],
        ["I'm a spider!", 0, 1],
        ["I'm a fucking spider!", 0, 1.9],
      ],
    },
  };
  const box = document.getElementById('subtitles'), nameEl = box.querySelector('b'), textEl = box.querySelector('span');
  const VOICES = 4; // à augmenter quand un mp3 change, sinon les navigateurs gardent l'ancien
  const STEP = 1 / 40; // pas de l'enveloppe sonore
  const clips = {};
  let screen = 0; // vue précédente
  let now = null; // { id, n, at, started, source, gain }
  const api = { id: null, line: -1, level: 0, play, stop, update, get speaking() { return !!now?.started; } };

  // Décodage sans AudioContext actif : possible avant le premier clic
  async function load(id, n) {
    try {
      const r = await fetch(`assets/voice/${id}-${n + 1}.mp3?v=${VOICES}`); if (!r.ok) throw new Error(r.status);
      const buffer = await new OfflineAudioContext(1, 1, 44100).decodeAudioData(await r.arrayBuffer());
      const data = buffer.getChannelData(0), size = Math.round(buffer.sampleRate * STEP), level = [];
      for (let i = 0; i < data.length; i += size) {
        let sum = 0; const end = Math.min(i + size, data.length);
        for (let k = i; k < end; k++) sum += data[k] * data[k];
        level.push(Math.min(1, Math.sqrt(sum / (end - i)) / 0.2));
      }
      clips[id + n] = { buffer, level };
    } catch (e) { console.warn('voice missing:', id, n + 1, e); }
  }
  Object.entries(SCRIPTS).forEach(([id, s]) => s.lines.forEach((_, n) => load(id, n)));

  const hush = () => { try { now?.source?.stop(); } catch { /* déjà terminé */ } };
  const hide = () => box.classList.remove('on');
  function queue(id, n) { now = { id, n, since: performance.now(), at: performance.now() + SCRIPTS[id].lines[n][1] * 1000, started: false }; }
  function play(id) { if (!SCRIPTS[id] || api.id === id) return; stop(); api.id = id; queue(id, 0); }
  function stop() { hush(); hide(); now = null; api.id = null; api.line = -1; }

  function speak() {
    const { id, n } = now, clip = clips[id + n];
    now.started = true; now.at = performance.now(); api.line = n;
    nameEl.textContent = SCRIPTS[id].name; textEl.textContent = SCRIPTS[id].lines[n][0]; box.classList.add('on');
    if (!clip) return;
    if (!tvAudioCtx) buildTVAudio();
    if (tvAudioCtx.state !== 'running') return;
    now.source = tvAudioCtx.createBufferSource(); now.source.buffer = clip.buffer;
    now.gain = tvAudioCtx.createGain(); now.gain.gain.value = soundOn ? 1 : 0;
    now.source.connect(now.gain).connect(tvAudioCtx.destination); now.source.start();
  }

  function update(dt) {
    let level = 0;
    if (look.screen !== screen) {
      screen = look.screen; stop();
      const id = Object.keys(SCRIPTS).find(k => SCRIPTS[k].auto && SCRIPTS[k].screen === screen); if (id) play(id);
    }
    if (now) {
      const s = SCRIPTS[now.id];
      if (look.screen !== s.screen) stop(); // une fiche ouverte ne le coupe pas
      else {
        const t = (performance.now() - now.at) / 1000;
        if (!now.started) { if (t >= 0) speak(); else if (t > -0.6 || performance.now() - now.since > 500) hide(); }
        else {
          const clip = clips[now.id + now.n];
          if (now.gain) now.gain.gain.value = soundOn ? 1 : 0; // le bouton son agit tout de suite
          level = clip ? clip.level[Math.floor(t / STEP)] ?? 0 : Math.abs(Math.sin(t * 9)) * 0.6;
          if (t > (clip ? clip.buffer.duration : s.lines[now.n][2])) {
            const next = now.n + 1;
            if (next >= s.lines.length) stop();
            else queue(now.id, next);
          }
        }
      }
    }
    setAmbienceQuiet(!!now && (now.started || now.at - performance.now() < 1200));
    api.level += (level - api.level) * (1 - Math.exp(-dt * (level > api.level ? 30 : 16)));
  }
  return api;
})();
