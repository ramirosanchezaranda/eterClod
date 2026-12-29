// Aspecto elegido en este dispositivo. Se carga antes de pintar para que no parpadee.
{
  const DEFAULTS = { mode: 'auto', tone: 'puente', accent: 'auto', contrast: 'normal', material: 'glass', code: 13, magnify: true, tips: true };
  const system = matchMedia('(prefers-color-scheme: dark)');
  let prefs = {};
  try {
    prefs = JSON.parse(localStorage.look || '{}') ?? {};
    if (localStorage.theme && !prefs.mode) prefs.mode = localStorage.theme;
  } catch {}
  // Sin elección propia, se respeta lo que pide el sistema.
  const base = () => ({
    ...DEFAULTS,
    ...(matchMedia('(prefers-contrast: more)').matches && { contrast: 'high' }),
    ...(matchMedia('(prefers-reduced-transparency: reduce)').matches && { material: 'solid' }),
  });
  const get = () => ({ ...base(), ...prefs });
  const apply = () => {
    const p = get(), root = document.documentElement;
    root.dataset.theme = p.mode === 'auto' ? (system.matches ? 'dark' : 'light') : p.mode;
    for (const k of ['tone', 'accent', 'contrast', 'material']) root.dataset[k] = p[k];
    root.style.setProperty('--code', Math.min(20, Math.max(10, Number(p.code) || 13)) + 'px');
    dispatchEvent(new Event('look'));
  };
  const save = () => { try { localStorage.look = JSON.stringify(prefs); localStorage.removeItem('theme'); } catch {} apply(); };
  system.addEventListener('change', apply);
  addEventListener('storage', (e) => { if (e.key === 'look') { try { prefs = JSON.parse(e.newValue || '{}'); } catch {} apply(); } });
  window.look = { get, set(k, v) { prefs[k] = v; save(); }, reset() { prefs = {}; save(); } };
  apply();
}

// Chrome avisa una sola vez, y temprano, que la app se puede instalar.
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); window.installer = e; dispatchEvent(new Event('installable')); });
addEventListener('appinstalled', () => { window.installer = null; dispatchEvent(new Event('installable')); });
