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
  const label = () => { btn.textContent = `Theme: ${theme}`; };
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
