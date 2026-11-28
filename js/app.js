/* DartTracker UI: terminal-style scoreboard on top of DartEngine. */
(function () {
  'use strict';

  const E = window.DartEngine;
  const STORE_KEY = 'darttracker.v1';
  const THEMES = ['green', 'amber', 'white'];
  const THEME_COLOURS = { green: '#020b04', amber: '#0b0602', white: '#05070a' };

  const $ = (sel) => document.querySelector(sel);
  const board = $('#board');
  const entry = $('#entry');
  const form = $('#entryForm');
  const messagesEl = $('#messages');
  const promptLabel = $('#promptLabel');
  const keypad = $('#keypad');
  const setupDlg = $('#setup');
  const helpDlg = $('#help');

  const coarse = window.matchMedia('(pointer: coarse)').matches;

  // ---------- persisted app state ----------
  let saved = load() || {};
  let config = saved.config || null;
  let log = saved.log || [];          // raw turn strings, replayed through the engine
  let acked = saved.acked || 0;       // completed legs the players have dismissed
  let prefs = Object.assign({ theme: 'green', keypad: coarse }, saved.prefs);
  let state = null;
  let messages = [];

  function load() {
    try { return JSON.parse(localStorage.getItem(STORE_KEY)); } catch { return null; }
  }
  function save() {
    localStorage.setItem(STORE_KEY, JSON.stringify({ config, log, acked, prefs }));
  }

  function rebuild() {
    state = E.replay(config, log.map(E.parseTurn));
    if (state.replayError) {
      // Corrupt log: drop everything after the bad entry.
      const n = Number(/Entry (\d+)/.exec(state.replayError)[1]) - 1;
      log = log.slice(0, n);
      state = E.replay(config, log.map(E.parseTurn));
    }
    acked = Math.min(acked, state.completedLegs.length);
  }

  const lastLeg = () => state.completedLegs[state.completedLegs.length - 1];
  // A finished leg stays on screen until dismissed; the final leg of a match stays forever.
  const pendingLeg = () => (state.completedLegs.length > acked || state.matchWinner !== null ? lastLeg() : null);
  const name = (i) => config.players[i];

  // ---------- messages ----------
  function say(text, cls = '') {
    messages.push({ text, cls });
    messages = messages.slice(-3);
    renderMessages();
  }
  function renderMessages() {
    messagesEl.innerHTML = '';
    messages.forEach((m, i) => {
      const div = document.createElement('div');
      div.className = 'msg ' + m.cls + (i < messages.length - 1 ? ' old' : '');
      div.textContent = m.text;
      messagesEl.appendChild(div);
    });
  }

  // ---------- rendering ----------
  const fmtAvg = (v) => v.toFixed(1);
  function esc(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function matchInfoText() {
    const parts = [`${config.start}`, config.doubleOut ? 'DOUBLE OUT' : 'STRAIGHT OUT'];
    if (config.setsToWin > 1) parts.push(`FIRST TO ${config.setsToWin} SETS / ${config.legsToWin} LEGS`);
    else parts.push(`FIRST TO ${config.legsToWin} LEG${config.legsToWin > 1 ? 'S' : ''}`);
    const leg = pendingLeg() || state.leg;
    if (state.matchWinner === null || pendingLeg()) {
      parts.push(config.setsToWin > 1 ? `SET ${leg.setNo} LEG ${leg.legInSet}` : `LEG ${leg.legInSet}`);
    }
    return parts.join(' · ');
  }

  function render() {
    const leg = pendingLeg() || state.leg;
    const finished = !!pendingLeg() || state.matchWinner !== null;
    $('#matchInfo').textContent = matchInfoText();
    board.style.setProperty('--cols', config.players.length);

    board.innerHTML = config.players.map((pName, p) => {
      const turns = leg.turns.filter((t) => t.player === p);
      const isActive = !finished && state.current === p;
      const isWinner = leg.winner === p;
      const tally = (config.setsToWin > 1 ? `S${state.sets[p]} ` : '') + `L${state.legs[p]}`;
      const ls = E.legStats(leg, p);
      const st = state.stats[p];
      const rem = leg.remaining[p];
      const rows = turns.map((t, i) => {
        const cls = [t.bust ? 'bust' : '', t.checkout ? 'out' : '', t.scored >= 100 ? 'ton' : ''].join(' ');
        const sc = t.bust ? 'BUST' : t.scored;
        const det = t.bust && !t.detail ? `(${t.attempted})` : t.detail;
        return `<tr class="${cls}"><td class="n">${i + 1}</td><td class="det">${esc(det)}</td>` +
               `<td class="sc">${sc}</td><td>${t.remaining}</td></tr>`;
      }).join('');
      return `
        <section class="player${isActive ? ' active' : ''}${isWinner ? ' winner' : ''}">
          <div class="name"><span>${esc(pName)}</span><span class="tally">${tally}</span></div>
          <div class="remaining${rem === 0 ? ' done' : ''}">${rem === 0 ? 'OUT' : rem}</div>
          <div class="sheet"><table>
            <thead><tr><th></th><th></th><th>SCORE</th><th>LEFT</th></tr></thead>
            <tbody><tr><td class="n"></td><td class="det"></td><td class="sc"></td><td>${config.start}</td></tr>${rows}</tbody>
          </table></div>
          <div class="stats">
            <span>AVG <b>${fmtAvg(E.average(st.points, st.darts))}</b></span>
            <span>LEG <b>${fmtAvg(ls.avg)}</b></span>
            <span>DARTS <b>${ls.darts}</b></span>
            <span>HI <b>${st.high}</b></span>
          </div>
        </section>`;
    }).join('');

    board.querySelectorAll('.sheet').forEach((s) => { s.scrollTop = s.scrollHeight; });

    if (state.matchWinner !== null) promptLabel.textContent = 'MATCH OVER>';
    else if (pendingLeg()) promptLabel.textContent = 'NEXT LEG>';
    else promptLabel.textContent = `${name(state.current)}>`;
    renderMessages();
  }

  // ---------- actions ----------
  function startMatch(newConfig) {
    config = newConfig;
    log = [];
    acked = 0;
    messages = [];
    rebuild();
    save();
    render();
    say(`GAME ON! ${name(state.current)} TO THROW FIRST.`);
  }

  function ackLeg() {
    if (state.matchWinner !== null) { say(`${name(state.matchWinner)} WON THE MATCH. TYPE REMATCH OR NEW.`); return; }
    if (!pendingLeg()) return;
    acked = state.completedLegs.length;
    save();
    render();
    say(`LEG ${state.leg.legInSet}${config.setsToWin > 1 ? ` OF SET ${state.leg.setNo}` : ''} - ${name(state.current)} THROWS FIRST.`);
  }

  function undo() {
    if (!log.length) { say('NOTHING TO UNDO.', 'err'); return; }
    const raw = log.pop();
    rebuild();
    // If the undone turn was a checkout, show the reopened leg straight away.
    acked = Math.min(acked, state.completedLegs.length);
    save();
    render();
    say(`UNDONE: ${name(state.current)} "${raw}".`);
  }

  function submitTurn(raw) {
    if (state.matchWinner !== null) { say('MATCH IS OVER. TYPE NEW OR REMATCH.', 'err'); return; }
    const turn = E.parseTurn(raw);
    if (turn.error) { say(turn.error.toUpperCase(), 'err'); return false; }
    if (pendingLeg()) acked = state.completedLegs.length; // typing a score skips the leg summary
    const p = state.current;
    const leg = state.leg;
    const rec = E.applyTurn(state, config, turn);
    if (rec.error) { say(rec.error.toUpperCase(), 'err'); return false; }
    log.push(raw);
    save();

    const desc = rec.detail ? `${rec.detail} = ` : '';
    if (rec.bust) {
      say(`${name(p)}: ${rec.detail ? rec.detail + ' ' : ''}(${rec.attempted}) BUST! STILL ${rec.remaining}.`, 'err');
    } else if (rec.checkout) {
      let msg = `GAME SHOT! ${name(p)} CHECKS OUT ${rec.scored}`;
      msg += rec.detail ? ` (${rec.detail})` : '';
      if (state.matchWinner !== null) {
        const score = config.setsToWin > 1 ? state.sets : leg.wonSet ? lastSetLegs(leg) : state.legs;
        msg += ` - *** ${name(p)} WINS THE MATCH ${score.join('-')} ***  TYPE REMATCH OR NEW.`;
      } else if (leg.wonSet) {
        msg += ` - WINS SET ${leg.setNo}! [ENTER] FOR NEXT LEG.`;
      } else {
        msg += ` - WINS THE LEG! [ENTER] FOR NEXT LEG.`;
      }
      say(msg);
    } else {
      say(`${name(p)}: ${desc}${rec.scored}${rec.scored === 180 ? ' - ONE HUNDRED AND EIGHTY!' : ''}, ${rec.remaining} LEFT.`);
    }
    render();
    return true;
  }

  // Leg score of the set just won (legs reset to 0 after a set, so count from history).
  function lastSetLegs(leg) {
    const counts = config.players.map(() => 0);
    state.completedLegs.filter((l) => l.setNo === leg.setNo).forEach((l) => counts[l.winner]++);
    return counts;
  }

  function handleLine(rawInput) {
    const raw = rawInput.trim().replace(/\s+/g, ' ').toUpperCase();
    const cmd = raw.toLowerCase();
    if (raw === '') { if (pendingLeg()) ackLeg(); return true; }
    if (cmd === 'u' || cmd === 'undo') { undo(); return true; }
    if (cmd === 'new') { openSetup(); return true; }
    if (cmd === 'rematch') { startMatch(config); return true; }
    if (cmd === 'help' || cmd === '?' || cmd === 'h') { helpDlg.showModal(); return true; }
    return submitTurn(raw) !== false;
  }

  // Grow the input with its text so the block cursor sits right after it.
  function sizeEntry() {
    entry.style.width = Math.max(1, entry.value.length + 0.5) + 'ch';
  }
  entry.addEventListener('input', sizeEntry);
  form.addEventListener('click', () => { if (!entry.readOnly) entry.focus(); });

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    if (handleLine(entry.value)) entry.value = '';
    else if (!entry.readOnly) entry.select();
    sizeEntry();
  });

  // ---------- keypad ----------
  function keypadPress(key) {
    let v = entry.value;
    const last = v.slice(-1);
    switch (key) {
      case 'ENTER': form.requestSubmit(); return;
      case 'UNDO': undo(); return;
      case 'BACK': v = v.slice(0, -1); break;
      case 'CLEAR': v = ''; break;
      case 'SPACE': if (v && last !== ' ') v += ' '; break;
      case 'D': case 'T':
        if (last === 'D' || last === 'T') v = v.slice(0, -1);
        v += key;
        break;
      case 'B':
        if (last === 'T') v = v.slice(0, -1); // no treble bull
        v += 'B ';
        break;
      default: v += key; // digits
    }
    entry.value = v;
    sizeEntry();
  }
  keypad.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-key]');
    if (!btn) return;
    keypadPress(btn.dataset.key);
    if (navigator.vibrate) navigator.vibrate(8);
  });

  function applyKeypadPref() {
    keypad.hidden = !prefs.keypad;
    entry.readOnly = prefs.keypad && coarse;   // stop the phone keyboard popping up
    entry.inputMode = prefs.keypad ? 'none' : 'text';
    $('#btnKeypad').textContent = prefs.keypad ? '[KEYBOARD]' : '[KEYPAD]';
  }

  // ---------- theme ----------
  function applyTheme() {
    document.documentElement.dataset.theme = prefs.theme;
    document.querySelector('meta[name="theme-color"]').content = THEME_COLOURS[prefs.theme];
  }

  // ---------- setup dialog ----------
  const playerInputs = $('#playerInputs');
  const setupForm = $('#setupForm');

  function playerRow(i, value) {
    const label = document.createElement('label');
    label.innerHTML = `<span>P${i + 1}</span><input type="text" maxlength="14" required>`;
    label.querySelector('input').value = value;
    return label;
  }
  function openSetup() {
    const names = config ? config.players : ['PLAYER 1', 'PLAYER 2'];
    playerInputs.innerHTML = '';
    names.forEach((n, i) => playerInputs.appendChild(playerRow(i, n)));
    if (config) {
      setupForm.start.value = String(config.start);
      setupForm.doubleOut.checked = config.doubleOut;
      setupForm.legsToWin.value = config.legsToWin;
      setupForm.setsToWin.value = config.setsToWin;
    }
    $('#cancelSetup').hidden = !config;
    updatePlayerButtons();
    setupDlg.showModal();
  }
  function updatePlayerButtons() {
    const n = playerInputs.children.length;
    $('#addPlayer').disabled = n >= 4;
    $('#removePlayer').disabled = n <= 1;
  }
  $('#addPlayer').addEventListener('click', () => {
    const n = playerInputs.children.length;
    if (n < 4) playerInputs.appendChild(playerRow(n, `PLAYER ${n + 1}`));
    updatePlayerButtons();
  });
  $('#removePlayer').addEventListener('click', () => {
    if (playerInputs.children.length > 1) playerInputs.lastElementChild.remove();
    updatePlayerButtons();
  });
  $('#cancelSetup').addEventListener('click', () => setupDlg.close());
  setupDlg.addEventListener('cancel', (e) => { if (!config) e.preventDefault(); });
  setupForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const inProgress = config && log.length && state.matchWinner === null;
    if (inProgress && !confirm('Abandon the current match?')) return;
    const clamp = (v) => Math.max(1, Math.min(11, Number(v) || 1));
    const players = [...playerInputs.querySelectorAll('input')].map((inp, i) => inp.value.trim().toUpperCase() || `PLAYER ${i + 1}`);
    setupDlg.close();
    startMatch({
      start: Number(setupForm.start.value),
      players,
      doubleOut: setupForm.doubleOut.checked,
      legsToWin: clamp(setupForm.legsToWin.value),
      setsToWin: clamp(setupForm.setsToWin.value),
    });
  });

  // ---------- top bar ----------
  $('#btnNew').addEventListener('click', openSetup);
  $('#btnHelp').addEventListener('click', () => helpDlg.showModal());
  $('#btnTheme').addEventListener('click', () => {
    prefs.theme = THEMES[(THEMES.indexOf(prefs.theme) + 1) % THEMES.length];
    applyTheme();
    save();
  });
  $('#btnKeypad').addEventListener('click', () => {
    prefs.keypad = !prefs.keypad;
    applyKeypadPref();
    save();
    if (!prefs.keypad) entry.focus();
  });

  // Keep the prompt focused on desktop so you can just type.
  document.addEventListener('keydown', (e) => {
    if (document.querySelector('dialog[open]') || e.ctrlKey || e.metaKey || e.altKey) return;
    if (document.activeElement !== entry && e.key.length === 1) entry.focus();
  });
  for (const dlg of [setupDlg, helpDlg]) {
    dlg.addEventListener('close', () => { if (!coarse) entry.focus(); });
  }

  // ---------- boot ----------
  applyTheme();
  applyKeypadPref();
  if (config) {
    rebuild();
    render();
    say(state.matchWinner !== null ? 'MATCH OVER. TYPE REMATCH OR NEW.' : `WELCOME BACK. ${name(state.current)} TO THROW.`);
  } else {
    openSetup();
  }
  if (!coarse) entry.focus();

  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
})();
