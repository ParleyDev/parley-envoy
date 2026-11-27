// Pick the theme before the first paint, so a light-mode reader never sees a dark flash.
try {
  var t = localStorage.getItem('envoy.theme') || 'system'
  var dark = t === 'dark' || (t === 'system' && matchMedia('(prefers-color-scheme: dark)').matches)
  document.documentElement.classList.toggle('dark', dark)
} catch (e) {}
