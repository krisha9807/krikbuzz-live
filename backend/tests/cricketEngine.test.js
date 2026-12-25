const {
  formatOvers,
  calculateRunRate,
  applyDelivery,
  computeScoreboardFromBalls,
} = require('../src/engine/cricketEngine');

const baseState = (overrides = {}) => ({
  innings: 1,
  currentScore: 0,
  wickets: 0,
  legalBalls: 0,
  extras: { total: 0, wides: 0, noBalls: 0, byes: 0, legByes: 0 },
  striker: 'Batter A',
  nonStriker: 'Batter B',
  currentBowler: 'Bowler 1',
  lastBowler: '',
  totalOvers: 20,
  target: null,
  ...overrides,
});

describe('Cricket Scoring Engine', () => {
  test('formats overs using base-6 legal ball count', () => {
    expect(formatOvers(0)).toBe('0.0');
    expect(formatOvers(5)).toBe('0.5');
    expect(formatOvers(6)).toBe('1.0');
    expect(formatOvers(14)).toBe('2.2');
    expect(formatOvers(120)).toBe('20.0');
  });

  test('handles legal deliveries and rotates strike on odd runs', () => {
    const res1 = applyDelivery(baseState(), { extraType: 'none', batterRuns: 1 });
    expect(res1.ball.isLegalDelivery).toBe(true);
    expect(res1.ball.totalRuns).toBe(1);
    expect(res1.ball.oversDisplay).toBe('0.1');
    expect(res1.nextState.striker).toBe('Batter B');
    expect(res1.nextState.nonStriker).toBe('Batter A');
    expect(res1.nextState.runRate).toBe(6);
  });

  test('handles wides without advancing legal ball count', () => {
    const res = applyDelivery(baseState({ legalBalls: 2 }), {
      extraType: 'wide',
      extraRuns: 1,
    });
    expect(res.ball.isLegalDelivery).toBe(false);
    expect(res.ball.batterRuns).toBe(0);
    expect(res.ball.extraRuns).toBe(1);
    expect(res.ball.totalRuns).toBe(1);
    expect(res.nextState.legalBalls).toBe(2);
    expect(res.ball.oversDisplay).toBe('0.2');
    expect(res.nextState.extras.wides).toBe(1);
  });

  test('handles no-balls with batter runs without advancing legal ball count', () => {
    const res = applyDelivery(baseState({ legalBalls: 3 }), {
      extraType: 'no_ball',
      batterRuns: 4,
      extraRuns: 1,
    });
    expect(res.ball.isLegalDelivery).toBe(false);
    expect(res.ball.batterRuns).toBe(4);
    expect(res.ball.extraRuns).toBe(1);
    expect(res.ball.totalRuns).toBe(5);
    expect(res.nextState.legalBalls).toBe(3);
    expect(res.nextState.extras.noBalls).toBe(1);
  });

  test('handles byes and leg-byes as legal deliveries with zero batter runs', () => {
    const byeRes = applyDelivery(baseState(), {
      extraType: 'bye',
      batterRuns: 3, // must be forced to 0
      extraRuns: 2,
    });
    expect(byeRes.ball.isLegalDelivery).toBe(true);
    expect(byeRes.ball.batterRuns).toBe(0);
    expect(byeRes.ball.totalRuns).toBe(2);
    expect(byeRes.nextState.extras.byes).toBe(2);

    const lbRes = applyDelivery(byeRes.nextState, {
      extraType: 'leg_bye',
      extraRuns: 1,
    });
    expect(lbRes.ball.isLegalDelivery).toBe(true);
    expect(lbRes.nextState.legalBalls).toBe(2);
    expect(lbRes.nextState.extras.legByes).toBe(1);
    expect(lbRes.nextState.striker).toBe('Batter B');
  });

  test('completes over strictly after 6 legal deliveries even with extras', () => {
    let state = baseState();
    // 5 legal balls + 1 wide + 1 no-ball
    for (let i = 0; i < 5; i += 1) {
      state = applyDelivery(state, { extraType: 'none', batterRuns: 0 }).nextState;
    }
    state = applyDelivery(state, { extraType: 'wide', extraRuns: 1 }).nextState;
    state = applyDelivery(state, { extraType: 'no_ball', batterRuns: 0, extraRuns: 1 }).nextState;
    expect(state.legalBalls).toBe(5);
    expect(state.overs).toBe('0.5');

    // 6th legal delivery finishes over 1
    const finalBall = applyDelivery(state, {
      extraType: 'none',
      batterRuns: 0,
      nextBowler: 'Bowler 2',
    });
    expect(finalBall.overCompleted).toBe(true);
    expect(finalBall.ball.overNumber).toBe(1);
    expect(finalBall.ball.ballNumber).toBe(6);
    expect(finalBall.nextState.overs).toBe('1.0');
    expect(finalBall.nextState.striker).toBe('Batter B');
    expect(finalBall.nextState.currentBowler).toBe('Bowler 2');
  });

  test('handles wickets and blocks illegal dismissals on wides/no-balls', () => {
    const wkt = applyDelivery(baseState(), {
      extraType: 'none',
      batterRuns: 0,
      wicket: true,
      wicketType: 'bowled',
      incomingBatter: 'Batter C',
    });
    expect(wkt.ball.wicket).toBe(true);
    expect(wkt.ball.wicketType).toBe('bowled');
    expect(wkt.nextState.wickets).toBe(1);
    expect(wkt.nextState.striker).toBe('Batter C');

    expect(() =>
      applyDelivery(baseState(), {
        extraType: 'wide',
        extraRuns: 1,
        wicket: true,
        wicketType: 'lbw',
      })
    ).toThrow(/not allowed on a wide/i);
  });

  test('computeScoreboardFromBalls calculates exact runs, wickets, overs, extras and run rate', () => {
    const balls = [
      { seq: 1, totalRuns: 4, wicket: false, isLegalDelivery: true, extraType: 'none', extraRuns: 0 },
      { seq: 2, totalRuns: 1, wicket: false, isLegalDelivery: false, extraType: 'wide', extraRuns: 1 },
      { seq: 3, totalRuns: 5, wicket: false, isLegalDelivery: false, extraType: 'no_ball', extraRuns: 1 },
      { seq: 4, totalRuns: 0, wicket: true, isLegalDelivery: true, extraType: 'none', extraRuns: 0 },
      { seq: 5, totalRuns: 2, wicket: false, isLegalDelivery: true, extraType: 'leg_bye', extraRuns: 2 },
    ];
    const sb = computeScoreboardFromBalls(balls);
    expect(sb.currentScore).toBe(12);
    expect(sb.wickets).toBe(1);
    expect(sb.legalBalls).toBe(3);
    expect(sb.overs).toBe('0.3');
    expect(sb.runRate).toBe(calculateRunRate(12, 3));
    expect(sb.extras).toEqual({ total: 4, wides: 1, noBalls: 1, byes: 0, legByes: 2 });
    expect(sb.lastSeq).toBe(5);
  });
});
