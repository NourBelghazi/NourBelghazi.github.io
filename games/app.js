// Chargement des applications C++ compilées en WebAssembly (Emscripten lit l'objet Module)
var Module = (() => {
  const loading = document.getElementById('loading');
  const status = document.getElementById('status');
  const progress = document.getElementById('progress');

  function fail(message) {
    loading.classList.remove('hidden');
    progress.remove();
    status.textContent = 'Could not start: ' + message;
  }

  return {
    canvas: document.getElementById('canvas'),
    setStatus(text) {
      const download = /\((\d+(?:\.\d+)?)\/(\d+)\)/.exec(text);
      if (!download) return;
      const [done, total] = [Number(download[1]), Number(download[2])];
      progress.value = done / total;
      // Les petits totaux comptent des étapes, pas des octets
      status.textContent = total > 1e5
        ? `LOADING… ${(done / 1e6).toFixed(1)} / ${(total / 1e6).toFixed(1)} MB` : 'STARTING…';
    },
    onReady() { loading.classList.add('hidden'); },
    onFailure: fail,
    onAbort(reason) { fail(reason || 'unexpected error'); },
  };
})();
