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
function avatarFor(name) {
  var span = document.createElement('span');
  span.className = 'avatar';
  var clean = String(name || '?').trim();
  var hue = 0;
  for (var i = 0; i < clean.length; i++) { hue = (hue * 31 + clean.charCodeAt(i)) % 997; }
  span.style.background = AVATAR_COLORS[hue % AVATAR_COLORS.length];
  span.textContent = clean ? clean.charAt(0).toUpperCase() : '?';
  return span;
}
