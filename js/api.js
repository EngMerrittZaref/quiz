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
