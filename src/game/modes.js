import { RIVAL_PACK } from '../config/rivals.js';

export function computeJudgesScorecard({ p1DmgDealt, p2DmgDealt, p1Hits, p2Hits, p1ControlSec, p2ControlSec, p1Sparks, p2Sparks }) {
  // BattleBots-style 11-point breakdown: Damage (5), Aggression (3), Control (3) + Spark Style bonus
  const totalDmg = Math.max(1, p1DmgDealt + p2DmgDealt);
  const dmgP1 = Math.round((p1DmgDealt / totalDmg) * 5);
  const dmgP2 = 5 - dmgP1;

  const totalHits = Math.max(1, p1Hits + p2Hits);
  const aggP1 = Math.round((p1Hits / totalHits) * 3);
  const aggP2 = 3 - aggP1;

  const totalCtrl = Math.max(1, p1ControlSec + p2ControlSec);
  const ctrlP1 = Math.round((p1ControlSec / totalCtrl) * 3);
  const ctrlP2 = 3 - ctrlP1;

  const sparkTotal = Math.max(1, p1Sparks + p2Sparks);
  const spP1 = Math.round((p1Sparks / sparkTotal) * 2);
  const spP2 = 2 - spP1;

  const p1Total = dmgP1 + aggP1 + ctrlP1 + spP1;
  const p2Total = dmgP2 + aggP2 + ctrlP2 + spP2;

  return {
    p1: { damage: dmgP1, aggression: aggP1, control: ctrlP1, style: spP1, total: p1Total },
    p2: { damage: dmgP2, aggression: aggP2, control: ctrlP2, style: spP2, total: p2Total },
    winnerId: p1Total === p2Total ? 'draw' : p1Total > p2Total ? 'p1' : 'p2',
  };
}

export class TournamentManager {
  constructor() {
    this.active = false;
    this.size = 4;
    this.rounds = []; // array of rounds, each round is array of match objects
    this.currentRound = 0;
    this.currentMatch = 0;
  }

  createBracket(size = 4, p1Config, p2Config = null, includeP2Human = false) {
    this.size = size === 8 ? 8 : 4;
    this.active = true;
    this.currentRound = 0;
    this.currentMatch = 0;

    const entrants = [{ name: p1Config.name, config: structuredClone(p1Config), isHuman: true, slot: 'p1' }];
    if (includeP2Human && p2Config) {
      entrants.push({ name: p2Config.name, config: structuredClone(p2Config), isHuman: true, slot: 'p2' });
    }
    const pool = [...RIVAL_PACK].sort(() => Math.random() - 0.5);
    for (const r of pool) {
      if (entrants.length >= this.size) break;
      entrants.push({ name: r.config.name, config: structuredClone(r.config), isHuman: false });
    }

    const r1 = [];
    for (let i = 0; i < entrants.length; i += 2) {
      r1.push({ a: entrants[i], b: entrants[i + 1], winner: null });
    }
    this.rounds = [r1];
    let n = r1.length;
    while (n > 1) {
      n = Math.floor(n / 2);
      this.rounds.push(Array.from({ length: n }, () => ({ a: null, b: null, winner: null })));
    }
    return this.rounds;
  }

  getCurrentMatch() {
    if (!this.active) return null;
    const round = this.rounds[this.currentRound];
    if (!round) return null;
    return round[this.currentMatch] || null;
  }

  recordMatchWinner(side /* 'a' | 'b' */) {
    const match = this.getCurrentMatch();
    if (!match) return null;
    const winner = side === 'b' ? match.b : match.a;
    match.winner = winner;

    const nextRoundIdx = this.currentRound + 1;
    if (this.rounds[nextRoundIdx]) {
      const targetMatch = this.rounds[nextRoundIdx][Math.floor(this.currentMatch / 2)];
      if (this.currentMatch % 2 === 0) targetMatch.a = winner;
      else targetMatch.b = winner;
    }

    // Advance pointer
    this.currentMatch++;
    if (this.currentMatch >= this.rounds[this.currentRound].length) {
      this.currentRound++;
      this.currentMatch = 0;
    }
    if (this.currentRound >= this.rounds.length) {
      this.active = false;
      return { champion: winner };
    }
    return { nextMatch: this.getCurrentMatch() };
  }
}

export class SurvivalManager {
  constructor() {
    this.wave = 1;
    this.active = false;
  }

  start() {
    this.active = true;
    this.wave = 1;
  }

  getWaveConfig() {
    const idx = (this.wave - 1) % RIVAL_PACK.length;
    const difficulty = this.wave <= 2 ? 'ROOKIE' : this.wave <= 5 ? 'VETERAN' : 'APEX';
    return {
      wave: this.wave,
      rival: structuredClone(RIVAL_PACK[idx].config),
      difficulty,
    };
  }

  advance() {
    this.wave++;
    return this.getWaveConfig();
  }
}
