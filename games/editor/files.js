// Ce que l'éditeur demande au navigateur : ouvrir un fichier, télécharger, touches de modification
(() => {
  const chooser = document.getElementById('chooser');
  const samples = document.getElementById('samples');
  const input = document.getElementById('file');
  const SAMPLES = {
    model: { Tree: 'tree/Lowpoly_tree_sample.obj', Dog: 'dog/dog.3ds', Bunny: 'lofi-bunny.ply' },
    image: { Forest: 'forest.jpg', Bricks: 'Texturelabs_Brick_159S.jpg', Spiral: 'plane_spiral.png' },
  };
  const MODEL_TYPES = /\.(obj|fbx|dae|3ds|ply|stl|gltf|glb)$/i;
  let isModel = false;

  function open(path) {
    chooser.close();
    Module.ccall('openChosenFile', null, ['string', 'number'], [path, isModel ? 1 : 0]);
  }

  Module.askForFile = model => {
    isModel = model;
    document.getElementById('chooser-title').textContent = model ? 'Import a 3D model' : 'Import an image';
    // Un modèle peut venir avec ses matériaux et ses textures : tout peut être choisi d'un coup
    input.accept = model ? '' : 'image/*';
    samples.replaceChildren(...Object.entries(SAMPLES[model ? 'model' : 'image']).map(([name, path]) => {
      const button = document.createElement('button');
      button.className = 'choice';
      button.textContent = name;
      button.onclick = () => open('/data/' + path);
      return button;
    }));
    Module.isDialogOpen = true;
    chooser.showModal();
  };
  chooser.addEventListener('close', () => {
    Module.isDialogOpen = false;
    Module.canvas.focus();
  });
  document.getElementById('cancel').onclick = () => chooser.close();

  input.onchange = async () => {
    const files = [...input.files];
    input.value = '';
    if (!files.length) return;
    const folder = '/import' + Date.now();
    Module.FS.mkdir(folder);
    for (const file of files) {
      Module.FS.writeFile(`${folder}/${file.name}`, new Uint8Array(await file.arrayBuffer()));
    }
    const main = files.find(file => MODEL_TYPES.test(file.name)) || files[0];
    open(`${folder}/${main.name}`);
  };

  function save(blob, name) {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 10000);
  }

  Module.downloadFile = path => {
    save(new Blob([Module.FS.readFile(path)]), path.split('/').pop());
    Module.FS.unlink(path);
  };

  // Archive zip sans compression : les PNG sont déjà compressés
  const crcTable = Uint32Array.from({ length: 256 }, (_, n) => {
    for (let k = 0; k < 8; k++) n = n & 1 ? 0xEDB88320 ^ (n >>> 1) : n >>> 1;
    return n;
  });
  const crc32 = data => {
    let crc = ~0;
    for (const byte of data) crc = crcTable[(crc ^ byte) & 255] ^ (crc >>> 8);
    return ~crc >>> 0;
  };
  Module.downloadFolder = folder => {
    const parts = [], directory = [];
    let offset = 0, directorySize = 0;
    const names = Module.FS.readdir(folder).filter(name => !name.startsWith('.'));
    for (const name of names) {
      const data = Module.FS.readFile(`${folder}/${name}`);
      Module.FS.unlink(`${folder}/${name}`);
      const label = new TextEncoder().encode(name);
      // Champs communs aux deux en-têtes : version, options, méthode, heure, date, CRC, tailles, nom
      const common = new DataView(new ArrayBuffer(26));
      common.setUint16(0, 20, true);
      common.setUint16(8, 0x21, true);
      common.setUint32(10, crc32(data), true);
      common.setUint32(14, data.length, true);
      common.setUint32(18, data.length, true);
      common.setUint16(22, label.length, true);
      parts.push(new Uint8Array([0x50, 0x4B, 3, 4]), common.buffer, label, data);
      const tail = new DataView(new ArrayBuffer(14));
      tail.setUint32(10, offset, true);
      directory.push(new Uint8Array([0x50, 0x4B, 1, 2, 20, 0]), common.buffer, tail.buffer, label);
      offset += 30 + label.length + data.length;
      directorySize += 46 + label.length;
    }
    Module.FS.rmdir(folder);
    if (!names.length) return;
    const end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054B50, true);
    end.setUint16(8, names.length, true);
    end.setUint16(10, names.length, true);
    end.setUint32(12, directorySize, true);
    end.setUint32(16, offset, true);
    save(new Blob([...parts, ...directory, end.buffer], { type: 'application/zip' }), folder.split('/').pop() + '.zip');
  };

  // bits : maj, ctrl, alt, super
  Module.modifiers = 0;
  const read = event => {
    Module.modifiers = event.shiftKey | event.ctrlKey << 1 | event.altKey << 2 | event.metaKey << 3;
  };
  for (const type of ['keydown', 'keyup', 'mousemove', 'mousedown']) window.addEventListener(type, read, true);
  window.addEventListener('blur', () => { Module.modifiers = 0; });
  window.addEventListener('contextmenu', event => event.preventDefault());
})();
