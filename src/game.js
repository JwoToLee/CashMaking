export const CAPS = { body: 100, qi: 250, mana: 800 };
export const MAX_OFFLINE_SECONDS = 8 * 60 * 60;
export const BOSS_CYCLE = 18;

export const GODS = [
  "Zeus", "Athena", "Ares", "Poseidon", "Hera", "Apollo",
  "Artemis", "Hephaestus", "Aphrodite", "Hermes", "Demeter", "Hestia",
];
export const TITANS = ["Cronus", "Rhea", "Atlas"];
export const PRIMORDIALS = ["Nyx", "Tartarus", "Chaos"];

export const POWERS = {
  sunheart: { name: "Sunheart", description: "Prayer gathers favor 35% faster.", prayer: 1.35, training: 1 },
  ironbloom: { name: "Ironbloom", description: "Every training realm grows 35% faster.", prayer: 1, training: 1.35 },
  stormseed: { name: "Stormseed", description: "Your active actions are twice as potent.", prayer: 1, training: 1, click: 2 },
};

export const GOD_TIER_POWERS = [
  { level: 2, name: "Titan's Memory", description: "Training realms grow 25% faster.", training: 1.25, prayer: 1 },
  { level: 3, name: "Worship Tide", description: "Divine favor gathers 25% faster.", training: 1, prayer: 1.25 },
  { level: 5, name: "Eon Sight", description: "Training and favor both grow 25% faster.", training: 1.25, prayer: 1.25 },
];

export function createGame(now = Date.now()) {
  return {
    stage: "body",
    body: 0,
    qi: 0,
    mana: 0,
    favor: 0,
    upgrades: { body: 0, qi: 0, mana: 0, prayer: 0 },
    magicShare: 50,
    power: null,
    patron: "Zeus",
    bossesDefeated: 0,
    shards: 0,
    followers: 0,
    deity: false,
    eons: 0,
    lastTick: now,
  };
}

export function normalizeGame(saved, now = Date.now()) {
  const fresh = createGame(now);
  if (!saved || typeof saved !== "object") return fresh;
  const validStages = ["body", "qi", "mana", "divinity"];
  const state = {
    ...fresh,
    ...saved,
    stage: validStages.includes(saved.stage) ? saved.stage : "body",
    upgrades: { ...fresh.upgrades, ...(saved.upgrades || {}) },
    lastTick: Number.isFinite(saved.lastTick) ? saved.lastTick : now,
  };
  for (const key of ["body", "qi", "mana", "favor", "shards", "followers", "bossesDefeated", "eons"]) {
    if (!Number.isFinite(state[key]) || state[key] < 0) state[key] = 0;
  }
  state.magicShare = Math.max(0, Math.min(100, Number(state.magicShare) || 0));
  state.power = Object.hasOwn(POWERS, state.power) ? state.power : null;
  if (!GODS.includes(state.patron)) state.patron = "Zeus";
  state.deity = Boolean(state.deity);
  for (const key of Object.keys(fresh.upgrades)) {
    const level = Number(state.upgrades[key]);
    state.upgrades[key] = Number.isFinite(level) ? Math.max(0, Math.floor(level)) : 0;
  }
  return state;
}

export function production(state) {
  const godBonus = 1 + Math.max(0, state.shards) * 0.025;
  if (state.stage === "body") {
    return { body: (1.2 + state.upgrades.body * 1.1) * godBonus * trainingPower(state) };
  }
  if (state.stage === "qi") {
    return { qi: (1.5 + state.upgrades.qi * 1.25) * godBonus * trainingPower(state) };
  }
  if (state.stage === "mana") {
    const rate = (5 + state.upgrades.mana * 4) * godBonus;
    return { mana: rate };
  }
  const patronBonus = state.patron === "Athena" ? 1.15 : state.patron === "Ares" ? 1.1 : 1;
  const devilBonus = 1 + (100 - state.magicShare) / 100 * 0.5;
  const tierPrayerPower = unlockedGodPowers(state).reduce((bonus, power) => bonus * power.prayer, 1);
  const fruitPrayerPower = state.power === "sunheart" ? POWERS.sunheart.prayer * magicAlignment(state) : 1;
  const prayerPower = fruitPrayerPower * tierPrayerPower;
  return {
    favor: (1 + state.upgrades.prayer * 1.25 + state.followers * 0.035)
      * godBonus * patronBonus * devilBonus * prayerPower,
  };
}

function trainingPower(state) {
  const tierPower = unlockedGodPowers(state).reduce((bonus, power) => bonus * power.training, 1);
  const fruitPower = state.power === "ironbloom" ? POWERS.ironbloom.training * magicAlignment(state) : 1;
  return fruitPower * (1 + state.followers * 0.01) * tierPower;
}

function magicAlignment(state) {
  return 1 + state.magicShare / 100 * 0.35;
}

export function godLevel(state) {
  return state.deity ? Math.max(1, Math.floor(state.shards / 3)) : 0;
}

