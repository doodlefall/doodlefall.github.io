// Stars and points for a solved level.
//   ★ for solving it, ★ for using no more than par pieces, ★ for collecting every star pickup.
//   Points: 1000, +250 per piece left over, +300 per pickup, and a time bonus of up to 500 that runs out
//   over the first minute of simulated time (counted only while gravity is on).

export const SCORE = Object.freeze({
    solve: 1000,
    perSparePiece: 250,
    perPickup: 300,
    timeBonus: 500,
    timeBonusSeconds: 60
});

export function timeBonus(seconds) {
    return Math.round(SCORE.timeBonus * Math.max(0, 1 - seconds / SCORE.timeBonusSeconds));
}

// run: { used, maxPieces, par, pickupsTaken, pickupsTotal, seconds }
export function scoreRun(run) {
    const metPar = run.used <= run.par;
    const allPickups = run.pickupsTaken >= run.pickupsTotal;
    const parts = {
        solve: SCORE.solve,
        pieces: SCORE.perSparePiece * Math.max(0, run.maxPieces - run.used),
        pickups: SCORE.perPickup * run.pickupsTaken,
        time: timeBonus(run.seconds)
    };
    return {
        stars: 1 + (metPar ? 1 : 0) + (allPickups ? 1 : 0),
        metPar,
        allPickups,
        parts,
        points: parts.solve + parts.pieces + parts.pickups + parts.time
    };
}

export function formatTime(seconds) {
    const m = Math.floor(seconds / 60);
    const s = seconds - m * 60;
    return `${m}:${s < 10 ? '0' : ''}${s.toFixed(1)}`;
}
