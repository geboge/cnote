'use strict';
/* Erscheinungsbild: setzt die Farben der Oberfläche als CSS-Variablen auf :root – noch vor dem ersten Zeichnen,
   damit beim Start nichts in den Standardfarben aufblitzt. Betrifft nur die Oberfläche, nicht die Seiten. */
(function () {
  function rgb(h) { return [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]; }
  function hex(c) { return '#' + c.map(function (v) { return Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0'); }).join(''); }
  function mix(a, b, t) { var x = rgb(a), y = rgb(b); return hex([x[0] + (y[0] - x[0]) * t, x[1] + (y[1] - x[1]) * t, x[2] + (y[2] - x[2]) * t]); }
  function lum(h) { var c = rgb(h).map(function (v) { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; }
  function contrast(a, b) { var x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }
  var ok = function (c) { return typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c); };
  var TONES = { light: ['#ffffff', '#fbfaf7', '#f6f0e1', '#efe8d8', '#ececea', '#e1e3e7'], dark: ['#000000', '#17171a', '#1e1f23', '#20242b', '#27241f'] };
  var mq = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
  function compute(S) {
    var dark = S.theme === 'dark' || (S.theme !== 'light' && !!(mq && mq.matches));
    var paper = dark ? S.bgDark : S.bgLight;
    if (!ok(paper)) paper = dark ? '#17171a' : '#fbfaf7';
    var isDark = lum(paper) < 0.35, ink = isDark ? '#ecebe6' : '#16161a';
    var accent = S.accent, def = isDark ? '#9db4f0' : '#1f3f8f';
    if (!ok(accent) || contrast(accent, paper) < 3) accent = def;
    return {
      mode: dark ? 'dark' : 'light', isDark: isDark, paper: paper, accent: accent,
      accentPage: contrast(accent, '#ffffff') >= 3 ? accent : '#1f3f8f',
      vars: {
        '--paper': paper,
        '--desk': isDark ? mix(paper, '#000000', 0.4) : mix(paper, '#3a3428', 0.11),
        '--surface': isDark ? mix(paper, '#ffffff', 0.06) : mix(paper, '#ffffff', 0.75),
        '--ink': ink, '--rule': ink,
        '--muted': mix(ink, paper, 0.42),
        '--hair': mix(paper, ink, 0.2),
        '--accent': accent,
        '--accent-weak': mix(paper, accent, 0.18),
        '--accent-page': contrast(accent, '#ffffff') >= 3 ? accent : '#1f3f8f',
        '--on-accent': lum(accent) > 0.4 ? '#16161a' : '#ffffff',
        '--danger': isDark ? '#f08a80' : '#a3241c',
        '--shadow': isDark ? '0 10px 34px rgba(0, 0, 0, .6)' : '0 10px 34px rgba(30, 26, 18, .22)'
      }
    };
  }
  function read() { try { return JSON.parse(localStorage.getItem('heft.settings') || '{}') || {}; } catch (e) { return {}; } }
  var Theme = window.Theme = {
    TONES: TONES, contrast: contrast, compute: compute, accentPage: '#1f3f8f',
    apply: function (S) {
      var t = compute(S || {}), st = document.documentElement.style;
      for (var k in t.vars) st.setProperty(k, t.vars[k]);
      if (S && S.uiFont === 'system') { st.setProperty('--serif', 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif'); st.setProperty('--mono', 'ui-monospace, "Roboto Mono", monospace'); }
      else { st.removeProperty('--serif'); st.removeProperty('--mono'); }
      st.colorScheme = t.isDark ? 'dark' : 'light';
      var m = document.querySelector('meta[name=theme-color]'); if (m) m.setAttribute('content', t.paper);
      try { if (window.Android && window.Android.setBars) window.Android.setBars(t.paper, !t.isDark); } catch (e) { /* nur in der App */ }
      Theme.accentPage = t.accentPage; Theme.current = t;
      return t;
    }
  };
  Theme.apply(read());
  if (mq && mq.addEventListener) mq.addEventListener('change', function () { Theme.apply(read()); });
})();
