var API = 'https://idjblrocatzszeviszsh.supabase.co/rest/v1/rpc/';
var API_KEY = 'sb_publishable_YXdj5mWdrfGbN_UKLTkoAg_GU0HfeVG';
var SITE = 'engmerrittzaref.github.io/quiz';

async function rpc(fn, args) {
  var res = await fetch(API + fn, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'apikey': API_KEY,
      'Authorization': 'Bearer ' + API_KEY
    },
    body: JSON.stringify(args || {})
  });
  var text = await res.text();
  var data = null;
  try { data = text ? JSON.parse(text) : null; } catch (e) { data = null; }
  if (!res.ok) {
    var msg = (data && (data.message || data.hint || data.error_description)) || 'Something went wrong. Please try again.';
    throw new Error(String(msg).replace(/^ERROR:\s*/i, ''));
  }
  return data;
}

function $(id) { return document.getElementById(id); }

function save(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) {}
}
function load(key) {
  try { var v = localStorage.getItem(key); return v ? JSON.parse(v) : null; } catch (e) { return null; }
}
function drop(key) {
  try { localStorage.removeItem(key); } catch (e) {}
}

function showError(node, message) {
  if (!node) return;
  node.textContent = message;
  node.classList.remove('hidden');
}
function hideError(node) {
  if (!node) return;
  node.textContent = '';
  node.classList.add('hidden');
}

function timeLeft(endsAt, serverNow, nowMs) {
  if (!endsAt) return 0;
  var offset = nowMs - new Date(serverNow).getTime();
  var end = new Date(endsAt).getTime() + offset;
  return Math.max(0, end - nowMs);
}

var AVATAR_COLORS = ['#f76707', '#1c7ed6', '#0ca678', '#d6336c', '#7048e8', '#e8590c', '#0f9d58', '#b5179e'];
function avatarFor(name, color) {
  var span = document.createElement('span');
  span.className = 'avatar';
  var clean = String(name || '?').trim();
  var hue = 0;
  for (var i = 0; i < clean.length; i++) { hue = (hue * 31 + clean.charCodeAt(i)) % 997; }
  span.style.background = color || AVATAR_COLORS[hue % AVATAR_COLORS.length];
  span.textContent = clean ? clean.charAt(0).toUpperCase() : '?';
  return span;
}

function hexToRgb(hex) {
  var h = String(hex || '').replace('#', '');
  if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
  return { r: parseInt(h.slice(0, 2), 16), g: parseInt(h.slice(2, 4), 16), b: parseInt(h.slice(4, 6), 16) };
}
function rgbToHex(r, g, b) {
  function c(v) { var n = Math.max(0, Math.min(255, Math.round(v))).toString(16); return n.length === 1 ? '0' + n : n; }
  return '#' + c(r) + c(g) + c(b);
}
function mixColor(hex, other, amount) {
  var a = hexToRgb(hex), b = hexToRgb(other);
  return rgbToHex(a.r + (b.r - a.r) * amount, a.g + (b.g - a.g) * amount, a.b + (b.b - a.b) * amount);
}
function shadeColor(hex, percent) {
  return percent < 0 ? mixColor(hex, '#000000', -percent / 100) : mixColor(hex, '#ffffff', percent / 100);
}
function luminanceOf(hex) {
  var c = hexToRgb(hex), v = [c.r, c.g, c.b].map(function (x) {
    x = x / 255;
    return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2];
}
function applyPalette(pal) {
  if (!pal || !pal.c1) return;
  var r = document.documentElement.style;
  var c1 = pal.c1, c2 = pal.c2 || pal.c1, c3 = pal.c3 || pal.c1;
  r.setProperty('--teal', c1);
  r.setProperty('--teal-dark', shadeColor(c1, -22));
  r.setProperty('--teal-soft', mixColor(c1, '#ffffff', 0.86));
  r.setProperty('--tealInk', shadeColor(c1, -42));
  r.setProperty('--gold', c2);
  r.setProperty('--gold-dark', shadeColor(c2, -22));
  r.setProperty('--gold-soft', mixColor(c2, '#ffffff', 0.82));
  r.setProperty('--bg', mixColor(c3, '#ffffff', 0.86));
  r.setProperty('--btnDark', shadeColor(c1, -22));
  r.setProperty('--goldDark', shadeColor(c2, -22));
  r.setProperty('--btnText', luminanceOf(c1) > 0.5 ? '#10303a' : '#ffffff');
  r.setProperty('--goldText', luminanceOf(c2) > 0.5 ? '#10303a' : '#ffffff');
}