export function unlockedGodPowers(state) {
  const level = godLevel(state);
  return GOD_TIER_POWERS.filter((power) => power.level <= level);
}

export function tick(state, seconds) {
  const elapsed = Math.max(0, Math.min(MAX_OFFLINE_SECONDS, Number(seconds) || 0));
  const rates = production(state);
  for (const [resource, rate] of Object.entries(rates)) state[resource] += rate * elapsed;
  return state;
}

export function resourceForStage(stage) {
  return ({ body: "body", qi: "qi", mana: "mana", divinity: "favor" })[stage];
}

export function upgradeCost(state, type) {
  const base = { body: 12, qi: 30, mana: 90, prayer: 25 }[type];
  const level = state.upgrades[type];
  return Math.floor(base * Math.pow(1.65, level));
}

export function buyUpgrade(state, type) {
  const resource = type === "prayer" ? "favor" : type;
  const cost = upgradeCost(state, type);
  if (!Object.hasOwn(state.upgrades, type) || state[resource] < cost) return false;
  state[resource] -= cost;
  state.upgrades[type] += 1;
  return true;
}

export function train(state) {
  const resource = resourceForStage(state.stage);
  const base = production(state)[resource] || 1;
  const clickPower = state.power === "stormseed" ? POWERS.stormseed.click * magicAlignment(state) : 1;
  state[resource] += base * clickPower * 4;
  return resource;
}

export function advanceRealm(state) {
  if (state.stage === "body" && state.body >= CAPS.body) {
    state.body = 0;
    state.stage = "qi";
    return "The Rewind Pill returns you to the past. Inner Qi stirs within.";
  }
  if (state.stage === "qi" && state.qi >= CAPS.qi) {
    state.qi = 0;
    state.stage = "mana";
    return "Your Qi reaches its limit. Mana floods the opened pathways.";
  }
  return null;
}

export function consumeFruit(state, power) {
  if (state.stage !== "mana" || state.mana < CAPS.mana || !Object.hasOwn(POWERS, power)) return false;
  state.mana = 0;
  state.stage = "divinity";
  state.power = power;
  return true;
}

export function setMagicShare(state, share) {
  state.magicShare = Math.max(0, Math.min(100, Math.round(Number(share) / 10) * 10));
}

export function pray(state, patron) {
  if (!GODS.includes(patron)) return false;
  state.patron = patron;
  const gain = Math.max(1, production(state).favor * 5);
  state.favor += gain;
  return gain;
}

export function currentBoss(state) {
  const index = Math.floor(state.bossesDefeated) % BOSS_CYCLE;
  const eon = Math.floor(state.bossesDefeated / BOSS_CYCLE) + 1;
  if (index < GODS.length) {
    return { name: GODS[index], group: "OLYMPIANS", realm: "gods", defeatedInRealm: index, totalInRealm: GODS.length, eon };
  }
  if (index < GODS.length + TITANS.length) {
    const titanIndex = index - GODS.length;
    return { name: TITANS[titanIndex], group: "TITANS", realm: "titans", defeatedInRealm: titanIndex, totalInRealm: TITANS.length, eon };
  }
  const primordialIndex = index - GODS.length - TITANS.length;
  return { name: PRIMORDIALS[primordialIndex], group: "PRIMORDIALS", realm: "primordials", defeatedInRealm: primordialIndex, totalInRealm: PRIMORDIALS.length, eon };
}

export function bossCost(state) {
  return Math.floor(100 * Math.pow(1.55, state.bossesDefeated % BOSS_CYCLE) * Math.pow(3, state.eons));
}

export function challengeBoss(state) {
  const cost = bossCost(state);
  if (state.stage !== "divinity" || state.favor < cost) return false;
  state.favor -= cost;
  state.bossesDefeated += 1;
  state.shards += 1 + Math.floor(state.bossesDefeated / 6);
  if (state.deity) state.followers += 10 + state.bossesDefeated * 2;
  return true;
}

export function canAscend(state) {
  return !state.deity && state.bossesDefeated >= 3;
}

export function ascendAsGod(state) {
  if (!canAscend(state)) return false;
  state.deity = true;
  state.followers += 25;
  state.body = 0;
  state.qi = 0;
  state.mana = 0;
  state.favor = 0;
  state.stage = "body";
  return true;
}

export function claimEon(state) {
  if (state.bossesDefeated < BOSS_CYCLE) return false;
  state.eons += 1;
  state.bossesDefeated = 0;
  state.body = 0;
  state.qi = 0;
  state.mana = 0;
  state.favor = 0;
  state.upgrades = { body: 0, qi: 0, mana: 0, prayer: 0 };
  state.stage = "body";
  return true;
}

export function offlineCatchup(state, now = Date.now()) {
  const seconds = Math.max(0, Math.min(MAX_OFFLINE_SECONDS, (now - state.lastTick) / 1000));
  tick(state, seconds);
  state.lastTick = now;
  return seconds;
}
