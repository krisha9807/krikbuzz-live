const {
  calculateRunRate,
  formatOvers,
} = require('../../engine/cricketEngine');

/**
 * Computes authoritative, verified cricket statistics strictly from persisted
 * MongoDB Match and Ball documents. Never asks an LLM to calculate stats.
 */
const computeMatchStatistics = (match, balls = []) => {
  const batters = new Map();
  const bowlers = new Map();
  const wicketsList = [];

  let totalRuns = 0;
  let totalWickets = 0;
  let legalBalls = 0;
  let fours = 0;
  let sixes = 0;
  let extrasTotal = 0;
  let wides = 0;
  let noBalls = 0;
  let byes = 0;
  let legByes = 0;
  let powerplayRuns = 0;
  let powerplayWickets = 0;

  for (const ball of balls) {
    totalRuns += ball.totalRuns || 0;
    if (ball.isLegalDelivery) legalBalls += 1;
    if (ball.wicket) {
      totalWickets += 1;
      wicketsList.push({
        batter: ball.dismissedBatter || ball.batter,
        bowler: ball.bowler,
        type: ball.wicketType,
        over: ball.oversDisplay,
      });
    }
    if (ball.batterRuns === 4) fours += 1;
    if (ball.batterRuns === 6) sixes += 1;

    if (ball.extraRuns > 0) {
      extrasTotal += ball.extraRuns;
      if (ball.extraType === 'wide') wides += ball.extraRuns;
      else if (ball.extraType === 'no_ball') noBalls += ball.extraRuns;
      else if (ball.extraType === 'bye') byes += ball.extraRuns;
      else if (ball.extraType === 'leg_bye') legByes += ball.extraRuns;
    }

    if (ball.overNumber <= 6) {
      powerplayRuns += ball.totalRuns || 0;
      if (ball.wicket) powerplayWickets += 1;
    }

    // Batting stats
    if (ball.batter) {
      const b = batters.get(ball.batter) || {
        name: ball.batter,
        runs: 0,
        balls: 0,
        fours: 0,
        sixes: 0,
      };
      b.runs += ball.batterRuns || 0;
      if (ball.extraType !== 'wide') b.balls += 1;
      if (ball.batterRuns === 4) b.fours += 1;
      if (ball.batterRuns === 6) b.sixes += 1;
      batters.set(ball.batter, b);
    }

    // Bowling stats (bowler credited for non run_out wickets)
    if (ball.bowler) {
      const bw = bowlers.get(ball.bowler) || {
        name: ball.bowler,
        wickets: 0,
        runsConceded: 0,
        legalBalls: 0,
      };
      if (ball.extraType !== 'bye' && ball.extraType !== 'leg_bye') {
        bw.runsConceded += ball.totalRuns || 0;
      }
      if (ball.isLegalDelivery) bw.legalBalls += 1;
      if (ball.wicket && ball.wicketType !== 'run_out') bw.wickets += 1;
      bowlers.set(ball.bowler, bw);
    }
  }

  const topBatters = Array.from(batters.values()).sort(
    (a, b) => b.runs - a.runs || a.balls - b.balls || a.name.localeCompare(b.name)
  );
  const topBowlers = Array.from(bowlers.values()).sort(
    (a, b) =>
      b.wickets - a.wickets ||
      a.runsConceded - b.runsConceded ||
      a.name.localeCompare(b.name)
  );

  const lastBall = balls.length > 0 ? balls[balls.length - 1] : null;

  return {
    matchId: match.matchId,
    title: match.title,
    innings: match.innings,
    battingTeam: match.teams?.[match.battingTeam]?.name || match.battingTeam,
    bowlingTeam: match.teams?.[match.bowlingTeam]?.name || match.bowlingTeam,
    score: totalRuns,
    wickets: Math.min(10, totalWickets),
    legalBalls,
    overs: formatOvers(legalBalls),
    runRate: calculateRunRate(totalRuns, legalBalls),
    target: match.target ?? null,
    totalBallsRecorded: balls.length,
    fours,
    sixes,
    extras: { total: extrasTotal, wides, noBalls, byes, legByes },
    powerplay: { runs: powerplayRuns, wickets: powerplayWickets },
    topScorer: topBatters[0] || null,
    topWicketTaker: topBowlers[0] || null,
    wicketsList,
    lastBall: lastBall
      ? {
          seq: lastBall.seq,
          overs: lastBall.oversDisplay,
          batter: lastBall.batter,
          bowler: lastBall.bowler,
          label: lastBall.label,
          totalRuns: lastBall.totalRuns,
          wicket: lastBall.wicket,
          wicketType: lastBall.wicketType,
        }
      : null,
  };
};

module.exports = {
  computeMatchStatistics,
};
