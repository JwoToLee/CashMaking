import {
  CAPS, GODS, POWERS, advanceRealm, ascendAsGod, bossCost, buyUpgrade,
  canAscend, challengeBoss, claimEon, consumeFruit, createGame, currentBoss,
  GOD_TIER_POWERS, godLevel,
  normalizeGame, offlineCatchup, pray, production, setMagicShare, train, tick,
  unlockedGodPowers, upgradeCost,
} from "./game.js";

const SAVE_KEY = "eternal-ascent-save-v1";
const $ = (selector) => document.querySelector(selector);
let toastTimeout;
const state = loadGame();
let lastStage = null;
let previousBossCount = state.bossesDefeated;

function loadGame() {
  try {
    const saved = localStorage.getItem(SAVE_KEY);
    const game = normalizeGame(saved ? JSON.parse(saved) : null);
    const offlineSeconds = offlineCatchup(game);
    if (offlineSeconds > 10) {
      const minutes = Math.floor(offlineSeconds / 60);
      showToast(`While away, your cultivation continued for ${minutes} minutes.`);
    }
    return game;
  } catch {
    return createGame();
  }
}

function save() {
  state.lastTick = Date.now();
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(state));
    $("#save-status").textContent = "Saved locally";
  } catch {
    $("#save-status").textContent = "Save unavailable";
  }
}

function compact(value) {
  if (value < 1000) return Math.floor(value).toLocaleString();
  const units = ["K", "M", "B", "T", "Qa", "Qi", "Sx", "Sp", "Oc", "No", "Dc"];
  let scaled = value;
  let unit = -1;
  while (scaled >= 1000 && unit < units.length - 1) {
    scaled /= 1000;
    unit += 1;
  }
  if (scaled >= 1000) return `${scaled.toExponential(2)}e${(unit + 2) * 3}`;
  return `${scaled.toFixed(scaled >= 100 ? 0 : scaled >= 10 ? 1 : 2)} ${units[unit]}`;
}

function showToast(message) {
  const toast = $("#toast");
  toast.textContent = message;
  toast.classList.add("visible");
  clearTimeout(toastTimeout);
  toastTimeout = setTimeout(() => toast.classList.remove("visible"), 3600);
}

function currentRealm() {
  if (state.stage !== "divinity") return state.stage;
  const boss = currentBoss(state);
  if (boss.realm === "titans") return "titans";
  if (boss.realm === "primordials") return "primordials";
  return "divinity";
}

function stageDetails() {
  const details = {
    body: {
      label: "MORTAL TRAINING", title: "Build your body",
      copy: "Lift, run, and push beyond what you thought possible. Every refinement makes your training more potent.",
      resource: "Strength", action: "Train your body", goal: CAPS.body,
      goalText: "Limit 100 · Rewind with a pill",
    },
    qi: {
      label: "INNER CULTIVATION", title: "Gather inner Qi",
      copy: "The pill sent you back to the beginning, but your inner energy remembers. Cultivate faster than your former self.",
      resource: "Inner Qi", action: "Meditate", goal: CAPS.qi,
      goalText: "Limit 250 · Break through to mana",
    },
    mana: {
      label: "MANA CONVERGENCE", title: "Choose your source",
      copy: "Split your mana between disciplined magic, which amplifies your fruit's power, and devil worship, which increases divine favor.",
      resource: "Mana", action: "Channel mana", goal: CAPS.mana,
      goalText: "Limit 800 · Claim a divine fruit",
    },
    divinity: {
      label: "THE DIVINE TRIALS", title: "Kneel to no one",
      copy: "Pray to a Greek god for favor, then spend that power to challenge the pantheon. Your path continues beyond Olympus.",
      resource: "Divine favor", action: "Pray", goal: null,
      goalText: "Gather enough favor to challenge",
    },
  };
  return details[state.stage];
}

