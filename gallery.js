// ── GALERIE DES FICHES ───────────────────────────────
// Toutes les images des README, avec légende. Une image pleine taille n'est
// téléchargée que quand on la regarde (et la suivante, d'avance).
(() => {
  const ED = 'https://raw.githubusercontent.com/NourBelghazi/Ray_Tracer/HEAD/media/';
  const RE = 'https://raw.githubusercontent.com/NourBelghazi/normal-mapping-renderer/HEAD/docs/images/';
  const nom = f => f.replace(/\.\w+$/, '');
  const serie = (base, prefixe, liste) => liste.map(([f, texte]) => ({ src: base + f, mini: `assets/shots/${prefixe}-${nom(f)}.jpg`, texte }));

  const GALERIES = {
    postit: serie(ED, 'editor', [
      ['raytracing-render.gif', 'Ray tracing a scene, straight from the editor'],
      ['raymarching.gif', 'Ray marching'],
      ['hdri.gif', 'Moving around inside an HDRI environment'],
      ['raytracing-reflection.jpg', 'Before and after switching a sphere to a mirror finish'],
      ['raytracing-mirror.jpg', 'A mirror placed in the scene'],
      ['raytracing-refraction.jpg', 'Glass with a refractive index of 1.1, then 2.4'],
      ['raytracing-shadows.jpg', 'Hard shadows, then soft shadows from a larger light'],
      ['deferred-gbuffer.jpg', 'Inside the G-buffer: albedo, normals, depth and final image'],
      ['hdri-ibl.jpg', 'Mirror, glossy and matte spheres lit by an HDRI'],
      ['illumination-models.jpg', 'Lambert, Gouraud, Phong and Blinn-Phong'],
      ['materials.jpg', 'Materials on a sphere and on an imported model'],
      ['multi-lights.gif', 'Four dynamic lights'],
      ['npr-cartoon-gooch.jpg', 'Cartoon shading next to Gooch shading'],
      ['depth-of-field.jpg', 'Depth of field'],
      ['bezier-surface.gif', 'Bending a Bézier surface by its control points'],
      ['curve-animation.gif', 'Animating an object along a curve'],
      ['delaunay.jpg', 'Delaunay triangulation'],
      ['texture-uv.jpg', 'A textured plane'],
      ['texture-filtering.jpg', 'Texture filtering and convolution'],
      ['procedural-perlin.jpg', 'Procedural texture made from Perlin noise'],
      ['variant-gold.jpg', 'Gold material variant'],
      ['variant-captured.jpg', 'Variant using a texture captured in the app'],
      ['interface.jpg', 'The editor interface'],
      ['shapes-2d.jpg', '2D primitives'],
      ['sky-sunset.jpg', 'Sunset sky'],
      ['auto-focus.gif', 'The camera focusing on the selected object'],
    ]),
    renderer: serie(RE, 'renderer', [
      ['split.png', 'Without normal mapping on the left, with it on the right'],
      ['before.png', 'Without normal mapping'],
      ['after.png', 'With normal mapping'],
      ['normals.png', 'Normals: geometry on the left, mapped on the right'],
      ['tangents.png', 'Tangents'],
      ['bitangents.png', 'Bitangents'],
      ['uvs.png', 'Texture coordinates'],
    ]),
    pacman: [{ src: 'https://github.com/user-attachments/assets/13968b4c-4309-4f0a-aaf3-c7591eb200aa', texte: 'The Java version, mid-game' }],
    dino: [
      { src: 'https://github.com/user-attachments/assets/747cdd6b-07e7-4066-9a60-b14392414575', mini: 'assets/shots/dino-1.jpg', texte: 'The Java version, one cactus too late' },
      { src: 'assets/dino-preview.png', mini: 'assets/shots/dino-preview.jpg', texte: 'Game over screen' },
    ],
    fieldshift: [{ src: 'assets/fieldshift.jpg', texte: 'Field Shift home page' }],
  };
  // copie locale : la première image du renderer s'affiche tout de suite
  GALERIES.renderer[0].src = 'assets/renderer-split.jpg';

  const el = (tag, cls, texte) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (texte) e.textContent = texte;
    if (tag === 'button') e.type = 'button';
    return e;
  };

  const icone = (cls, label, trait) => {
    const b = el('button', 'shot-btn ' + cls);
    b.setAttribute('aria-label', label);
    b.innerHTML = `<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true"><path d="${trait}"/></svg>`;
    return b;
  };

  for (const [id, images] of Object.entries(GALERIES)) {
    const fiche = document.getElementById('modal-' + id);
    const vue = fiche.querySelector('.card-view');
    const boite = fiche.querySelector('.card-box');
    const plusieurs = images.length > 1;
    let n = -1;

    const scene = el('div', 'shot-stage');
    const img = el('img', 'shot-img');
    const etat = el('span', 'shot-state');
    img.addEventListener('load', () => { scene.classList.remove('is-loading'); etat.textContent = ''; });
    img.addEventListener('error', () => { etat.textContent = 'This image could not be loaded.'; });
    scene.append(img, etat);

    const barre = el('div', 'shot-bar');
    const legende = el('p', 'shot-caption');
    legende.setAttribute('aria-live', 'polite');
    const agrandir = icone('shot-zoom', 'Enlarge image', 'M14 4h6v6M10 20H4v-6M20 4l-7 7M4 20l7-7');
    const basculer = () => agrandir.setAttribute('aria-label', boite.classList.toggle('is-big') ? 'Reduce image' : 'Enlarge image');
    agrandir.addEventListener('click', basculer);
    img.addEventListener('click', basculer);
    barre.append(legende);
    vue.append(scene, barre);

    const minis = [];
    let bande;
    if (plusieurs) {
      const compte = el('span', 'shot-count');
      const avant = icone('shot-prev', 'Previous image', 'M15 4l-8 8 8 8');
      const apres = icone('shot-next', 'Next image', 'M9 4l8 8-8 8');
      avant.addEventListener('click', () => montrer(n - 1));
      apres.addEventListener('click', () => montrer(n + 1));
      barre.append(compte);
      scene.append(avant, apres);
      vue._compte = compte;

      bande = el('div', 'shot-strip');
      images.forEach((im, i) => {
        const b = el('button', 'shot-mini');
        b.setAttribute('aria-label', im.texte);
        const m = el('img');
        m.alt = ''; m.width = 88; m.height = 56;
        b.append(m);
        b.addEventListener('click', () => montrer(i));
        bande.append(b);
        minis.push(b);
      });
      vue.append(bande);
    }
    scene.append(agrandir);

    function montrer(i) {
      n = (i + images.length) % images.length;
      const im = images[n];
      scene.classList.add('is-loading');
      etat.textContent = 'Loading';
      img.src = im.src;
      img.alt = im.texte;
      legende.textContent = im.texte;
      if (!plusieurs) return;
      vue._compte.textContent = `${n + 1} / ${images.length}`;
      minis.forEach((b, k) => b.setAttribute('aria-current', k === n));
      const b = minis[n];
      bande.scrollTo({ left: b.offsetLeft - (bande.clientWidth - b.offsetWidth) / 2, behavior: 'smooth' });
      new Image().src = images[(n + 1) % images.length].src;
    }

    // rien n'est téléchargé tant que la fiche n'a pas été ouverte
    new MutationObserver(() => {
      if (fiche.classList.contains('open')) {
        if (n >= 0) return;
        montrer(0);
        minis.forEach((b, k) => { b.firstChild.src = images[k].mini; });
      }
      else if (boite.classList.contains('is-big')) basculer();
    }).observe(fiche, { attributes: true, attributeFilter: ['class'] });

    if (!plusieurs) continue;
    document.addEventListener('keydown', e => {
      if (!fiche.classList.contains('open')) return;
      if (e.key === 'ArrowLeft') { e.preventDefault(); montrer(n - 1); }
      if (e.key === 'ArrowRight') { e.preventDefault(); montrer(n + 1); }
    });
    let x0 = null;
    scene.addEventListener('touchstart', e => { x0 = e.touches.length === 1 ? e.touches[0].clientX : null; }, { passive: true });
    scene.addEventListener('touchend', e => {
      if (x0 === null) return;
      const dx = e.changedTouches[0].clientX - x0;
      x0 = null;
      if (Math.abs(dx) > 40) montrer(n + (dx < 0 ? 1 : -1));
    });
  }
})();
