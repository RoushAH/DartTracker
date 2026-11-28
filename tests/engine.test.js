// Run with: node --test tests/
const test = require('node:test');
const assert = require('node:assert/strict');
const E = require('../js/engine.js');

const cfg = (over = {}) => ({ start: 501, players: ['A', 'B'], legsToWin: 2, setsToWin: 1, doubleOut: true, ...over });
const turns = (...lines) => lines.map((l) => {
  const t = E.parseTurn(l);
  assert.ok(!t.error, `${l}: ${t.error}`);
  return t;
});

test('parses totals and darts', () => {
  assert.deepEqual(E.parseTurn('110'), { type: 'total', value: 110 });
  const t = E.parseTurn('T20 d20 10');
  assert.equal(t.type, 'darts');
  assert.deepEqual(t.darts.map(E.dartLabel), ['T20', 'D20', '10']);
  assert.deepEqual(E.parseTurn('B DB 0').darts.map(E.dartLabel), ['B', 'DB', '0']);
  assert.ok(E.parseTurn('181').error);
  assert.ok(E.parseTurn('179').error);
  assert.ok(E.parseTurn('T21').error);
  assert.ok(E.parseTurn('T25').error);
  assert.ok(E.parseTurn('1 2 3 4').error);
});

test('example from the spreadsheet', () => {
  const s = E.replay(cfg(), turns('110', '100', '52'));
  assert.deepEqual(s.leg.remaining, [339, 401]);
  assert.equal(s.current, 1);
  assert.equal(E.evaluateTurn(501, E.parseTurn('T20 D20 10'), true).scored, 110);
});

test('busts', () => {
  const ev = (rem, line) => E.evaluateTurn(rem, E.parseTurn(line), true);
  assert.ok(ev(40, '41').bust);
  assert.ok(ev(40, '39').bust); // leaves 1
  assert.ok(ev(40, '20 20').bust); // finish not on a double
  assert.ok(ev(40, 'T20').bust);
  assert.ok(!ev(40, 'D20').bust && ev(40, 'D20').checkout);
  assert.ok(ev(50, 'DB').checkout);
  assert.ok(E.parseTurn('169').error); // impossible total
  assert.ok(ev(159, '159').bust); // bogey finish
  assert.ok(ev(170, '170').checkout);
  assert.ok(ev(40, 'D20 5').error); // extra dart after checkout
  assert.equal(ev(40, 'D20').darts, 1);
  // straight out
  assert.ok(E.evaluateTurn(40, E.parseTurn('20 20'), false).checkout);
});

test('legs, sets, rotation and match win', () => {
  const c = cfg({ start: 40, legsToWin: 2, setsToWin: 1 });
  let s = E.replay(c, turns('D20'));
  assert.deepEqual(s.legs, [1, 0]);
  assert.equal(s.current, 1); // B starts leg 2
  s = E.replay(c, turns('D20', 'D20'));
  assert.deepEqual(s.legs, [1, 1]);
  assert.equal(s.current, 0);
  s = E.replay(c, turns('D20', 'D20', '0', 'D20'));
  assert.equal(s.matchWinner, 1);
  assert.deepEqual(s.sets, [0, 1]);
  assert.ok(E.applyTurn(s, c, E.parseTurn('20')).error);
});

test('averages', () => {
  const s = E.replay(cfg(), turns('60', '45', '100', '0'));
  assert.equal(E.average(s.stats[0].points, s.stats[0].darts), 80);
  assert.equal(E.legStats(s.leg, 1).avg, 22.5);
});
