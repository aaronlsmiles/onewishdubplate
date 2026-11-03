// Theme button: system -> light -> dark (the same mechanism as studionephele.com). Base's inline head script restores the choice before first paint.
// The button is rendered hidden (it does nothing without script) and shown here.
type Theme = 'system' | 'light' | 'dark';
const KEY = 'owd-theme';
const order: Theme[] = ['system', 'light', 'dark'];
const root = document.documentElement;

const stored = (): Theme => {
  try {
    const t = localStorage.getItem(KEY);
    if (t === 'light' || t === 'dark') return t;
  } catch { /* storage blocked */ }
  return root.dataset.theme === 'light' || root.dataset.theme === 'dark' ? root.dataset.theme : 'system';
};
let theme = stored();

for (const btn of document.querySelectorAll<HTMLButtonElement>('[data-theme-toggle]')) {
  // "Theme: " is its own span so a phone can show just the value while the accessible name stays whole.
  const label = () => {
    const w = document.createElement('span');
    w.className = 'theme-word';
    w.textContent = 'Theme: ';
    btn.replaceChildren(w, document.createTextNode(theme));
  };
  label();
  btn.hidden = false;
  btn.addEventListener('click', () => {
    theme = order[(order.indexOf(theme) + 1) % order.length] as Theme;
    if (theme === 'system') delete root.dataset.theme; else root.dataset.theme = theme;
    try {
      if (theme === 'system') localStorage.removeItem(KEY);
      else localStorage.setItem(KEY, theme);
    } catch { /* storage blocked: the choice lasts for this page only */ }
    label();
  });
}
