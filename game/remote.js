// Remote config: live tuning without a new CrazyGames upload. Fetched once at boot from the public GitHub repo
// (raw CDN, CORS *, ~5 min cache). Times out fast and falls back to the built-in values; never blocks the game.
const URL = 'https://raw.githubusercontent.com/Mevin-9710/strike-zone/main/remote-config.json';
export const RC = {
  quality: { desk: null, touch: null }, touchAutoFire: true, partTimer: { extra: 30, min: 90, max: 150 }, singleMaxTimer: 150, singleMaxCount: 7,
  holdSeconds: 20, contactAfter: 20, easyAfterFails: 2, easyCountMul: 0.65, easyExtraTime: 30, autoNextSeconds: 5, winCoins: 100, partCoins: 50, midgameGapSeconds: 180,
  mpUrl: '', dmTime: 180, dmKills: 50, dmBots: 6, dmRespawn: 1, dmCoinsPerKill: 5, dmRematch: 5, dmInfiniteAmmo: true,
  minSpawnDist: 20, startGrace: 4, missions: { m2: { count: 5 } },
  v14ui: true, quests: true, trials: true, deathCard: true, adaptive: true, hitTimer: true, dmSpawnScore: true, trialCost: 150, defaultMode: 'dm', dmBotScale: 1.1, dmArea: 0.82, dmStall: 20, dmLevelKills: 12, dmLevelStep: 4, dmMaxKills: 80, dmBaseThreat: 0.4, dmPower: 0.69, dmPowerStep: 0.017, dmMaps: 5, dmGraceMatches: 2, dmGracePower: 0.55, dmGraceStep: 0.05, dmEaseStep: 0.04, dmEaseMax: 0.12, dmEaseFloor: 0.45, dmGraceCalm: 20, dmNewMaps: true, dmTeams: true, tdmTeam: 5, tdmTeamTouch: 4, tdmLevelKills: 20, tdmLevelStep: 4, hillScore: 100, hillRate: 1, hillRadius: 5, hillBotBias: 0.6, tdmRamp: 0.04, tdmRampMax: 0.16, tdmComeback: 0.08, tdmComebackGap: 5, tdmRedBoost: 0.06, tdmMaxKills: 100,
  loaded: false,
};
const merge = j => { for (const k of Object.keys(RC)) if (j[k] !== undefined && j[k] !== null && k !== 'loaded') RC[k] = typeof RC[k] === 'object' && RC[k] ? { ...RC[k], ...j[k] } : j[k]; RC.loaded = true; RC.v = j.v; };
export async function loadRemote(skip, ms = 2500) {
  if (skip) return RC;
  try { const c = localStorage.getItem('sz_rc'); if (c) merge(JSON.parse(c)); } catch (e) { /* none / blocked */ }   // Dec 5: last session's copy applies at once; boot never waits on the network for it
  try {
    const ctl = new AbortController(), to = setTimeout(() => ctl.abort(), ms);
    const r = await fetch(`${URL}?t=${Math.floor(Date.now() / 300000)}`, { signal: ctl.signal, cache: 'no-store' }); clearTimeout(to);
    if (r.ok) { const t = await r.text(), j = JSON.parse(t); merge(j); try { localStorage.setItem('sz_rc', t); } catch (e) { /* full / blocked */ } }
  } catch (e) { /* offline / blocked: built-in values */ }
  return RC;
}
