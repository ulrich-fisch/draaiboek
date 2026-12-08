// Draaiboek: light / dark mode. The choice is remembered in this browser; the first visit follows the device setting.
// Each page sets the theme in <head> before drawing (no flash); this file adds the switch buttons.
(function () {
  const KEY = 'draaiboek_theme';
  const get = () => (document.documentElement.dataset.theme === 'light' ? 'light' : 'dark');
  const label = () => { const tr = (k, d) => (window.I18N ? I18N.t(k) : d); return get() === 'light' ? tr('theme_dark', 'Dark mode') : tr('theme_light', 'Light mode'); };
  function paint(b) { b.textContent = get() === 'light' ? '🌙' : '☀️'; b.title = label(); b.setAttribute('aria-label', label()); }
  function set(th) {
    document.documentElement.dataset.theme = th === 'light' ? 'light' : 'dark';
    try { localStorage.setItem(KEY, get()); } catch (e) { /* storage off */ }
    document.querySelectorAll('.theme-btn').forEach(paint);
    const meta = document.querySelector('meta[name=theme-color]'); if (meta) meta.content = get() === 'light' ? '#f5f6fa' : '#0b1020';
    window.dispatchEvent(new Event('themechange'));
  }
  function button() {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'theme-btn';
    b.onclick = () => set(get() === 'light' ? 'dark' : 'light');
    paint(b);
    return b;
  }
  const relabel = () => document.querySelectorAll('.theme-btn').forEach(paint);
  window.Theme = { get, set, button, relabel };
  // Static pages: a switch goes into every [data-theme-slot]
  const fill = () => document.querySelectorAll('[data-theme-slot]').forEach((s) => { if (!s.firstChild) s.appendChild(button()); });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', fill); else fill();
})();
