(function () {
  var token = load('cq_teacher');
  var gateMode = 'login';
  var classes = [];
  var currentClass = null;
  var liveCode = null;
  var pollId = null;
  var hostState = null;
  var timerId = null;
  var form = { kind: 'mcq', options: ['', ''], correct: 0, seconds: 20, editing: null };

  var views = ['gateView', 'classesView', 'classView', 'liveView'];
  function view(name) {
    views.forEach(function (v) { $(v).classList.toggle('hidden', v !== name); });
    window.scrollTo(0, 0);
  }

  async function boot() {
    if (!token) return gate();
    try {
      classes = await rpc('qz_classes', { p_token: token });
      renderClasses();
      $('logoutBtn').classList.remove('hidden');
      view('classesView');
    } catch (ex) {
      token = null; drop('cq_teacher'); gate();
    }
  }

  async function gate() {
    $('logoutBtn').classList.add('hidden');
    view('gateView');
    try {
      var st = await rpc('qz_teacher_status');
      if (st.has_teacher) {
        gateMode = 'login';
        $('gateTitle').textContent = 'Welcome back';
        $('gateSub').textContent = 'Enter your passcode to open your classes.';
        $('pass2Label').classList.add('hidden');
        $('pass2').classList.add('hidden');
        $('gateBtn').textContent = 'Open my classes';
      } else {
        gateMode = 'create';
        $('gateTitle').textContent = 'Create your passcode';
        $('gateSub').textContent = 'Choose a passcode you will remember. Students never need one.';
        $('pass2Label').classList.remove('hidden');
        $('pass2').classList.remove('hidden');
        $('gateBtn').textContent = 'Save passcode';
      }
      $('pass').focus();
    } catch (ex) { fatal(ex.message); }
  }

  $('gateForm').addEventListener('submit', async function (e) {
    e.preventDefault();
    hideError($('gateError'));
    var pass = $('pass').value;
    if (pass.length < 6) { showError($('gateError'), 'The passcode needs at least 6 characters.'); return; }
    if (gateMode === 'create' && pass !== $('pass2').value) {
      showError($('gateError'), 'The two passcodes are not the same.'); return;
    }
    $('gateBtn').disabled = true;
    try {
      var res = gateMode === 'create'
        ? await rpc('qz_teacher_create', { p_pass: pass })
        : await rpc('qz_teacher_login', { p_pass: pass });
      token = res.token;
      save('cq_teacher', token);
      $('pass').value = ''; $('pass2').value = '';
      await boot();
    } catch (ex) {
      showError($('gateError'), ex.message);
    } finally {
      $('gateBtn').disabled = false;
    }
  });

  $('logoutBtn').addEventListener('click', function () {
    drop('cq_teacher'); token = null; classes = []; currentClass = null; liveCode = null;
    if (pollId) { clearInterval(pollId); pollId = null; }
    gate();
  });

  function fatal(message) {
    $('fatal').textContent = message;
    $('fatal').classList.remove('hidden');
  }

  function renderClasses() {
    var host = $('classList');
    host.innerHTML = '';
    $('classCount').textContent = classes.length + (classes.length === 1 ? ' class' : ' classes');
    classes.forEach(function (c) {
      var card = document.createElement('button');
      card.type = 'button';
      card.className = 'card';
      card.style.cssText = 'width:100%;text-align:left;cursor:pointer;display:block';
      var h = document.createElement('div');
      h.className = 'split';
      var name = document.createElement('h2'); name.style.margin = '0'; name.textContent = c.name;
      var pill = document.createElement('span'); pill.className = 'pill'; pill.textContent = c.questions + ' questions';
      h.appendChild(name); h.appendChild(pill);
      var meta = document.createElement('p');
      meta.className = 'muted'; meta.style.margin = '6px 0 0';
      meta.textContent = c.sessions + ' sessions played' + (c.last_played ? ' • last ' + new Date(c.last_played).toLocaleDateString() : '');
      card.appendChild(h); card.appendChild(meta);
      card.addEventListener('click', function () { openClass(c.id); });
      host.appendChild(card);
    });
  }

  $('newClassForm').addEventListener('submit', async function (e) {
    e.preventDefault();
    hideError($('newClassError'));
    var name = $('newClassName').value.trim();
    if (!name) { showError($('newClassError'), 'Type a class name.'); return; }
    try {
      await rpc('qz_class_create', { p_token: token, p_name: name });
      $('newClassName').value = '';
      classes = await rpc('qz_classes', { p_token: token });
      renderClasses();
    } catch (ex) { showError($('newClassError'), ex.message); }
  });

  async function openClass(id) {
    if (pollId) { clearInterval(pollId); pollId = null; }
    try {
      currentClass = await rpc('qz_class', { p_token: token, p_id: id });
      renderClass();
      view('classView');
    } catch (ex) { fatal(ex.message); }
  }

  function renderClass() {
    var c = currentClass;
    $('className').textContent = c.name;
    $('qCount').textContent = c.questions.length;
    $('playHint').textContent = c.questions.length
      ? 'Start a live session for ' + c.name + '. Students join with the code.'
      : 'Add at least one question before you start a session.';
    $('startSessionBtn').disabled = !c.questions.length;

    var list = $('questionList');
    list.innerHTML = '';
    if (!c.questions.length) {
      list.innerHTML = '<p class="muted">No questions yet. Add the first one below.</p>';
    }
    c.questions.forEach(function (q, i) {
      var row = document.createElement('div');
      row.className = 'item';
      var body = document.createElement('div');
      body.className = 'body';
      var b = document.createElement('b'); b.textContent = (i + 1) + '. ' + q.body;
      var s = document.createElement('span');
      s.textContent = (q.kind === 'tf' ? 'True / False' : q.options.length + ' answers') + ' • ' + q.seconds + 's • correct: ' + q.options[q.correct];
      body.appendChild(b); body.appendChild(s);
      var acts = document.createElement('div'); acts.className = 'acts';
      var edit = document.createElement('button'); edit.type = 'button'; edit.className = 'btn small ghost'; edit.textContent = 'Edit';
      edit.addEventListener('click', function () { startEdit(q); });
      var del = document.createElement('button'); del.type = 'button'; del.className = 'btn small danger'; del.textContent = 'Delete';
      del.addEventListener('click', function () { removeQuestion(q); });
      acts.appendChild(edit); acts.appendChild(del);
      row.appendChild(body); row.appendChild(acts);
      list.appendChild(row);
    });

    var sessions = $('sessionList');
    sessions.innerHTML = '';
    if (!c.sessions.length) { sessions.innerHTML = '<p class="muted">No sessions played yet.</p>'; }
    c.sessions.forEach(function (s) {
      var row = document.createElement('div');
      row.className = 'item';
      var body = document.createElement('div'); body.className = 'body';
      var b = document.createElement('b'); b.textContent = 'Code ' + s.code + ' • ' + new Date(s.created_at).toLocaleDateString();
      var s2 = document.createElement('span');
      s2.textContent = s.players + ' players' + (s.top.length ? ' • winner: ' + s.top[0].name + ' (' + s.top[0].score + ')' : '');
      body.appendChild(b); body.appendChild(s2);
      row.appendChild(body);
      sessions.appendChild(row);
    });
    resetForm();
  }

  $('backBtn').addEventListener('click', function () {
    if (pollId) { clearInterval(pollId); pollId = null; }
    boot();
  });
  $('backToClassBtn').addEventListener('click', function () { openClass(currentClass.id); });
  $('leaveBtn').addEventListener('click', function () { openClass(currentClass.id); });

  $('renameBtn').addEventListener('click', async function () {
    var name = prompt('New name for this class', currentClass.name);
    if (!name) return;
    try {
      await rpc('qz_class_rename', { p_token: token, p_id: currentClass.id, p_name: name });
      await openClass(currentClass.id);
    } catch (ex) { alert(ex.message); }
  });

  $('deleteClassBtn').addEventListener('click', async function () {
    if (!confirm('Delete ' + currentClass.name + ' with all its questions and results? This cannot be undone.')) return;
    try {
      await rpc('qz_class_delete', { p_token: token, p_id: currentClass.id });
      boot();
    } catch (ex) { alert(ex.message); }
  });

  // ---- question form ----
  function resetForm() {
    form = { kind: 'mcq', options: ['', ''], correct: 0, seconds: 20, editing: null };
    $('formTitle').textContent = 'Add a question';
    $('saveQBtn').textContent = 'Save question';
    $('cancelEditBtn').classList.add('hidden');
    $('qBody').value = '';
    renderKind(); renderOptions(); renderSeconds();
  }

  function renderKind() {
    Array.prototype.forEach.call($('kindRow').children, function (b) {
      b.classList.toggle('on', b.dataset.kind === form.kind);
    });
    $('addOptionBtn').classList.toggle('hidden', form.kind === 'tf');
  }

  function renderOptions() {
    var host = $('optionRows');
    host.innerHTML = '';
    form.options.forEach(function (text, i) {
      var row = document.createElement('div'); row.className = 'opt-edit';
      var pick = document.createElement('button');
      pick.type = 'button';
      pick.className = 'chip pick' + (form.correct === i ? ' on' : '');
      pick.textContent = form.correct === i ? 'Correct' : 'Mark';
      pick.addEventListener('click', function () { form.correct = i; renderOptions(); });
      var input = document.createElement('input');
      input.type = 'text';
      input.value = text;
      input.placeholder = 'Answer ' + (i + 1);
      input.addEventListener('input', function () { form.options[i] = input.value; });
      row.appendChild(pick); row.appendChild(input);
      if (form.kind === 'mcq' && form.options.length > 2) {
        var rm = document.createElement('button');
        rm.type = 'button'; rm.className = 'btn small danger'; rm.textContent = '×';
        rm.addEventListener('click', function () {
          form.options.splice(i, 1);
          if (form.correct >= form.options.length) form.correct = form.options.length - 1;
          renderOptions();
        });
        row.appendChild(rm);
      }
      host.appendChild(row);
    });
  }

  function renderSeconds() {
    var host = $('secRow');
    host.innerHTML = '';
    [10, 15, 20, 30, 45, 60].forEach(function (s) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'chip' + (form.seconds === s ? ' on' : '');
      b.textContent = s + 's';
      b.addEventListener('click', function () { form.seconds = s; renderSeconds(); });
      host.appendChild(b);
    });
  }

  Array.prototype.forEach.call($('kindRow').children, function (b) {
    b.addEventListener('click', function () {
      form.kind = b.dataset.kind;
      if (form.kind === 'tf') { form.options = ['True', 'False']; form.correct = 0; }
      else if (form.options.length < 2 || form.options[0] === 'True') { form.options = ['', '']; form.correct = 0; }
      renderKind(); renderOptions();
    });
  });

  $('addOptionBtn').addEventListener('click', function () {
    if (form.options.length >= 4) return;
    form.options.push('');
    renderOptions();
  });

  function startEdit(q) {
    form = {
      kind: q.kind,
      options: q.options.slice(),
      correct: q.correct,
      seconds: q.seconds,
      editing: q.id
    };
    $('formTitle').textContent = 'Edit question ' + (q.position + 1);
    $('saveQBtn').textContent = 'Save changes';
    $('cancelEditBtn').classList.remove('hidden');
    $('qBody').value = q.body;
    renderKind(); renderOptions(); renderSeconds();
    $('questionForm').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  $('cancelEditBtn').addEventListener('click', resetForm);

  $('questionForm').addEventListener('submit', async function (e) {
    e.preventDefault();
    hideError($('qError'));
    var body = $('qBody').value.trim();
    var options = form.options.map(function (o) { return String(o).trim(); });
    if (!body) { showError($('qError'), 'Type the question.'); return; }
    if (options.some(function (o) { return !o; })) { showError($('qError'), 'Fill in every answer, or remove the empty one.'); return; }
    $('saveQBtn').disabled = true;
    try {
      if (form.editing) {
        await rpc('qz_update_question', {
          p_token: token, p_id: form.editing, p_kind: form.kind, p_body: body,
          p_options: options, p_correct: form.correct, p_seconds: form.seconds
        });
      } else {
        await rpc('qz_add_question', {
          p_token: token, p_class_id: currentClass.id, p_kind: form.kind, p_body: body,
          p_options: options, p_correct: form.correct, p_seconds: form.seconds
        });
      }
      await openClass(currentClass.id);
    } catch (ex) {
      showError($('qError'), ex.message);
    } finally {
      $('saveQBtn').disabled = false;
    }
  });

  async function removeQuestion(q) {
    if (!confirm('Delete this question?')) return;
    try {
      await rpc('qz_delete_question', { p_token: token, p_id: q.id });
      await openClass(currentClass.id);
    } catch (ex) { alert(ex.message); }
  }

  // ---- live session ----
  $('startSessionBtn').addEventListener('click', async function () {
    $('startSessionBtn').disabled = true;
    try {
      var res = await rpc('qz_session_open', { p_token: token, p_class_id: currentClass.id });
      liveCode = res.code;
      hostState = null;
      view('liveView');
      $('joinUrl').textContent = SITE;
      await refreshHost();
      if (pollId) clearInterval(pollId);
      pollId = setInterval(refreshHost, 1500);
    } catch (ex) {
      alert(ex.message);
      $('startSessionBtn').disabled = false;
    }
  });

  async function refreshHost() {
    if (!liveCode) return;
    try {
      hostState = await rpc('qz_host_state', { p_token: token, p_code: liveCode });
      renderLive();
    } catch (ex) { /* keep the last view, retry next tick */ }
  }

  function renderLive() {
    var s = hostState;
    if (!s) return;
    $('liveClass').textContent = s.class_name;
    $('liveCode').textContent = s.code;
    $('livePlayers').textContent = s.players_count;

    var chips = $('playerChips');
    chips.innerHTML = '';
    $('livePlayersPill').textContent = s.players_count;
    if (!s.players.length) {
      chips.innerHTML = '<span class="muted">Nobody yet. Read the code out to the class.</span>';
    }
    s.players.forEach(function (p) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'player';
      btn.style.cssText = 'border:none;font:inherit;cursor:pointer';
      btn.textContent = p.name + (p.score ? ' • ' + p.score : '');
      btn.addEventListener('click', function () { openBonus(p); });
      chips.appendChild(btn);
    });

    var isLobby = s.status === 'lobby';
    var isEnded = s.status === 'ended';
    $('playersCard').classList.toggle('hidden', isEnded);
    $('bonusCard').classList.toggle('hidden', isEnded || !awardTarget);
    $('lobbyCard').classList.toggle('hidden', !isLobby);
    $('runCard').classList.toggle('hidden', isLobby || isEnded);
    $('boardCard').classList.toggle('hidden', !isEnded);

    if (isLobby) {
      var startList = $('startList');
      startList.innerHTML = '';
      s.questions.forEach(function (q, i) {
        var row = document.createElement('div'); row.className = 'item';
        var body = document.createElement('div'); body.className = 'body';
        var b = document.createElement('b'); b.textContent = (i + 1) + '. ' + q.body;
        var meta = document.createElement('span'); meta.textContent = q.kind === 'tf' ? 'True / False' : q.options.length + ' answers';
        body.appendChild(b); body.appendChild(meta);
        var acts = document.createElement('div'); acts.className = 'acts';
        var go = document.createElement('button'); go.type = 'button'; go.className = 'btn small gold';
        go.textContent = 'Start';
        go.addEventListener('click', function () { startQuestion(i); });
        acts.appendChild(go);
        row.appendChild(body); row.appendChild(acts);
        startList.appendChild(row);
      });
      return;
    }

    if (isEnded) {
      $('boardTitle').textContent = 'Final results • ' + s.class_name;
      fillBoard($('hostBoard'), s.players);
      return;
    }

    var q = s.question;
    if (!q) return;
    $('runNum').textContent = 'Question ' + (q.position + 1) + ' of ' + s.questions.length;
    $('runBody').textContent = q.body;
    var opts = $('runOptions');
    opts.innerHTML = '';
    q.options.forEach(function (text, i) {
      var row = document.createElement('div');
      row.className = 'opt';
      var letter = document.createElement('span'); letter.className = 'letter';
      letter.textContent = q.kind === 'tf' ? (i === 0 ? '✓' : '✕') : String.fromCharCode(65 + i);
      var label = document.createElement('span'); label.textContent = text;
      var count = document.createElement('span'); count.className = 'num';
      var found = (s.counts || []).filter(function (c) { return c.i === i; })[0];
      count.textContent = found ? found.n : 0;
      row.appendChild(letter); row.appendChild(label); row.appendChild(count);
      if (s.status === 'reveal') {
        if (i === q.correct) row.classList.add('is-correct');
      }
      opts.appendChild(row);
    });

    $('runStats').textContent = s.answered + ' of ' + s.players_count + ' answered' +
      (s.status === 'reveal' ? ' • ' + s.correct_count + ' got it right' : '');
    $('revealBtn').classList.toggle('hidden', s.status !== 'question');
    var hasNext = s.current_index + 1 < s.questions.length;
    $('nextBtn').classList.toggle('hidden', s.status !== 'reveal' || !hasNext);
    $('finishBtn').classList.toggle('hidden', s.status !== 'reveal' || hasNext);
    startRunTimer();
  }

  function fillBoard(list, rows) {
    list.innerHTML = '';
    (rows || []).forEach(function (p, i) {
      var li = document.createElement('li');
      var r = document.createElement('span'); r.className = 'rank'; r.textContent = i + 1;
      var n = document.createElement('span'); n.textContent = p.name;
      var s = document.createElement('span'); s.className = 'sc'; s.textContent = p.score;
      li.appendChild(r); li.appendChild(n); li.appendChild(s);
      list.appendChild(li);
    });
  }

  function startRunTimer() {
    if (timerId) clearInterval(timerId);
    function step() {
      if (!hostState || hostState.status !== 'question') {
        $('runBar').style.width = '0%';
        $('runTime').textContent = hostState && hostState.status === 'reveal' ? 'Answer shown' : '';
        clearInterval(timerId); timerId = null; return;
      }
      var ms = timeLeft(hostState.ends_at, hostState.server_now, Date.now());
      var total = (hostState.question ? hostState.question.seconds : 20) * 1000;
      $('runBar').style.width = (total ? Math.max(0, Math.min(100, ms / total * 100)) : 0) + '%';
      $('runTime').textContent = ms > 0 ? Math.ceil(ms / 1000) + 's left' : "Time's up - show the answer";
    }
    step();
    timerId = setInterval(step, 250);
  }

  async function startQuestion(index) {
    try {
      await rpc('qz_start', { p_token: token, p_code: liveCode, p_index: index });
      await refreshHost();
    } catch (ex) { alert(ex.message); }
  }

  $('revealBtn').addEventListener('click', async function () {
    try { await rpc('qz_reveal', { p_token: token, p_code: liveCode }); await refreshHost(); }
    catch (ex) { alert(ex.message); }
  });

  $('nextBtn').addEventListener('click', function () {
    if (!hostState) return;
    startQuestion(hostState.current_index + 1);
  });

  $('finishBtn').addEventListener('click', async function () {
    try { await rpc('qz_end', { p_token: token, p_code: liveCode }); await refreshHost(); }
    catch (ex) { alert(ex.message); }
  });

  // ---- bonus points and negative marks ----
  var awardTarget = null;
  var awardMode = 'bonus';
  var awardReason = 'Bonus';

  var BONUS_REASONS = ['Participation', 'Technology', 'Teamwork', 'Bonus'];
  var MARK_REASONS = ['Repeated keyboard/mouse pressing', 'Moving around', 'Talking out of turn'];

  function openBonus(player) {
    awardTarget = player;
    awardMode = 'bonus';
    awardReason = 'Bonus';
    $('bonusCard').classList.remove('hidden');
    $('bonusWho').textContent = player.name;
    $('bonusDone').classList.add('hidden');
    renderBonus();
    $('bonusCard').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  function renderBonus() {
    var modes = $('bonusModes');
    modes.innerHTML = '';
    [['bonus', 'Bonus +'], ['mark', 'Negative mark −']].forEach(function (m) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'chip' + (awardMode === m[0] ? ' on' : '');
      b.textContent = m[1];
      b.addEventListener('click', function () {
        awardMode = m[0];
        awardReason = awardMode === 'bonus' ? 'Bonus' : MARK_REASONS[0];
        renderBonus();
      });
      modes.appendChild(b);
    });

    var reasons = $('bonusReasons');
    reasons.innerHTML = '';
    (awardMode === 'bonus' ? BONUS_REASONS : MARK_REASONS).forEach(function (r) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'chip' + (awardReason === r ? ' on' : '');
      b.textContent = r;
      b.style.fontSize = '14px';
      b.addEventListener('click', function () { awardReason = r; renderBonus(); });
      reasons.appendChild(b);
    });

    var amounts = $('bonusAmounts');
    amounts.innerHTML = '';
    (awardMode === 'bonus' ? [50, 100, 200, 500] : [-10, -25, -50, -100]).forEach(function (pts) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'chip';
      b.textContent = (pts > 0 ? '+' : '−') + Math.abs(pts);
      b.addEventListener('click', function () { giveAward(pts); });
      amounts.appendChild(b);
    });
  }

  async function giveAward(points) {
    if (!awardTarget) return;
    var target = awardTarget;
    try {
      var res = points > 0
        ? await rpc('qz_bonus', { p_token: token, p_code: liveCode, p_player_id: target.id, p_points: points, p_reason: awardReason })
        : await rpc('qz_mark', { p_token: token, p_code: liveCode, p_player_id: target.id, p_points: points, p_reason: awardReason });
      var done = $('bonusDone');
      done.className = 'note ' + (points > 0 ? 'ok' : 'bad');
      done.textContent = (points > 0 ? '+' : '−') + Math.abs(res.points) + ' to ' + target.name + ' (' + awardReason + ').';
      done.classList.remove('hidden');
      await refreshHost();
    } catch (ex) {
      var done = $('bonusDone');
      done.className = 'note bad';
      done.textContent = ex.message;
      done.classList.remove('hidden');
    }
  }

  $('bonusClose').addEventListener('click', function () {
    awardTarget = null;
    $('bonusCard').classList.add('hidden');
    $('bonusDone').classList.add('hidden');
  });

  boot();
})();
