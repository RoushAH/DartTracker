/*
 * DartTracker rules engine.
 * Pure functions only: parse input, evaluate a turn, replay a match from its log.
 * Works in the browser (window.DartEngine) and in Node (module.exports) for tests.
 */
(function (root) {
  'use strict';

  // Totals that cannot be scored with three darts.
  const IMPOSSIBLE_TOTALS = new Set([163, 166, 169, 172, 173, 175, 176, 178, 179]);
  // Totals at or below 170 that cannot be finished with a double.
  const BOGEY_FINISHES = new Set([159, 162, 163, 165, 166, 168, 169]);

  const SINGLE_BULL = new Set(['B', 'SB', 'BULL', 'OB', '25']);
  const DOUBLE_BULL = new Set(['DB', 'BB', 'D25', 'DBULL', 'BE', '50']);
  const MISS = new Set(['0', 'M', 'X', 'MISS', 'S0']);

  function dartLabel(d) {
    if (d.v === 0) return '0';
    if (d.v === 25) return d.m === 2 ? 'DB' : 'B';
    return (d.m === 3 ? 'T' : d.m === 2 ? 'D' : '') + d.v;
  }

  function parseDart(token) {
    const t = token.toUpperCase();
    if (MISS.has(t)) return { m: 1, v: 0 };
    if (SINGLE_BULL.has(t)) return { m: 1, v: 25 };
    if (DOUBLE_BULL.has(t)) return { m: 2, v: 25 };
    const match = /^([SDT]?)(\d{1,2})$/.exec(t);
    if (!match) return { error: `"${token}" isn't a dart I recognise` };
    const v = Number(match[2]);
    if (v < 1 || v > 20) return { error: `"${token}": numbers run 1-20 (use B / DB for bull)` };
    const m = match[1] === 'T' ? 3 : match[1] === 'D' ? 2 : 1;
    return { m, v };
  }

  /**
   * Parse a line of score input.
   * "110"          -> { type: 'total', value: 110 }
   * "T20 D20 10"   -> { type: 'darts', darts: [...] }
   * Returns { error } on bad input.
   */
  function parseTurn(raw) {
    const tokens = String(raw).trim().split(/[\s,]+/).filter(Boolean);
    if (tokens.length === 0) return { error: 'Nothing entered' };
    if (tokens.length === 1 && /^\d+$/.test(tokens[0])) {
      const value = Number(tokens[0]);
      if (value > 180) return { error: `${value}? Max for three darts is 180` };
      if (IMPOSSIBLE_TOTALS.has(value)) return { error: `${value} can't be scored with three darts` };
      return { type: 'total', value };
    }
    if (tokens.length > 3) return { error: 'Three darts max per turn' };
    const darts = [];
    for (const tok of tokens) {
      const d = parseDart(tok);
      if (d.error) return d;
      darts.push(d);
    }
    return { type: 'darts', darts };
  }

  function isFinishable(value) {
    return value <= 170 && !BOGEY_FINISHES.has(value);
  }

  /**
   * Evaluate a parsed turn against the player's remaining score.
   * Returns { scored, bust, checkout, darts, detail } or { error }.
   */
  function evaluateTurn(remaining, turn, doubleOut) {
    if (turn.type === 'total') {
      const after = remaining - turn.value;
      const bust =
        after < 0 ||
        (doubleOut && after === 1) ||
        (after === 0 && doubleOut && !isFinishable(turn.value));
      return {
        scored: bust ? 0 : turn.value,
        attempted: turn.value,
        bust,
        checkout: !bust && after === 0,
        darts: 3,
        detail: '',
      };
    }

    let rem = remaining;
    let scored = 0;
    for (let i = 0; i < turn.darts.length; i++) {
      const d = turn.darts[i];
      const val = d.m * d.v;
      const after = rem - val;
      const labels = turn.darts.slice(0, i + 1).map(dartLabel).join(' ');
      if (after < 0 || (doubleOut && after === 1) || (after === 0 && doubleOut && d.m !== 2)) {
        return { scored: 0, attempted: scored + val, bust: true, checkout: false, darts: 3, detail: labels };
      }
      rem = after;
      scored += val;
      if (rem === 0) {
        if (i < turn.darts.length - 1) {
          return { error: `That's game on dart ${i + 1} (${labels}) - drop the extra dart(s)` };
        }
        return { scored, attempted: scored, bust: false, checkout: true, darts: i + 1, detail: labels };
      }
    }
    return {
      scored,
      attempted: scored,
      bust: false,
      checkout: false,
      darts: 3,
      detail: turn.darts.map(dartLabel).join(' '),
    };
  }

  function emptyStats() {
    return { points: 0, darts: 0, high: 0, tons: 0, ton40s: 0, max180s: 0, bestCheckout: 0, legsWon: 0 };
  }

  function newLeg(config, number, setNo, legInSet) {
    const n = config.players.length;
    const starter = number % n;
    return {
      number,
      setNo,
      legInSet,
      starter,
      turns: [],
      remaining: config.players.map(() => config.start),
      winner: null,
    };
  }

  /**
   * Rebuild the whole match from config + turn log.
   * Log entries are parsed turns (output of parseTurn).
   */
  function replay(config, log) {
    const n = config.players.length;
    const state = {
      sets: config.players.map(() => 0),
      legs: config.players.map(() => 0),
      stats: config.players.map(emptyStats),
      completedLegs: [],
      leg: newLeg(config, 0, 1, 1),
      current: 0,
      matchWinner: null,
    };

    for (let i = 0; i < log.length; i++) {
      const res = applyTurn(state, config, log[i]);
      if (res.error) {
        // A stored log should never be invalid; stop rather than corrupt the state.
        state.replayError = `Entry ${i + 1}: ${res.error}`;
        break;
      }
    }
    return state;
  }

  /** Apply one turn to the state (mutates). Returns the turn record or { error }. */
  function applyTurn(state, config, turn) {
    if (state.matchWinner !== null) return { error: 'Match is over - type NEW for another' };
    const n = config.players.length;
    const p = state.current;
    const leg = state.leg;
    const before = leg.remaining[p];
    const res = evaluateTurn(before, turn, config.doubleOut);
    if (res.error) return res;

    const after = before - res.scored;
    leg.remaining[p] = after;
    const record = {
      player: p,
      scored: res.scored,
      attempted: res.attempted,
      remaining: after,
      bust: res.bust,
      checkout: res.checkout,
      darts: res.darts,
      detail: res.detail,
    };
    leg.turns.push(record);

    const st = state.stats[p];
    st.points += res.scored;
    st.darts += res.darts;
    st.high = Math.max(st.high, res.scored);
    if (res.scored === 180) st.max180s++;
    else if (res.scored >= 140) st.ton40s++;
    else if (res.scored >= 100) st.tons++;

    if (res.checkout) {
      st.bestCheckout = Math.max(st.bestCheckout, res.scored);
      st.legsWon++;
      leg.winner = p;
      state.completedLegs.push(leg);
      state.legs[p]++;
      let setNo = leg.setNo;
      let legInSet = leg.legInSet + 1;
      if (state.legs[p] >= config.legsToWin) {
        state.sets[p]++;
        leg.wonSet = true;
        state.legs = config.players.map(() => 0);
        setNo++;
        legInSet = 1;
        if (state.sets[p] >= config.setsToWin) {
          state.matchWinner = p;
        }
      }
      state.leg = newLeg(config, leg.number + 1, setNo, legInSet);
      state.current = state.leg.starter;
    } else {
      state.current = (p + 1) % n;
    }
    return record;
  }

  function average(points, darts) {
    return darts ? (points / darts) * 3 : 0;
  }

  /** Points/darts for one player within a given leg. */
  function legStats(leg, p) {
    let points = 0;
    let darts = 0;
    for (const t of leg.turns) {
      if (t.player !== p) continue;
      points += t.scored;
      darts += t.darts;
    }
    return { points, darts, avg: average(points, darts) };
  }

  const api = { parseTurn, parseDart, dartLabel, evaluateTurn, replay, applyTurn, average, legStats, isFinishable };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.DartEngine = api;
})(typeof self !== 'undefined' ? self : this);
