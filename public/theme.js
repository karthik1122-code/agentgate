// Runs before first paint so there is no flash of the wrong theme. Kept as a separate file because the CSP forbids inline scripts.
// Light is the default; only an explicit choice (saved by the theme button) switches to dark.
try { document.documentElement.dataset.theme = localStorage.getItem('ag-theme') === 'dark' ? 'dark' : 'light'; } catch { document.documentElement.dataset.theme = 'light'; }
