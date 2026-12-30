(function () {
  var code = (new URLSearchParams(location.search).get('code') || '').replace(/\D/g, '');
  if (!code) { location.href = 'index.html'; return; }

  var playerKey = 'cq_player_' + code;
  var gender = load('cq_gender') || null;
  var palettes = [];
  var token = null, myName = null, state = null, answering = false, poll = null, viewingMe = false;
  var info = null;

  var REASONS = {
    'participation': 'participating',
    'speaking': 'speaking',
    'using technology well': 'using technology well',
    'teamwork': 'working in a team',
    'repeated keyboard/mouse pressing': 'pressing the keyboard or mouse repeatedly',
    'moving around': 'moving around',
    'talking out of turn': 'talking out of turn'
  };
  function reasonText(label) {
    var k = String(label || '').trim().toLowerCase();
    return REASONS[k] || k;
  }
  function markSentence(points, label) {
    var n = Math.abs(points);
    if (String(label || '').trim().toLowerCase() === 'check-in') {
      return 'You checked in and earned ' + n + ' point' + (n === 1 ? '' : 's') + '.';
    }
    if (points > 0) return 'You got a bonus for ' + reasonText(label) + '.';
    return 'You lost ' + n + ' point' + (n === 1 ? '' : 's') + ' for ' + reasonText(label) + '.';
  }

  var views = ['nameView', 'lobbyView', 'quizView', 'endView', 'meView'];
  function view(name) {
    views.forEach(function (v) { $(v).classList.toggle('hidden', v !== name); });
  }

  async function boot() {
    try { info = await rpc('qz_peek', { p_code: code }); }
    catch (ex) { fatal(ex.message); return; }
    $('classLabel').textContent = 'Class ' + info.class_name;
    document.documentElement.setAttribute('data-theme', info.theme || 'teal');
    palettes = info.palettes || [];
    paintGenderButtons();

    var saved = load(playerKey);
    if (saved && saved.token) {
      token = saved.token; myName = saved.name;
      try { state = await rpc('qz_player_state', { p_code: code, p_token: token }); render(); startPolling(); return; }
      catch (ex) { drop(playerKey); token = null; }
    }
    openNameView();
  }

  function fatal(message) {
    $('fatal').textContent = message;
    $('fatal').classList.remove('hidden');
    $('switchBtn').classList.add('hidden');
    views.forEach(function (v) { $(v).classList.add('hidden'); });
  }

  function paintGenderButtons() {
    Array.prototype.forEach.call($('genderRow').children, function (b) {
      var g = b.dataset.gender;
      b.classList.toggle('on', gender === g);
      var holder = b.querySelector('.sws');
      holder.innerHTML = '';
      var set = palettes.filter(function (p) { return p.audience === g; });
      var first = set[0];
      if (first) {
        [first.c1, first.c2, first.c3].forEach(function (col) {
          var dot = document.createElement('i');
          dot.style.background = col;
          holder.appendChild(dot);
        });
      }
    });
  }

  function previewFor(g) {
    var set = palettes.filter(function (p) { return p.audience === g; });
    if (set.length) applyPalette(set[0]);
  }

  Array.prototype.forEach.call($('genderRow').children, function (b) {
    b.addEventListener('click', function () {
      gender = b.dataset.gender;
      save('cq_gender', gender);
      paintGenderButtons();
      previewFor(gender);
    });
  });

  function openNameView() {
    view('nameView');
    $('switchBtn').classList.add('hidden');
    $('nameTitle').textContent = 'Join class ' + info.class_name;
    var remembered = load('cq_name');
    if (remembered) { $('name').value = remembered; }
    if (gender) previewFor(gender);
    paintGenderButtons();
    $('name').focus();
  }

  $('nameForm').addEventListener('submit', async function (e) {
    e.preventDefault();
    hideError($('nameError'));
    var name = $('name').value.trim();
    if (!name) { showError($('nameError'), 'Type your name first.'); return; }
    if (!gender) { showError($('nameError'), 'Pick girl or boy so we can set your colours.'); return; }
    $('nameBtn').disabled = true; $('nameBtn').textContent = 'Joining...';
    try {
      var res = await rpc('qz_join', { p_code: code, p_name: name, p_gender: gender });
      if (res.palette) { applyPalette(res.palette); save('cq_palette_' + code, res.palette); }
      token = res.token; myName = res.name;
      save(playerKey, { token: token, name: myName });
      save('cq_name', myName);
      state = await rpc('qz_player_state', { p_code: code, p_token: token });
      render(); startPolling();
    } catch (ex) {
      showError($('nameError'), ex.message);
    } finally {
      $('nameBtn').disabled = false; $('nameBtn').textContent = 'Check in (+1 point)';
    }
  });

  function openMe() {
    if (!token) return;
    $('meBtn').click();
  }
  $('meBtn2').addEventListener('click', function () { openMe(); });

  $('meBtn').addEventListener('click', async function () {
    if (!token) return;
    try {
      var d = await rpc('qz_student_dashboard', { p_code: code, p_token: token });
      $('meHello').textContent = 'Hi ' + d.name;
      $('meClass').textContent = 'Class ' + d.class_name;
      $('meStats').innerHTML = '';
      [
        ['Attendance', d.weeks_present + ' / ' + (d.term_weeks || '?'), 'weeks present' + (d.term_rate != null ? ' · ' + d.term_rate + '% of the term' : '')],
        ['This week', d.week_present ? 'Here' : 'Away', d.week_rate != null ? d.week_rate + '% this week' : 'no lesson yet this week'],
        ['Participation', d.participation, 'positive marks'],
        ['Points', d.total, 'Level ' + d.level + ' · ' + d.quiz_points + ' from quizzes']
      ].forEach(function (row) {
        var el = document.createElement('div'); el.className = 'stat';
        var k = document.createElement('div'); k.className = 'k'; k.textContent = row[0];
        var v = document.createElement('div'); v.className = 'v'; v.textContent = row[1];
        var dd = document.createElement('div'); dd.className = 'd'; dd.textContent = row[2];
        el.appendChild(k); el.appendChild(v); el.appendChild(dd);
        $('meStats').appendChild(el);
      });
      $('meLevelLabel').textContent = 'Level ' + d.level;
      $('meLevelPts').textContent = d.level_progress + ' / ' + d.level_points + ' to level ' + (d.level + 1);
      $('meLevelBar').style.width = Math.round((d.level_progress / d.level_points) * 100) + '%';
      var rec = $('meRecent');
      rec.innerHTML = (d.recent && d.recent.length) ? '' : '<p class="muted">No marks yet.</p>';
      (d.recent || []).forEach(function (r) {
        var row = document.createElement('div'); row.className = 'miniRow';
        var l = document.createElement('span'); l.textContent = markSentence(r.points, r.label);
        var rt = document.createElement('small'); rt.textContent = (r.points > 0 ? '+' : '') + r.points;
        row.appendChild(l); row.appendChild(rt); rec.appendChild(row);
      });
      viewingMe = true;
      view('meView');
    } catch (ex) { alert(ex.message); }
  });

  $('meBack').addEventListener('click', function () { viewingMe = false; render(); });

  $('switchBtn').addEventListener('click', function () {
    if (!confirm('Switch to a different player on this device?')) return;
    drop(playerKey); drop('cq_name'); drop('cq_gender');
    token = null; myName = null; state = null;
    if (poll) { clearInterval(poll); poll = null; }
    openNameView();
  });

  function startPolling() {
    if (poll) return;
    poll = setInterval(tick, 1500);
  }

  async function tick() {
    if (!token) return;
    try {
      var next = await rpc('qz_player_state', { p_code: code, p_token: token });
      state = next;
      render();
    } catch (ex) {
      if (/cannot find you/i.test(ex.message)) { drop(playerKey); token = null; openNameView(); }
    }
  }

  var seenBonus = null;
  var bonusPrimed = false;

  function checkBonus() {
    var b = state && state.last_bonus;
    var key = b ? (b.at + '|' + b.points + '|' + b.reason) : null;
    if (!bonusPrimed) { bonusPrimed = true; seenBonus = key; return; }
    if (!b) return;
    if (key === seenBonus) return;
    seenBonus = key;
    var note = document.createElement('div');
    note.className = 'note ' + (b.points > 0 ? 'ok' : 'bad');
    note.style.cssText = 'position:fixed;left:50%;top:14px;transform:translateX(-50%);z-index:50;max-width:92%;box-shadow:0 10px 30px rgba(16,48,58,.25)';
    note.textContent = b.points > 0
      ? '⭐ ' + markSentence(b.points, b.reason) + ' +' + b.points
      : '− ' + markSentence(b.points, b.reason);
    document.body.appendChild(note);
    setTimeout(function () { note.remove(); }, 6000);
  }

  function render() {
    if (!state || viewingMe) return;
    $('switchBtn').classList.remove('hidden');
    if (state.palette) applyPalette(state.palette);
    checkBonus();
    if (state.status === 'ended') return renderEnd();
    if (state.status === 'lobby') return renderLobby();
    renderQuestion();
  }

  function renderLobby() {
    view('lobbyView');
    $('lobbyClass').textContent = 'Class ' + state.class_name;
    $('lobbyName').textContent = 'Hi ' + state.name + '! You are checked in. Waiting for your teacher to start...';
    $('lobbyCount').textContent = state.players_count;
    $('lobbyTotal').textContent = (state.class_total === null || state.class_total === undefined)
      ? '' : 'Your total in this class: ' + state.class_total;
  }

  function renderFeed() {
    var box = $('feedList');
    if (!box) return;
    var rows = (state && state.feed) || [];
    box.innerHTML = rows.length ? '' : '<p class="muted">Nothing yet. Points you earn will appear here with the reason.</p>';
    rows.forEach(function (m) {
      var row = document.createElement('div');
      row.className = 'feedRow ' + (m.points > 0 ? 'plus' : 'minus');
      var sign = document.createElement('b');
      sign.textContent = (m.points > 0 ? '+' : '') + m.points;
      var t = document.createElement('span');
      t.textContent = markSentence(m.points, m.label);
      row.appendChild(sign); row.appendChild(t);
      box.appendChild(row);
    });
  }

  function renderEnd() {
    view('endView');
    $('endLine').textContent = state.name + ', you finished #' + state.rank + ' with ' + state.score + ' points.';
    fillBoard($('endLb'), state.leaderboard);
  }

  function fillBoard(list, rows) {
    list.innerHTML = '';
    (rows || []).forEach(function (p, i) {
      var li = document.createElement('li');
      if (p.me) li.className = 'me';
      var r = document.createElement('span'); r.className = 'rank'; r.textContent = i + 1;
      var cell = document.createElement('span'); cell.className = 'nmcell';
      cell.appendChild(avatarFor(p.name));
      var n = document.createElement('span'); n.textContent = p.name + (p.me ? ' (you)' : '');
      cell.appendChild(n);
      var s = document.createElement('span'); s.className = 'sc'; s.textContent = p.score;
      li.appendChild(r); li.appendChild(cell); li.appendChild(s);
      list.appendChild(li);
    });
  }

  function renderQuestion() {
    view('quizView');
    var q = state.question;
    $('qName').innerHTML = '';
    $('qName').appendChild(avatarFor(state.name));
    $('qName').appendChild(document.createTextNode(' ' + state.name));
    $('qScore').textContent = state.score + ' points';
    $('qTotal').textContent = (state.class_total === null || state.class_total === undefined)
      ? '' : 'total ' + state.class_total;
    $('qRank').textContent = '#' + state.rank + ' of ' + state.players_count;
    if (!q) { $('qText').textContent = 'Get ready...'; $('options').innerHTML = ''; return; }
    $('qNum').textContent = 'Question ' + (q.position + 1) + '  •  ' + (q.kind === 'tf' ? 'True or false' : 'Pick one');
    $('qText').textContent = q.body;
    var answered = state.my_choice !== null && state.my_choice !== undefined;
    if (state.status === 'reveal') answered = true;

    var host = $('options');
    host.innerHTML = '';
    q.options.forEach(function (text, i) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'opt';
      var letter = document.createElement('span'); letter.className = 'letter';
      letter.textContent = q.kind === 'tf' ? (i === 0 ? '✓' : '✕') : String.fromCharCode(65 + i);
      var label = document.createElement('span'); label.textContent = text;
      b.appendChild(letter); b.appendChild(label);
      if (answered && state.my_choice === i) b.classList.add('picked');
      if (state.status === 'reveal' && state.correct_index !== null) {
        if (i === state.correct_index) b.classList.add('is-correct');
        else if (state.my_choice === i) b.classList.add('is-wrong');
      }
      b.disabled = answered || state.status !== 'question';
      b.addEventListener('click', function () { answer(i); });
      host.appendChild(b);
    });

    var fb = $('feedback');
    fb.classList.add('hidden');
    if (state.status === 'reveal') {
      if (state.my_choice === null || state.my_choice === undefined) {
        fb.className = 'note'; fb.textContent = 'No answer this time.'; fb.classList.remove('hidden');
      } else if (state.my_correct) {
        fb.className = 'note ok'; fb.textContent = 'Correct! +' + state.my_points + ' points'; fb.classList.remove('hidden');
      } else {
        fb.className = 'note bad'; fb.textContent = 'Not this time. The correct answer is highlighted.'; fb.classList.remove('hidden');
      }
    } else if (answered) {
      fb.className = 'note ok'; fb.textContent = 'Locked in! Wait for the answer.'; fb.classList.remove('hidden');
    }
    fillBoard($('lb'), state.leaderboard);
    renderFeed();
    startTimer();
  }

  var timerId = null;
  function startTimer() {
    if (timerId) clearInterval(timerId);
    function step() {
      if (!state || state.status !== 'question') {
        $('qBar').style.width = '0%'; $('qTime').textContent = 'Time is up';
        clearInterval(timerId); timerId = null; return;
      }
      var ms = timeLeft(state.ends_at, state.server_now, Date.now());
      var total = (state.question ? state.question.seconds : 20) * 1000;
      var pct = total ? Math.max(0, Math.min(100, (ms / total) * 100)) : 0;
      $('qBar').style.width = pct + '%';
      $('qTime').textContent = Math.ceil(ms / 1000) + 's';
      if (ms <= 0) {
        $('qBar').style.width = '0%'; $('qTime').textContent = 'Time is up';
        Array.prototype.forEach.call(document.querySelectorAll('.opt'), function (b) { b.disabled = true; });
        clearInterval(timerId); timerId = null;
      }
    }
    step();
    timerId = setInterval(step, 250);
  }

  async function answer(choice) {
    if (answering || !state || state.status !== 'question') return;
    answering = true;
    try {
      var res = await rpc('qz_answer', { p_code: code, p_token: token, p_choice: choice });
      if (res.ok) {
        state.my_choice = choice; state.my_correct = res.correct; state.my_points = res.points; state.score = res.score;
      } else if (res.reason === 'time') {
        $('feedback').className = 'note bad';
        $('feedback').textContent = "Time's up for this question.";
        $('feedback').classList.remove('hidden');
      }
      await tick();
    } catch (ex) {
      $('feedback').className = 'note bad'; $('feedback').textContent = ex.message;
      $('feedback').classList.remove('hidden');
    } finally {
      answering = false;
    }
  }

  boot();
})();