function renderJourney() {
  const active = currentRealm();
  document.querySelectorAll(".journey-step").forEach((step) => {
    const names = ["body", "qi", "mana", "divinity", "titans", "primordials"];
    const index = names.indexOf(step.dataset.realm);
    const activeIndex = names.indexOf(active);
    step.classList.toggle("active", step.dataset.realm === active);
    step.classList.toggle("complete", index >= 0 && index < activeIndex);
  });
  const eonText = state.eons ? `EON ${state.eons + 1} · CYCLE ${state.eons + 1}` : "THE FIRST AGE";
  $("#era-label").textContent = eonText;
  $("#realm-label").textContent = state.deity
    ? `GOD LEVEL ${godLevel(state)}`
    : state.stage === "divinity" ? "DIVINE PATH" : "MORTAL REALM";
  const intros = {
    body: "Begin with nothing but a body, and train until the world itself becomes too small.",
    qi: "The past is yours to reshape. This time, your inner Qi will carry you beyond mortal limits.",
    mana: "Magic or devil worship: choose how you will bend the unseen forces of the world.",
    divinity: "A divine fruit awakened your power. Now the gods will learn your name.",
    titans: "Olympus has fallen. The ancient Titans stand between you and the dawn of creation.",
    primordials: "The Titans are no more. Face the primordial forces that existed before the world.",
  };
  $("#realm-intro").textContent = intros[active];
}

function renderPhase() {
  const info = stageDetails();
  const resource = state.stage === "divinity" ? "favor" : state.stage;
  const value = state[resource];
  const rate = production(state)[resource];
  $("#phase-kicker").textContent = info.label;
  $("#phase-title").textContent = info.title;
  $("#phase-copy").textContent = info.copy;
  $("#resource-name").textContent = info.resource;
  $("#resource-value").textContent = compact(value);
  $("#resource-rate").textContent = `+${compact(rate)} / sec`;
  const hasGoal = info.goal !== null;
  const ratio = hasGoal ? Math.min(100, (value / info.goal) * 100) : 100;
  $("#resource-meter").style.width = `${ratio}%`;
  $("#resource-goal").textContent = hasGoal ? info.goalText : info.goalText;
  const controls = $("#phase-controls");
  if (lastStage !== state.stage) {
    controls.dataset.stage = state.stage;
    controls.replaceChildren();
    const action = document.createElement("button");
    action.className = "button action-button";
    action.type = "button";
    action.dataset.action = "train";
    action.textContent = `${info.action}  ↗`;
    controls.append(action);
    if (state.stage === "body" || state.stage === "qi") {
      const realm = state.stage;
      const transition = document.createElement("button");
      transition.className = "button breakthrough-button";
      transition.type = "button";
      transition.dataset.action = "advance";
      transition.hidden = true;
      transition.textContent = realm === "body" ? "Take the Rewind Pill" : "Break through to Mana";
      controls.append(transition);
    } else if (state.stage === "mana") {
      const split = document.createElement("label");
      split.className = "split-control";
      split.innerHTML = `<span>Magic <b id="magic-label"></b></span><input id="magic-share" type="range" min="0" max="100" step="10" value="${state.magicShare}" aria-label="Magic mana share"><span>Devil worship <b id="devil-label"></b></span>`;
      controls.append(split);
    } else {
      const patron = document.createElement("div");
      patron.className = "patron-control";
      patron.innerHTML = `<span>Choose your patron</span><div>${["Zeus", "Athena", "Ares"].map((name) => `<button class="patron-button" type="button" data-patron="${name}">${name}</button>`).join("")}</div>`;
      controls.append(patron);
    }
    lastStage = state.stage;
  }
  const actionButton = controls.querySelector('[data-action="train"]');
  actionButton.textContent = `${info.action}  ↗`;
  if (state.stage === "body" || state.stage === "qi") {
    controls.querySelector('[data-action="advance"]').hidden = value < info.goal;
  }
  if (state.stage === "mana") {
    const slider = $("#magic-share");
    if (slider && document.activeElement !== slider) slider.value = state.magicShare;
    $("#magic-label").textContent = `${state.magicShare}%`;
    $("#devil-label").textContent = `${100 - state.magicShare}%`;
    $("#powers").hidden = value < CAPS.mana;
    if (!$("#powers").hasChildNodes()) {
      $("#powers").innerHTML = `<span>The divine fruit offers you a gift</span><div>${Object.entries(POWERS).map(([key, power]) => `<button class="power-card" type="button" data-power="${key}"><b>${power.name}</b><small>${power.description}</small></button>`).join("")}</div>`;
    }
  } else {
    $("#powers").hidden = true;
  }
  controls.querySelectorAll("[data-patron]").forEach((button) => {
    button.classList.toggle("selected", button.dataset.patron === state.patron);
  });
}

