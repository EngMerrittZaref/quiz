(function () {
  var token = load('cq_teacher');
  var gateMode = 'login';
  var classes = [];
  var currentClass = null;
  var behaviors = [];
  var liveCode = null;
  var pollId = null;
  var hostState = null;
  var timerId = null;
  var qForm = { kind: 'mcq', options: ['', ''], correct: 0, seconds: 20, editing: null };
  var bForm = { id: null, kind: 'positive' };
  var awardStudent = null;
  var awardCloseTimer = null;
  var classThemes = {};
  var palettes = [];
  var rules = [];
  var ruleEditing = null;
  var newStudentGender = null;
  var THEMES = [
    { key: 'nectarine', label: 'Nectarine', sw: '#D7897F' },
    { key: 'peche', label: 'Pêche', sw: '#F9B95C' },
    { key: 'menthe', label: 'Menthe', sw: '#96C7B3' },
    { key: 'lagune', label: 'Lagune', sw: '#6398A9' },
    { key: 'teal', label: 'Teal', sw: '#0e7c86' },
    { key: 'sunny', label: 'Sunny', sw: '#e8590c' },
    { key: 'bubblegum', label: 'Bubblegum', sw: '#d6336c' },
    { key: 'mint', label: 'Mint', sw: '#0f9d58' },
    { key: 'sky', label: 'Sky', sw: '#1c7ed6' },
    { key: 'grape', label: 'Grape', sw: '#7048e8' },
    { key: 'lemon', label: 'Lemon', sw: '#6f9c02' },
    { key: 'berry', label: 'Berry', sw: '#b5179e' }
  ];

  function applyTheme(name) {
    document.documentElement.setAttribute('data-theme', name || 'teal');
  }
  applyTheme('teal');

  var views = ['gateView', 'dashView', 'classesView', 'classView', 'liveView'];
  function view(name) {
    views.forEach(function (v) { $(v).classList.toggle('hidden', v !== name); });
    window.scrollTo(0, 0);
  }

  async function boot() {
    if (!token) return gate();
    try {
      classes = await rpc('qz_classes', { p_token: token });
      behaviors = await rpc('qz_behaviors', { p_token: token });
      palettes = await rpc('qz_palettes', { p_token: token });
      rules = await rpc('qz_rules', { p_token: token });
      var themed = await rpc('qz_themes', { p_token: token });
      classThemes = {};
      themed.forEach(function (x) { classThemes[x.id] = x.theme; });
      renderClasses();
      renderPalettes();
      renderRules();
      $('logoutBtn').classList.remove('hidden');
      await loadDashboard();
      view('dashView');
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
      if (res && res.ok === false) { showError($('gateError'), res.error || 'Wrong passcode.'); return; }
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
      var themeKey = classThemes[c.id] || 'teal';
      var sw = (THEMES.filter(function (t) { return t.key === themeKey; })[0] || THEMES[0]).sw;
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'classCircle' + (luminanceOf(sw) > 0.55 ? ' light' : '');
      b.style.background = sw;
      var nm = document.createElement('span'); nm.className = 'cname'; nm.textContent = c.name;
      var mt = document.createElement('span'); mt.className = 'cmeta';
      mt.textContent = c.students + (c.students === 1 ? ' student' : ' students');
      if (c.students) { mt.textContent += ' · ' + (c.boys || 0) + 'B ' + (c.girls || 0) + 'G'; }
      b.appendChild(nm); b.appendChild(mt);
      b.addEventListener('click', function () { openClass(c.id); });
      host.appendChild(b);
    });
  }

  Array.prototype.forEach.call(document.querySelectorAll('.navBtn'), function (b) {
    b.addEventListener('click', async function () {
      Array.prototype.forEach.call(document.querySelectorAll('.navBtn'), function (x) { x.classList.remove('on'); });
      b.classList.add('on');
      if (b.dataset.go === 'dash') { await loadDashboard(); view('dashView'); }
      if (b.dataset.go === 'classes') { view('classesView'); }
      if (b.dataset.go === 'rules') {
        view('classesView');
        $('ruleList').scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
      if (b.dataset.go === 'palettes') {
        view('classesView');
        $('paletteCard').classList.remove('hidden');
        $('paletteCard').scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
      if (b.dataset.go === 'settings') {
        await loadDashboard();
        view('dashView');
        $('settingsCard').scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    });
  });

  async function loadDashboard() {
    try {
      var d = await rpc('qz_teacher_dashboard', { p_token: token });
      var att = d.present + d.absent;
      var rate = att ? Math.round((d.present / att) * 100) : 0;
      $('greetLine').textContent = d.classes + ' classes, ' + d.students + ' students, ' + d.sessions + (d.sessions === 1 ? ' lesson played' : ' lessons played') +
        (d.term_weeks ? ' · term is ' + d.term_weeks + ' study weeks' : ' · set the study weeks in Lab settings below to see term percentages');
      $('dashStats').innerHTML = '';
      [
        ['Students', d.students, d.girls + ' girls · ' + d.boys + ' boys'],
        ['Attendance', (d.term_rate == null ? '—' : d.term_rate + '%') + ' term',
          'This week ' + (d.week_rate == null ? '—' : d.week_rate + '%') + ' · ' + d.present + ' present · ' + d.absent + ' absent'],
        ['Points', d.points, d.positive + ' positive · ' + d.negative + ' negative marks'],
        ['Lessons', d.sessions, 'across ' + d.classes + ' classes']
      ].forEach(function (row) {
        var el = document.createElement('div');
        el.className = 'stat';
        var k = document.createElement('div'); k.className = 'k'; k.textContent = row[0];
        var v = document.createElement('div'); v.className = 'v'; v.textContent = row[1];
        var dd = document.createElement('div'); dd.className = 'd'; dd.textContent = row[2];
        el.appendChild(k); el.appendChild(v); el.appendChild(dd);
        $('dashStats').appendChild(el);
      });
      var bars = $('dashBars');
      bars.innerHTML = '';
      var per = (d.per_class || []).filter(function (c) { return c.students > 0; })
        .sort(function (a, b) { return b.points - a.points; }).slice(0, 8);
      var max = Math.max.apply(null, per.map(function (x) { return x.points; }).concat([1]));
      per.forEach(function (c) {
        var b = document.createElement('div'); b.className = 'b';
        var num = document.createElement('small');
        num.style.cssText = 'font-size:10px;font-weight:900;color:var(--teal-dark)';
        num.textContent = c.points || '';
        var i = document.createElement('i');
        i.style.height = (c.points ? Math.max(8, Math.round((c.points / max) * 100)) : 2) + '%';
        var sp = document.createElement('span'); sp.textContent = c.name;
        b.appendChild(num); b.appendChild(i); b.appendChild(sp);
        bars.appendChild(b);
      });
      if (!per.length) bars.innerHTML = '<p class="muted">No classes with students yet.</p>';
      var total = d.girls + d.boys;
      var gp = total ? Math.round((d.girls / total) * 360) : 0;
      $('dashDonut').style.background = 'conic-gradient(#d6336c 0 ' + gp + 'deg, #1c7ed6 ' + gp + 'deg 360deg)';
      $('dashDonutN').textContent = total;
      $('dashLegend').innerHTML = '<div><i style="background:#d6336c"></i>Girls: ' + d.girls + '</div><div><i style="background:#1c7ed6"></i>Boys: ' + d.boys + '</div>';
      var rec = $('dashRecent');
      rec.innerHTML = (d.recent && d.recent.length) ? '' : '<p class="muted">No lessons yet.</p>';
      (d.recent || []).forEach(function (r) {
        var row = document.createElement('div'); row.className = 'miniRow';
        var l = document.createElement('span'); l.textContent = r.class + ' · ' + r.code;
        var rt = document.createElement('small'); rt.textContent = r.present + ' present';
        row.appendChild(l); row.appendChild(rt); rec.appendChild(row);
      });
      var top = $('dashTop');
      top.innerHTML = (d.top && d.top.length) ? '' : '<p class="muted">No points yet.</p>';
      (d.top || []).forEach(function (t) {
        var row = document.createElement('div'); row.className = 'miniRow';
        var l = document.createElement('span'); l.textContent = t.name + ' · ' + t.class;
        var rt = document.createElement('small'); rt.textContent = t.total + ' pts';
        row.appendChild(l); row.appendChild(rt); top.appendChild(row);
      });
    } catch (ex) { fatal(ex.message); }
    await loadSettings();
  }

  async function loadSettings() {
    try {
      var st = await rpc('qz_settings_get', { p_token: token });
      $('weeksInput').value = st.term_weeks || '';
      $('stepInput').value = st.level_step || '250';
      markQuick('weeksQuick', 'weeks', $('weeksInput').value);
      markQuick('stepQuick', 'step', $('stepInput').value);
    } catch (ex) { /* the dashboard still works if this call fails */ }
  }

  function markQuick(rowId, attr, value) {
    Array.prototype.forEach.call($(rowId).children, function (b) {
      b.classList.toggle('on', String(b.dataset[attr]) === String(value));
    });
  }

  function settingsNote(text, ok) {
    var n = $('settingsNote');
    n.textContent = text;
    n.classList.remove('hidden');
    n.classList.toggle('ok', !!ok);
    if (ok) {
      setTimeout(function () { n.classList.add('hidden'); n.classList.remove('ok'); }, 4000);
    }
  }

  function nudgeNumber(id, delta, min, max) {
    var input = $(id);
    var n = parseInt(input.value, 10);
    if (isNaN(n)) { n = delta > 0 ? min : max; }
    else { n = n + delta; }
    input.value = Math.min(max, Math.max(min, n));
  }

  async function saveSetting(key, inputId, btnId) {
    var input = $(inputId), btn = $(btnId);
    var raw = String(input.value || '').trim();
    hideError($('settingsNote'));
    btn.disabled = true;
    try {
      await rpc('qz_setting_set', { p_token: token, p_key: key, p_value: raw });
      settingsNote(key === 'term_weeks'
        ? 'Saved. Term percentages now use ' + raw + ' study weeks.'
        : 'Saved. Each level now costs ' + raw + ' points.', true);
      await loadDashboard();
    } catch (ex) {
      settingsNote(ex.message, false);
    } finally {
      btn.disabled = false;
    }
  }

  $('weeksMinus').addEventListener('click', function () { nudgeNumber('weeksInput', -1, 1, 60); markQuick('weeksQuick', 'weeks', $('weeksInput').value); });
  $('weeksPlus').addEventListener('click', function () { nudgeNumber('weeksInput', 1, 1, 60); markQuick('weeksQuick', 'weeks', $('weeksInput').value); });
  $('weeksSave').addEventListener('click', function () { saveSetting('term_weeks', 'weeksInput', 'weeksSave'); });
  $('stepMinus').addEventListener('click', function () { nudgeNumber('stepInput', -25, 10, 100000); markQuick('stepQuick', 'step', $('stepInput').value); });
  $('stepPlus').addEventListener('click', function () { nudgeNumber('stepInput', 25, 10, 100000); markQuick('stepQuick', 'step', $('stepInput').value); });
  $('stepSave').addEventListener('click', function () { saveSetting('level_step', 'stepInput', 'stepSave'); });
  Array.prototype.forEach.call($('weeksQuick').children, function (b) {
    b.addEventListener('click', function () {
      $('weeksInput').value = b.dataset.weeks;
      markQuick('weeksQuick', 'weeks', b.dataset.weeks);
    });
  });
  Array.prototype.forEach.call($('stepQuick').children, function (b) {
    b.addEventListener('click', function () {
      $('stepInput').value = b.dataset.step;
      markQuick('stepQuick', 'step', b.dataset.step);
    });
  });

  $('togglePalettes').addEventListener('click', function () {
    var card = $('paletteCard');
    var opening = card.classList.contains('hidden');
    card.classList.toggle('hidden', !opening);
    if (opening) card.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });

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
      behaviors = await rpc('qz_behaviors', { p_token: token });
      renderClass();
      view('classView');
    } catch (ex) { fatal(ex.message); }
  }

  function renderClass() {
    loadMonth();
    var c = currentClass;
    $('className').textContent = c.name;
    var girls = c.students.filter(function (x) { return x.gender === 'girl'; }).length;
    var boys = c.students.filter(function (x) { return x.gender === 'boy'; }).length;
    var unknown = c.students.length - boys - girls;
    function pl(n, one, many) { return n + ' ' + (n === 1 ? one : many); }
    $('classHeadcount').textContent = pl(c.students.length, 'student', 'students') + '  •  ' +
      pl(boys, 'boy', 'boys') + '  •  ' + pl(girls, 'girl', 'girls') +
      (unknown > 0 ? '  •  ' + unknown + ' not set' : '');
    $('qCount').textContent = c.questions.length;
    $('studentCount').textContent = c.students.length;
    $('playHint').textContent = c.questions.length
      ? 'Start a live session for ' + c.name + '. Students join with the code.'
      : 'Add at least one question before you start a session.';
    $('startSessionBtn').disabled = !c.questions.length;

    applyTheme(classThemes[currentClass.id]);
    renderThemeRow();
    renderStudents();
    renderBehaviors();
    renderQuestions();
    renderSessions();
    resetQuestionForm();
  }

  async function loadMonth() {
    if (!currentClass) return;
    try {
      var d = await rpc('qz_month_view', { p_token: token, p_class_id: currentClass.id });
      $('monthName').textContent = d.month;
      var pick = (d.students || []).filter(function (x) { return x.id === d.pick_id; })[0];
      var box = $('monthPick');
      box.innerHTML = '';
      if (!pick) {
        box.innerHTML = '<p class="muted">No points this month yet.</p>';
      } else {
        var row = document.createElement('div');
        row.className = 'pickRow';
        row.appendChild(avatarFor(pick.name));
        var nm = document.createElement('div');
        nm.className = 'pickName';
        var b = document.createElement('b'); b.textContent = pick.name;
        var small = document.createElement('small'); small.textContent = 'Student of the month · ' + pick.points + ' points this month';
        nm.appendChild(b); nm.appendChild(small);
        row.appendChild(nm);
        box.appendChild(row);
      }
      var list = $('monthList');
      list.innerHTML = '';
      var students = d.students || [];
      if (!students.length) list.innerHTML = '<p class="muted">No students in this class yet.</p>';
      students.forEach(function (st, i) {
        var r = document.createElement('div');
        r.className = 'miniRow' + (st.id === d.pick_id ? ' on' : '');
        var l = document.createElement('span');
        l.textContent = (i + 1) + '. ' + st.name;
        var rt = document.createElement('small');
        rt.textContent = st.points + ' pts this month';
        r.appendChild(l); r.appendChild(rt);
        list.appendChild(r);
      });
    } catch (ex) { /* the card stays quiet if this call fails */ }
  }

  function renderThemeRow() {
    var row = $('themeRow');
    row.innerHTML = '';
    THEMES.forEach(function (t) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'themeChip' + (classThemes[currentClass.id] === t.key ? ' on' : '');
      var sw = document.createElement('span'); sw.className = 'sw'; sw.style.background = t.sw;
      b.appendChild(sw);
      b.appendChild(document.createTextNode(t.label));
      b.addEventListener('click', async function () {
        try {
          await rpc('qz_class_theme', { p_token: token, p_id: currentClass.id, p_theme: t.key });
          classThemes[currentClass.id] = t.key;
          applyTheme(t.key);
          renderThemeRow();
          renderClasses();
        } catch (ex) { alert(ex.message); }
      });
      row.appendChild(b);
    });
  }

  function renderPalettes() {
    var host = $('paletteList');
    if (!host) return;
    host.innerHTML = '';
    palettes.forEach(function (p) {
      var row = document.createElement('div');
      row.className = 'palRow';
      var sws = document.createElement('span'); sws.className = 'sws';
      [p.c1, p.c2, p.c3].forEach(function (c) {
        var d = document.createElement('i'); d.style.background = c; sws.appendChild(d);
      });
      var lbl = document.createElement('span'); lbl.className = 'lbl'; lbl.textContent = 'Palette ' + p.slot;
      row.appendChild(sws); row.appendChild(lbl);
      [['girl', 'Girls'], ['boy', 'Boys'], ['unused', 'Unused']].forEach(function (opt) {
        var b = document.createElement('button');
        b.type = 'button';
        b.className = 'chip' + (p.audience === opt[0] ? ' on' : '');
        b.textContent = opt[1];
        b.addEventListener('click', async function () {
          try {
            await rpc('qz_palette_set', { p_token: token, p_id: p.id, p_audience: opt[0] });
            palettes = await rpc('qz_palettes', { p_token: token });
            renderPalettes();
          } catch (ex) { alert(ex.message); }
        });
        row.appendChild(b);
      });
      host.appendChild(row);
    });
  }

  function renderRules() {
    var host = $('ruleList');
    if (!host) return;
    host.innerHTML = '';
    if (!rules.length) {
      host.innerHTML = '<p class="muted">No rules yet. Add the first one below and the class will see it on the page where they enter the code.</p>';
      return;
    }
    rules.forEach(function (r) {
      var row = document.createElement('div');
      row.className = 'ruleItem' + (r.visible ? '' : ' off');
      var txt = document.createElement('div'); txt.className = 'txt';
      txt.appendChild(document.createTextNode(r.body));
      var small = document.createElement('small'); small.textContent = r.visible ? 'Showing' : 'Hidden';
      txt.appendChild(small);
      var acts = document.createElement('div'); acts.className = 'acts';
      function mk(label, cls, fn) {
        var b = document.createElement('button'); b.type = 'button'; b.className = 'btn small ' + cls; b.textContent = label;
        b.addEventListener('click', fn); return b;
      }
      acts.appendChild(mk('\u2191', 'ghost', function () { moveRule(r, -1); }));
      acts.appendChild(mk('\u2193', 'ghost', function () { moveRule(r, 1); }));
      acts.appendChild(mk(r.visible ? 'Hide' : 'Show', 'ghost', function () { saveRule(r, r.body, !r.visible); }));
      acts.appendChild(mk('Edit', 'ghost', function () { startRuleEdit(r); }));
      acts.appendChild(mk('Delete', 'danger', async function () {
        if (!confirm('Delete this rule?')) return;
        try { await rpc('qz_rule_delete', { p_token: token, p_id: r.id }); await loadRules(); } catch (ex) { alert(ex.message); }
      }));
      row.appendChild(txt); row.appendChild(acts);
      host.appendChild(row);
    });
  }

  async function loadRules() {
    rules = await rpc('qz_rules', { p_token: token });
    renderRules();
  }

  async function saveRule(rule, body, visible) {
    try {
      await rpc('qz_rule_update', { p_token: token, p_id: rule.id, p_body: body, p_visible: visible });
      await loadRules();
    } catch (ex) { alert(ex.message); }
  }

  async function moveRule(rule, dir) {
    try { await rpc('qz_rule_move', { p_token: token, p_id: rule.id, p_dir: dir }); await loadRules(); }
    catch (ex) { alert(ex.message); }
  }

  function startRuleEdit(rule) {
    ruleEditing = rule.id;
    $('ruleBody').value = rule.body;
    $('ruleSave').textContent = 'Save rule';
    $('ruleCancel').classList.remove('hidden');
    $('ruleForm').scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  $('ruleCancel').addEventListener('click', function () {
    ruleEditing = null;
    $('ruleBody').value = '';
    $('ruleSave').textContent = 'Add rule';
    $('ruleCancel').classList.add('hidden');
  });

  $('ruleForm').addEventListener('submit', async function (e) {
    e.preventDefault();
    hideError($('ruleError'));
    var body = $('ruleBody').value.trim();
    if (!body) { showError($('ruleError'), 'Type the rule.'); return; }
    try {
      if (ruleEditing) {
        await rpc('qz_rule_update', { p_token: token, p_id: ruleEditing, p_body: body, p_visible: true });
      } else {
        await rpc('qz_rule_add', { p_token: token, p_body: body });
      }
      $('ruleCancel').click();
      await loadRules();
    } catch (ex) { showError($('ruleError'), ex.message); }
  });

  var pasteRows = [];

  function parsePaste(text) {
    return String(text || '').split(/\r?\n/).map(function (line) {
      var raw = line.trim();
      if (!raw) return null;
      var name = raw, gender = null;
      var m = raw.match(/^(.*?)[\s,;:|\-\u2013\u2014]+(girl|boy|g|b|f|m)\.?\)?$/i)
           || raw.match(/^(.*?)\s*\((girl|boy|g|b|f|m)\)$/i);
      if (m) {
        var tag = m[2].toLowerCase();
        gender = (tag === 'g' || tag === 'girl' || tag === 'f') ? 'girl' : 'boy';
        name = m[1].trim();
      }
      if (!name) return null;
      return { name: name.slice(0, 24), gender: gender };
    }).filter(Boolean);
  }

  function renderPaste() {
    var box = $('pastePreview');
    box.innerHTML = '';
    var girls = 0, boys = 0, none = 0;
    pasteRows.forEach(function (r) {
      if (r.gender === 'girl') girls++;
      else if (r.gender === 'boy') boys++;
      else none++;
    });
    var head = document.createElement('p');
    head.style.cssText = 'margin:0 0 8px;font-weight:800';
    head.textContent = pasteRows.length + (pasteRows.length === 1 ? ' name' : ' names') + ' · ' + girls + ' girls · ' + boys + ' boys'
      + (none ? ' · ' + none + ' with no mark' : '');
    box.appendChild(head);
    pasteRows.forEach(function (r) {
      var row = document.createElement('div');
      row.className = 'pasteRow' + (r.gender ? '' : ' unmarked');
      var n = document.createElement('span');
      n.className = 'pn';
      n.textContent = r.name;
      row.appendChild(n);
      [['girl', 'G'], ['boy', 'B'], ['', 'no mark']].forEach(function (opt) {
        var b = document.createElement('button');
        b.type = 'button';
        b.className = 'chip' + ((r.gender || '') === opt[0] ? ' on' : '');
        b.textContent = opt[1];
        b.addEventListener('click', function () { r.gender = opt[0] || null; renderPaste(); });
        row.appendChild(b);
      });
      box.appendChild(row);
    });
    box.classList.remove('hidden');
    $('pasteAdd').classList.remove('hidden');
    $('pasteAdd').textContent = 'Add ' + pasteRows.length + (pasteRows.length === 1 ? ' student' : ' students')
      + ' to ' + (currentClass ? currentClass.name : 'this class');
  }

  $('pasteParse').addEventListener('click', function () {
    pasteRows = parsePaste($('pasteNames').value);
    hideError($('pasteNote'));
    if (!pasteRows.length) {
      $('pastePreview').classList.add('hidden');
      $('pasteAdd').classList.add('hidden');
      $('pasteNote').textContent = 'Paste one name per line first.';
      $('pasteNote').className = 'note bad';
      return;
    }
    renderPaste();
  });

  $('pasteAdd').addEventListener('click', async function () {
    if (!pasteRows.length || !currentClass) return;
    var btn = $('pasteAdd');
    btn.disabled = true;
    try {
      var res = await rpc('qz_students_add_many', { p_token: token, p_class_id: currentClass.id, p_students: pasteRows });
      var msg = res.added + (res.added === 1 ? ' student added.' : ' students added.');
      if (res.skipped && res.skipped.length) msg += ' Already in the class: ' + res.skipped.join(', ') + '.';
      $('pasteNames').value = '';
      pasteRows = [];
      $('pastePreview').classList.add('hidden');
      $('pasteAdd').classList.add('hidden');
      await openClass(currentClass.id);
      $('pasteNote').textContent = msg;
      $('pasteNote').className = 'note ok';
    } catch (ex) {
      $('pasteNote').textContent = ex.message;
      $('pasteNote').className = 'note bad';
    } finally {
      btn.disabled = false;
    }
  });

  function renderStudents() {
    var grid = $('studentGrid');
    grid.innerHTML = '';
    if (!currentClass.students.length) {
      grid.innerHTML = '<p class="muted">No students yet. Add their names, or let them join a session with their name.</p>';
    }
    currentClass.students.forEach(function (st) {
      var card = document.createElement('div');
      card.className = 'student';
      var nm = document.createElement('span'); nm.className = 'nm';
      var nmb = document.createElement('b'); nmb.textContent = st.name;
      nm.appendChild(nmb);
      if (st.sessions_count) {
        var sub = document.createElement('small');
        sub.textContent = st.present_count + ' / ' + st.sessions_count + ' present';
        nm.appendChild(sub);
      }
      var tot = document.createElement('span'); tot.className = 'tot'; tot.textContent = st.total;
      var rm = document.createElement('button'); rm.type = 'button'; rm.className = 'rm'; rm.textContent = '×';
      rm.title = 'Remove student';
      rm.addEventListener('click', async function (ev) {
        ev.stopPropagation();
        if (!confirm('Remove ' + st.name + ' and their points from this class?')) return;
        try { await rpc('qz_student_delete', { p_token: token, p_id: st.id }); await openClass(currentClass.id); }
        catch (ex) { alert(ex.message); }
      });
      var gp = document.createElement('button');
      gp.type = 'button';
      gp.className = 'gpill ' + (st.gender || 'none');
      gp.textContent = st.gender === 'girl' ? 'G' : (st.gender === 'boy' ? 'B' : '–');
      gp.title = 'Tap to change: girl, boy, no mark';
      gp.addEventListener('click', async function (ev) {
        ev.stopPropagation();
        var next = st.gender === 'girl' ? 'boy' : (st.gender === 'boy' ? '' : 'girl');
        try { await rpc('qz_student_gender', { p_token: token, p_student_id: st.id, p_gender: next }); await openClass(currentClass.id); }
        catch (ex) { alert(ex.message); }
      });
      card.appendChild(avatarFor(st.name, st.palette_c1));
      card.appendChild(nm); card.appendChild(gp); card.appendChild(tot); card.appendChild(rm);
      card.addEventListener('click', function () { openAward(st, null); });
      grid.appendChild(card);
    });
  }

  $('exportBtn').addEventListener('click', async function () {
    try {
      var data = await rpc('qz_attendance_matrix', { p_token: token, p_class_id: currentClass.id });
      var sessions = data.sessions || [];
      var rows = data.rows || [];
      function q(v) { v = String(v == null ? '' : v); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }
      var head = ['Student'].concat(sessions.map(function (x) {
        var d = new Date(x.at);
        return q(d.getDate() + '/' + (d.getMonth() + 1));
      })).concat(['Present', 'Sessions']);
      var lines = [head.join(',')];
      rows.forEach(function (r) {
        var marks = (r.marks || []).map(function (m) { return m ? 'P' : 'A'; });
        lines.push([q(r.name)].concat(marks).concat([r.present, sessions.length]).join(','));
      });
      var csv = '\ufeff' + lines.join('\r\n');
      var blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      var a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = (data.class_name || 'class') + ' attendance.csv';
      document.body.appendChild(a); a.click(); a.remove();
    } catch (ex) { alert(ex.message); }
  });

  $('closeAttBtn').addEventListener('click', async function () {
    if (!confirm('Close attendance? Everyone who did not check in will be marked absent.')) return;
    try {
      var res = await rpc('qz_attendance_close', { p_token: token, p_code: liveCode });
      await refreshHost();
      alert('Attendance closed. ' + res.absent_added + ' marked absent. The Drive sheet updates within 15 minutes.');
    } catch (ex) { alert(ex.message); }
  });

  Array.prototype.forEach.call($('studentGenderRow').children, function (b) {
    b.addEventListener('click', function () {
      newStudentGender = b.dataset.gender;
      Array.prototype.forEach.call($('studentGenderRow').children, function (x) {
        x.classList.toggle('on', x.dataset.gender === newStudentGender);
      });
    });
  });

  $('studentForm').addEventListener('submit', async function (e) {
    e.preventDefault();
    hideError($('studentError'));
    var name = $('studentName').value.trim();
    if (!name) { showError($('studentError'), 'Type the student name.'); return; }
    try {
      await rpc('qz_student_add', { p_token: token, p_class_id: currentClass.id, p_name: name, p_gender: newStudentGender });
      $('studentName').value = '';
      newStudentGender = null;
      Array.prototype.forEach.call($('studentGenderRow').children, function (x) { x.classList.remove('on'); });
      await openClass(currentClass.id);
    } catch (ex) { showError($('studentError'), ex.message); }
  });

  function renderBehaviors() {
    var host = $('behaviorList');
    host.innerHTML = '';
    if (!behaviors.length) { host.innerHTML = '<p class="muted">No behaviours yet. Add the first one below.</p>'; }
    behaviors.forEach(function (b) {
      var row = document.createElement('div'); row.className = 'item';
      var body = document.createElement('div'); body.className = 'body';
      var name = document.createElement('b'); name.textContent = b.name;
      var meta = document.createElement('span');
      meta.textContent = (b.kind === 'positive' ? '+' : '−') + b.points + ' • ' + b.kind;
      body.appendChild(name); body.appendChild(meta);
      var acts = document.createElement('div'); acts.className = 'acts';
      var edit = document.createElement('button'); edit.type = 'button'; edit.className = 'btn small ghost'; edit.textContent = 'Edit';
      edit.addEventListener('click', function () { startBehaviorEdit(b); });
      var del = document.createElement('button'); del.type = 'button'; del.className = 'btn small danger'; del.textContent = 'Delete';
      del.addEventListener('click', async function () {
        if (!confirm('Delete the behaviour "' + b.name + '"?')) return;
        try { await rpc('qz_behavior_delete', { p_token: token, p_id: b.id }); await openClass(currentClass.id); }
        catch (ex) { alert(ex.message); }
      });
      acts.appendChild(edit); acts.appendChild(del);
      row.appendChild(body); row.appendChild(acts);
      host.appendChild(row);
    });
  }

  function setBehaviorKind(kind) {
    bForm.kind = kind;
    Array.prototype.forEach.call($('behaviorKindRow').children, function (b) {
      b.classList.toggle('on', b.dataset.kind === kind);
    });
  }
  Array.prototype.forEach.call($('behaviorKindRow').children, function (b) {
    b.addEventListener('click', function () { setBehaviorKind(b.dataset.kind); });
  });

  function startBehaviorEdit(b) {
    bForm.id = b.id;
    $('behaviorName').value = b.name;
    $('behaviorPoints').value = b.points;
    setBehaviorKind(b.kind);
    $('behaviorSave').textContent = 'Save changes';
    $('behaviorCancel').classList.remove('hidden');
    $('behaviorForm').scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  function resetBehaviorForm() {
    bForm.id = null;
    $('behaviorName').value = '';
    $('behaviorPoints').value = '50';
    setBehaviorKind('positive');
    $('behaviorSave').textContent = 'Add behaviour';
    $('behaviorCancel').classList.add('hidden');
  }
  $('behaviorCancel').addEventListener('click', resetBehaviorForm);

  $('behaviorForm').addEventListener('submit', async function (e) {
    e.preventDefault();
    hideError($('behaviorError'));
    var name = $('behaviorName').value.trim();
    var points = parseInt($('behaviorPoints').value, 10);
    if (!name) { showError($('behaviorError'), 'Type a behaviour name.'); return; }
    if (!points || points < 1) { showError($('behaviorError'), 'Points must be 1 or more.'); return; }
    try {
      if (bForm.id) {
        await rpc('qz_behavior_update', { p_token: token, p_id: bForm.id, p_name: name, p_points: points, p_kind: bForm.kind });
      } else {
        await rpc('qz_behavior_add', { p_token: token, p_name: name, p_points: points, p_kind: bForm.kind });
      }
      resetBehaviorForm();
      await openClass(currentClass.id);
    } catch (ex) { showError($('behaviorError'), ex.message); }
  });

  function renderQuestions() {
    var list = $('questionList');
    list.innerHTML = '';
    if (!currentClass.questions.length) {
      list.innerHTML = '<p class="muted">No questions yet. Add the first one below.</p>';
    }
    currentClass.questions.forEach(function (q, i) {
      var row = document.createElement('div'); row.className = 'item';
      var body = document.createElement('div'); body.className = 'body';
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
  }

  function renderSessions() {
    var sessions = $('sessionList');
    sessions.innerHTML = '';
    if (!currentClass.sessions.length) { sessions.innerHTML = '<p class="muted">No sessions played yet.</p>'; }
    currentClass.sessions.forEach(function (s) {
      var row = document.createElement('div'); row.className = 'item';
      var body = document.createElement('div'); body.className = 'body';
      var b = document.createElement('b'); b.textContent = 'Code ' + s.code + ' • ' + new Date(s.created_at).toLocaleDateString();
      var s2 = document.createElement('span');
      s2.textContent = s.players + ' players • ' + (s.present || 0) + ' present' +
        (s.top.length ? ' • winner: ' + s.top[0].name + ' (' + s.top[0].score + ')' : '');
      body.appendChild(b); body.appendChild(s2);
      row.appendChild(body);
      sessions.appendChild(row);
    });
  }

  $('backBtn').addEventListener('click', function () {
    if (pollId) { clearInterval(pollId); pollId = null; }
    applyTheme('teal');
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
    if (!confirm('Delete ' + currentClass.name + ' with all its students, questions and results? This cannot be undone.')) return;
    try {
      await rpc('qz_class_delete', { p_token: token, p_id: currentClass.id });
      boot();
    } catch (ex) { alert(ex.message); }
  });

  // ---- question form ----
  function resetQuestionForm() {
    qForm = { kind: 'mcq', options: ['', ''], correct: 0, seconds: 20, editing: null };
    $('formTitle').textContent = 'Add a question';
    $('saveQBtn').textContent = 'Save question';
    $('cancelEditBtn').classList.add('hidden');
    $('qBody').value = '';
    renderKind(); renderOptions(); renderSeconds();
  }

  function renderKind() {
    Array.prototype.forEach.call($('kindRow').children, function (b) {
      b.classList.toggle('on', b.dataset.kind === qForm.kind);
    });
    $('addOptionBtn').classList.toggle('hidden', qForm.kind === 'tf');
  }

  function renderOptions() {
    var host = $('optionRows');
    host.innerHTML = '';
    qForm.options.forEach(function (text, i) {
      var row = document.createElement('div'); row.className = 'opt-edit';
      var pick = document.createElement('button');
      pick.type = 'button';
      pick.className = 'chip pick' + (qForm.correct === i ? ' on' : '');
      pick.textContent = qForm.correct === i ? 'Correct' : 'Mark';
      pick.addEventListener('click', function () { qForm.correct = i; renderOptions(); });
      var input = document.createElement('input');
      input.type = 'text';
      input.value = text;
      input.placeholder = 'Answer ' + (i + 1);
      input.addEventListener('input', function () { qForm.options[i] = input.value; });
      row.appendChild(pick); row.appendChild(input);
      if (qForm.kind === 'mcq' && qForm.options.length > 2) {
        var rm = document.createElement('button');
        rm.type = 'button'; rm.className = 'btn small danger'; rm.textContent = '×';
        rm.addEventListener('click', function () {
          qForm.options.splice(i, 1);
          if (qForm.correct >= qForm.options.length) qForm.correct = qForm.options.length - 1;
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
      b.className = 'chip' + (qForm.seconds === s ? ' on' : '');
      b.textContent = s + 's';
      b.addEventListener('click', function () { qForm.seconds = s; renderSeconds(); });
      host.appendChild(b);
    });
  }

  Array.prototype.forEach.call($('kindRow').children, function (b) {
    b.addEventListener('click', function () {
      qForm.kind = b.dataset.kind;
      if (qForm.kind === 'tf') { qForm.options = ['True', 'False']; qForm.correct = 0; }
      else if (qForm.options.length < 2 || qForm.options[0] === 'True') { qForm.options = ['', '']; qForm.correct = 0; }
      renderKind(); renderOptions();
    });
  });

  $('addOptionBtn').addEventListener('click', function () {
    if (qForm.options.length >= 4) return;
    qForm.options.push('');
    renderOptions();
  });

  function startEdit(q) {
    qForm = { kind: q.kind, options: q.options.slice(), correct: q.correct, seconds: q.seconds, editing: q.id };
    $('formTitle').textContent = 'Edit question ' + (q.position + 1);
    $('saveQBtn').textContent = 'Save changes';
    $('cancelEditBtn').classList.remove('hidden');
    $('qBody').value = q.body;
    renderKind(); renderOptions(); renderSeconds();
    $('questionForm').scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  $('cancelEditBtn').addEventListener('click', resetQuestionForm);

  $('questionForm').addEventListener('submit', async function (e) {
    e.preventDefault();
    hideError($('qError'));
    var body = $('qBody').value.trim();
    var options = qForm.options.map(function (o) { return String(o).trim(); });
    if (!body) { showError($('qError'), 'Type the question.'); return; }
    if (options.some(function (o) { return !o; })) { showError($('qError'), 'Fill in every answer, or remove the empty one.'); return; }
    $('saveQBtn').disabled = true;
    try {
      if (qForm.editing) {
        await rpc('qz_update_question', {
          p_token: token, p_id: qForm.editing, p_kind: qForm.kind, p_body: body,
          p_options: options, p_correct: qForm.correct, p_seconds: qForm.seconds
        });
      } else {
        await rpc('qz_add_question', {
          p_token: token, p_class_id: currentClass.id, p_kind: qForm.kind, p_body: body,
          p_options: options, p_correct: qForm.correct, p_seconds: qForm.seconds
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

  // ---- award sheet ----
  function openAward(student, sessionCode) {
    awardStudent = { id: student.id, name: student.name, session: sessionCode, total: student.total };
    $('awardSheet').classList.remove('hidden');
    $('awardWho').textContent = student.name;
    $('awardTotal').textContent = 'Class total: ' + student.total;
    $('awardDone').classList.add('hidden');
    renderAwardList();
  }

  function renderAwardList() {
    var host = $('awardList');
    host.innerHTML = '';
    ['positive', 'negative'].forEach(function (kind) {
      var group = behaviors.filter(function (b) { return b.kind === kind; });
      if (!group.length) return;
      var h = document.createElement('p');
      h.className = 'qnum';
      h.style.marginTop = '14px';
      h.textContent = kind === 'positive' ? 'Positive' : 'Negative';
      host.appendChild(h);
      var wrap = document.createElement('div');
      wrap.className = 'beh';
      group.forEach(function (b) {
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'chip ' + (kind === 'positive' ? 'pos' : 'neg');
        btn.textContent = b.name + '  ' + (kind === 'positive' ? '+' : '−') + b.points;
        btn.addEventListener('click', function () { giveAward(b); });
        wrap.appendChild(btn);
      });
      host.appendChild(wrap);
    });
  }

  async function giveAward(behavior) {
    if (!awardStudent) return;
    try {
      var res = await rpc('qz_award', {
        p_token: token, p_student_id: awardStudent.id, p_behavior_id: behavior.id,
        p_session_code: awardStudent.session || ''
      });
      var done = $('awardDone');
      done.className = 'note ' + (res.points > 0 ? 'ok' : 'bad');
      done.textContent = (res.points > 0 ? '+' : '−') + Math.abs(res.points) + ' for ' + res.label + '. New total: ' + res.total;
      done.classList.remove('hidden');
      awardStudent.total = res.total;
      $('awardTotal').textContent = 'Class total: ' + res.total;
      clearTimeout(awardCloseTimer);
      awardCloseTimer = setTimeout(function () {
        awardStudent = null;
        $('awardSheet').classList.add('hidden');
      }, 1400);
      if (liveCode && hostState) { await refreshHost(); }
      else if (currentClass) {
        var refreshed = await rpc('qz_class', { p_token: token, p_id: currentClass.id });
        currentClass = refreshed;
        applyTheme(classThemes[currentClass.id]);
    renderThemeRow();
    renderStudents();
      }
    } catch (ex) {
      var done = $('awardDone');
      done.className = 'note bad';
      done.textContent = ex.message;
      done.classList.remove('hidden');
    }
  }

  $('awardClose').addEventListener('click', function () {
    clearTimeout(awardCloseTimer);
    awardStudent = null;
    $('awardSheet').classList.add('hidden');
  });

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
    $('livePlayersPill').textContent = s.players_count;

    var chips = $('playerChips');
    chips.innerHTML = '';
    if (!s.players.length) {
      chips.innerHTML = '<span class="muted">Nobody yet. Read the code out to the class.</span>';
    }
    s.players.forEach(function (p) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'player';
      btn.style.cssText = 'border:none;font:inherit;cursor:pointer';
      btn.appendChild(avatarFor(p.name, p.palette_c1));
      btn.appendChild(document.createTextNode(p.name + (p.score ? ' • ' + p.score : '')));
      btn.addEventListener('click', function () {
        openAward({ id: p.student_id, name: p.name, total: 0 }, s.code);
      });
      chips.appendChild(btn);
    });

    renderAttendance(s);

    var isLobby = s.status === 'lobby';
    var isEnded = s.status === 'ended';
    $('playersCard').classList.toggle('hidden', isEnded);
    $('attendanceCard').classList.toggle('hidden', isEnded);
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
      if (s.status === 'reveal' && i === q.correct) row.classList.add('is-correct');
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

  function renderAttendance(s) {
    var rows = s.attendance || [];
    var present = rows.filter(function (r) { return r.present; }).length;
    $('attPill').textContent = present + ' / ' + rows.length + ' present';
    var host = $('attChips');
    host.innerHTML = '';
    if (!rows.length) {
      host.innerHTML = '<span class="muted">No students in this class yet. Add them in the class screen.</span>';
    }
    rows.forEach(function (r) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'chip ' + (r.present ? 'pos' : '');
      b.style.cssText = 'border:none;font:inherit;cursor:pointer;' + (r.present ? '' : 'background:#f1f3f4;color:#8a9aa1');
      b.textContent = (r.present ? '✓ ' : '○ ') + r.name;
      b.addEventListener('click', function () { toggleAttendance(r); });
      host.appendChild(b);
    });
  }

  async function toggleAttendance(row) {
    try {
      await rpc('qz_attendance_set', {
        p_token: token, p_code: liveCode, p_student_id: row.student_id, p_present: !row.present
      });
      await refreshHost();
    } catch (ex) { alert(ex.message); }
  }

  function fillBoard(list, rows) {
    list.innerHTML = '';
    (rows || []).forEach(function (p, i) {
      var li = document.createElement('li');
      var r = document.createElement('span'); r.className = 'rank'; r.textContent = i + 1;
      var cell = document.createElement('span'); cell.className = 'nmcell';
      cell.appendChild(avatarFor(p.name));
      var n = document.createElement('span'); n.textContent = p.name;
      cell.appendChild(n);
      var s = document.createElement('span'); s.className = 'sc'; s.textContent = p.score;
      li.appendChild(r); li.appendChild(cell); li.appendChild(s);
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

  boot();
})();
