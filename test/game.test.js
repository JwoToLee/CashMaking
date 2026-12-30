import test from "node:test";
import assert from "node:assert/strict";
import {
  BOSS_CYCLE, CAPS, advanceRealm, ascendAsGod, bossCost, buyUpgrade,
  canAscend, challengeBoss, claimEon, consumeFruit, createGame, currentBoss,
  godLevel, normalizeGame, offlineCatchup, production, setMagicShare, tick,
  unlockedGodPowers, upgradeCost,
} from "../src/game.js";

test("cultivation progresses through body, qi, and mana, then claims a fruit power", () => {
  const game = createGame(1000);
  game.body = CAPS.body;
  assert.match(advanceRealm(game), /Rewind Pill/);
  assert.equal(game.stage, "qi");
  assert.equal(game.body, 0);
  game.qi = CAPS.qi;
  assert.match(advanceRealm(game), /Mana floods/);
  assert.equal(game.stage, "mana");
  game.mana = CAPS.mana;
  assert.equal(consumeFruit(game, "sunheart"), true);
  assert.equal(game.stage, "divinity");
  assert.equal(game.power, "sunheart");
  assert.equal(consumeFruit(game, "not-a-power"), false);
});

test("upgrades require their cost and improve the relevant idle rate", () => {
  const game = createGame();
  const initialRate = production(game).body;
  const cost = upgradeCost(game, "body");
  assert.equal(buyUpgrade(game, "body"), false);
  game.body = cost;
  assert.equal(buyUpgrade(game, "body"), true);
  assert.ok(production(game).body > initialRate);
  assert.equal(game.body, 0);
});

test("magic strengthens its fruit while devil worship increases prayer production", () => {
  const game = createGame();
  game.stage = "divinity";
  game.power = "sunheart";
  setMagicShare(game, 25);
  assert.equal(game.magicShare, 30);
  const balancedRate = production(game).favor;
  setMagicShare(game, -15);
  assert.equal(game.magicShare, 0);
  const devilRate = production(game).favor;
  assert.ok(devilRate > balancedRate);
  setMagicShare(game, 140);
  assert.equal(game.magicShare, 100);
  const fruitRate = production(game).favor;
  game.power = null;
  assert.ok(fruitRate > production(game).favor);
});

test("divine power tiers unlock as shards raise god level", () => {
  const game = createGame();
  game.deity = true;
  game.stage = "body";
  game.shards = 5;
  assert.equal(godLevel(game), 1);
  assert.equal(unlockedGodPowers(game).length, 0);
  const baseRate = production(game).body;
  game.shards = 6;
  assert.equal(godLevel(game), 2);
  assert.equal(unlockedGodPowers(game)[0].name, "Titan's Memory");
  assert.ok(production(game).body > baseRate);
});

test("gods, titans, and primordials unlock in order, then an eon can be claimed", () => {
  const game = createGame();
  game.stage = "divinity";
  for (let index = 0; index < 3; index += 1) {
    game.favor = bossCost(game);
    assert.equal(challengeBoss(game), true);
  }
  assert.equal(canAscend(game), true);
  assert.equal(ascendAsGod(game), true);
  assert.equal(game.deity, true);
  assert.equal(game.followers, 25);
  assert.equal(game.stage, "body");
  game.stage = "divinity";
  game.bossesDefeated = 11;
  assert.equal(currentBoss(game).realm, "gods");
  game.bossesDefeated = 12;
  assert.equal(currentBoss(game).realm, "titans");
  game.bossesDefeated = 15;
  assert.equal(currentBoss(game).realm, "primordials");
  game.bossesDefeated = BOSS_CYCLE;
  assert.equal(claimEon(game), true);
  assert.equal(game.eons, 1);
  assert.equal(game.bossesDefeated, 0);
  assert.equal(currentBoss(game).name, "Zeus");
  assert.equal(bossCost(game), 300);
});

test("save normalization is defensive and offline gains are capped at eight hours", () => {
  const game = normalizeGame({
    stage: "invalid",
    body: -4,
    qi: 12,
    magicShare: 170,
    power: "invalid",
    upgrades: { body: 2.8, qi: -3 },
    lastTick: 1000,
  }, 5000);
  assert.equal(game.stage, "body");
  assert.equal(game.body, 0);
  assert.equal(game.magicShare, 100);
  assert.equal(game.power, null);
  assert.equal(game.upgrades.body, 2);
  assert.equal(game.upgrades.qi, 0);
  assert.equal(game.lastTick, 1000);
  const seconds = offlineCatchup(game, 60 * 60 * 24 * 1000);
  assert.equal(seconds, 8 * 60 * 60);
  assert.equal(game.lastTick, 60 * 60 * 24 * 1000);
  const amount = game.body;
  tick(game, -30);
  assert.equal(game.body, amount);
});