function renderUpgrades() {
  const available = state.stage === "body" ? ["body"] : state.stage === "qi" ? ["qi"] : state.stage === "mana" ? ["mana"] : ["prayer"];
  const names = {
    body: ["Progressive overload", "Strength training compounds with every set."],
    qi: ["Meridian refinement", "Open your channels to cultivate Qi faster."],
    mana: ["Arcane reservoir", "Expand your capacity to channel mana."],
    prayer: ["Sacred offering", "Deepen your connection and gather favor faster."],
  };
  $("#upgrade-count").textContent = `${Object.values(state.upgrades).reduce((sum, level) => sum + level, 0)} refinements`;
  $("#upgrade-list").innerHTML = available.map((type) => {
    const cost = upgradeCost(state, type);
    const resource = type === "prayer" ? "favor" : type;
    return `<button class="upgrade-row" type="button" data-upgrade="${type}" ${state[resource] < cost ? "disabled" : ""}><span class="upgrade-glyph">✧</span><span class="upgrade-info"><b>${names[type][0]}</b><small>${names[type][1]}</small><small class="upgrade-level">LEVEL ${state.upgrades[type]}</small></span><span class="upgrade-cost">${compact(cost)}<small>${type === "prayer" ? "favor" : type}</small></span></button>`;
  }).join("");
}

function renderLegacy() {
  $("#shards-value").textContent = compact(state.shards);
  $("#followers-value").textContent = compact(state.followers);
  $("#god-level").textContent = state.deity ? `God ${godLevel(state)}` : "Mortal";
  $("#eons-value").textContent = compact(state.eons);
  $("#legacy-note").textContent = state.deity
    ? "Your followers feed your divinity. Every victory adds to your worshippers."
    : "Defeat three gods to claim a shard and ascend as a new god.";
  const unlocked = unlockedGodPowers(state);
  const next = GOD_TIER_POWERS.find((power) => power.level > godLevel(state));
  $("#tier-powers").innerHTML = [
    ...unlocked.map((power) => `<div class="tier-power"><b>✦ ${power.name}</b><small>${power.description}</small></div>`),
    next ? `<div class="tier-power locked"><b>LEVEL ${next.level} · ${next.name}</b><small>${next.description}</small></div>` : "",
  ].join("");
}

