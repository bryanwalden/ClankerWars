const RECORDS_KEY = 'clanker_wars_records_v1';

function loadStore() {
  try {
    const raw = window.localStorage.getItem(RECORDS_KEY);
    if (!raw) return { bots: {}, recent: [] };
    const parsed = JSON.parse(raw);
    return {
      bots: parsed?.bots && typeof parsed.bots === 'object' ? parsed.bots : {},
      recent: Array.isArray(parsed?.recent) ? parsed.recent : [],
    };
  } catch {
    return { bots: {}, recent: [] };
  }
}

function saveStore(store) {
  try {
    window.localStorage.setItem(RECORDS_KEY, JSON.stringify(store));
  } catch {
    // Ignore storage errors
  }
}

function ensureBot(store, name) {
  const key = (name || 'UNKNOWN').toUpperCase().slice(0, 18);
  if (!store.bots[key]) {
    store.bots[key] = {
      name: key,
      wins: 0,
      losses: 0,
      draws: 0,
      kos: 0,
      sparks: 0,
      fastestWinSec: null,
    };
  }
  return store.bots[key];
}

export function recordMatchResult(summary, p1Name, p2Name) {
  const store = loadStore();
  const r1 = ensureBot(store, p1Name);
  const r2 = ensureBot(store, p2Name);

  const halfSparks = Math.round((summary.sparksTotal || 0) * 0.5);
  r1.sparks += halfSparks;
  r2.sparks += halfSparks;

  const isKo = !String(summary.reason || '').includes('JUDGE');
  if (summary.winnerId === 'p1') {
    r1.wins++;
    r2.losses++;
    if (isKo) r1.kos++;
    if (r1.fastestWinSec === null || summary.duration < r1.fastestWinSec) {
      r1.fastestWinSec = Number(summary.duration.toFixed(1));
    }
  } else if (summary.winnerId === 'p2') {
    r2.wins++;
    r1.losses++;
    if (isKo) r2.kos++;
    if (r2.fastestWinSec === null || summary.duration < r2.fastestWinSec) {
      r2.fastestWinSec = Number(summary.duration.toFixed(1));
    }
  } else {
    r1.draws++;
    r2.draws++;
  }

  store.recent.unshift({
    ts: Date.now(),
    p1: r1.name,
    p2: r2.name,
    winner: summary.winnerName,
    reason: summary.reason,
    duration: Number((summary.duration || 0).toFixed(1)),
    sparks: summary.sparksTotal || 0,
  });
  store.recent = store.recent.slice(0, 20);
  saveStore(store);
  return store;
}

export function getLeaderboard() {
  const store = loadStore();
  const bots = Object.values(store.bots).sort((a, b) => b.wins - a.wins || b.kos - a.kos || b.sparks - a.sparks);
  return { bots, recent: store.recent };
}

export function clearRecords() {
  saveStore({ bots: {}, recent: [] });
}