function renderBattle() {
  const boss = currentBoss(state);
  const cost = bossCost(state);
  const allPrimordialsDefeated = state.bossesDefeated >= 18;
  const groupNames = { gods: "OLYMPIANS", titans: "TITANS", primordials: "PRIMORDIALS" };
  $("#boss-heading").textContent = allPrimordialsDefeated ? "A new eternity awaits" : "A pantheon awaits";
  $("#boss-group").textContent = allPrimordialsDefeated ? "THE NEXT EON" : groupNames[boss.realm];
  $("#boss-name").textContent = allPrimordialsDefeated ? `Eon ${state.eons + 2}` : boss.name;
  $("#boss-glyph").textContent = boss.realm === "gods" ? "☼" : boss.realm === "titans" ? "⚒" : "✹";
  $("#boss-description").textContent = allPrimordialsDefeated
    ? "The primordial cycle is complete. Begin again in a harder age, keeping your divine legacy."
    : `${boss.name} demands ${compact(cost)} divine favor. Every victory grants shards and brings you closer to the primordial realm.`;
  if (boss.realm === "gods") {
    $("#boss-progress-label").textContent = `${boss.defeatedInRealm} / ${boss.totalInRealm} gods`;
  } else {
    $("#boss-progress-label").textContent = `${boss.defeatedInRealm} / ${boss.totalInRealm} ${boss.realm}`;
  }
  $("#boss-progress-count").textContent = `${state.bossesDefeated} defeated`;
  const battle = $("#battle-button");
  battle.hidden = state.stage !== "divinity" || allPrimordialsDefeated;
  battle.disabled = state.stage !== "divinity" || state.favor < cost;
  battle.textContent = state.stage !== "divinity" ? "Unlock divinity to challenge" : `Challenge ${boss.name} · ${compact(cost)} favor`;
  const ascend = $("#ascend-button");
  ascend.hidden = !canAscend(state) || allPrimordialsDefeated;
  ascend.disabled = !canAscend(state);
  ascend.textContent = "✦  Become a god";
  if (allPrimordialsDefeated) {
    battle.hidden = false;
    battle.disabled = false;
    battle.textContent = `Begin Eon ${state.eons + 2}`;
    battle.dataset.action = "eon";
  } else {
    delete battle.dataset.action;
  }
}

function render() {
  renderJourney();
  renderPhase();
  renderUpgrades();
  renderLegacy();
  renderBattle();
  save();
}

function advance() {
  const message = advanceRealm(state);
  if (message) {
    lastStage = null;
    showToast(message);
  }
}

document.addEventListener("click", (event) => {
  const target = event.target.closest("button");
  if (!target || target.disabled) return;
  if (target.dataset.action === "train") {
    train(state);
  } else if (target.dataset.action === "advance") {
    advance();
  } else if (target.dataset.action === "eon") {
    if (claimEon(state)) {
      lastStage = null;
      showToast(`Eon ${state.eons + 1} begins. The forces of creation grow stronger.`);
    }
  } else if (target.dataset.upgrade) {
    if (buyUpgrade(state, target.dataset.upgrade)) showToast("Refinement acquired.");
  } else if (target.dataset.power) {
    if (consumeFruit(state, target.dataset.power)) {
      lastStage = null;
      showToast(`${POWERS[target.dataset.power].name} awakens within you.`);
    }
  } else if (target.dataset.patron) {
    const gain = pray(state, target.dataset.patron);
    if (gain) showToast(`${target.dataset.patron} answers. +${compact(gain)} favor.`);
  } else if (target.id === "battle-button" && target.dataset.action !== "eon") {
    if (challengeBoss(state)) {
      const nextBossCount = state.bossesDefeated;
      showToast(nextBossCount === 3 ? "Three gods have fallen. You may now ascend as a god." : "Victory! A divine shard is yours.");
    }
  } else if (target.id === "ascend-button") {
    if (ascendAsGod(state)) {
      lastStage = null;
      showToast("You ascend. Your first worshippers gather.");
    }
  } else if (target.id === "reset-button") {
    if (window.confirm("Erase this legend and start over? This cannot be undone.")) {
      localStorage.removeItem(SAVE_KEY);
      window.location.reload();
    }
  }
  render();
});

document.addEventListener("input", (event) => {
  if (event.target.id === "magic-share") {
    setMagicShare(state, event.target.value);
    $("#magic-label").textContent = `${state.magicShare}%`;
    $("#devil-label").textContent = `${100 - state.magicShare}%`;
    save();
  }
});

setInterval(() => {
  tick(state, 1);
  state.lastTick = Date.now();
  if (state.bossesDefeated !== previousBossCount) {
    previousBossCount = state.bossesDefeated;
    lastStage = null;
  }
  render();
}, 1000);

render();
