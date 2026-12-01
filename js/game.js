/**
 * =========================================================
 * Cidade das Sombras — game.js
 * MVP de RPG social vampírico (inspirado em WoD / Mafia Wars)
 *
 * Organização:
 *  1. CONFIG     — constantes editáveis
 *  2. STATE      — estado e factories
 *  3. PERSIST    — localStorage
 *  4. MECHANICS  — sangue, ações, distritos, cooldowns
 *  5. TUTORIAL   — overlay guiado + meta
 *  6. RENDER     — UI
 *  7. INIT       — eventos e boot
 * =========================================================
 */
(function () {
  "use strict";

  /* ========================================================
   * 1. CONFIG
   * ======================================================== */

  var CONFIG = {
    SAVE_KEY: "cidadeDasSombras_v1",
    SAVE_VERSION: 2,

    /** Intervalo base de tick (ms) para regen e renda */
    TICK_MS: 4000,

    /** Máximo de ticks aplicados no catch-up offline (anti-farm) */
    CATCHUP_CAP: 30,

    /** Cap do log de eventos */
    LOG_CAP: 40,

    /** Custos e ganhos base */
    HUNT_BLOOD_COST: 2,
    HUNT_RESOURCES: 8,
    HUNT_XP: 2,
    HUNT_COOLDOWN_MS: 8000,

    INFLUENCE_BLOOD_COST: 3,
    INFLUENCE_RESOURCE_COST: 10,
    INFLUENCE_GAIN: 2,
    INFLUENCE_COOLDOWN_MS: 10000,

    ATTACK_BLOOD_COST: 4,
    ATTACK_FAIL_EXTRA_BLOOD: 2,
    ATTACK_FAIL_INFLUENCE_LOSS: 1,
    ATTACK_MIN_INFLUENCE: 3,
    ATTACK_COOLDOWN_MS: 15000,
    ATTACK_ROLL_MAX: 6,

    BLOOD_REGEN_PER_TICK: 1,
    START_BLOOD: 12,
    MAX_BLOOD: 20,
    START_INFLUENCE: 2,
    START_RESOURCES: 15,

    /**
     * Rivais NPC: a cada N ticks (em jogo ativo), uma facção rival
     * tenta tomar um distrito. Não roda no catch-up offline.
     */
    RIVAL_EVERY_N_TICKS: 5,
    RIVAL_POWER_BASE: 4,
    RIVAL_POWER_PER_OWNED: 1,
    RIVAL_ROLL_MAX: 6,
    /** Chance de mirar distrito do jogador (senão disputa entre NPCs) */
    RIVAL_TARGET_PLAYER_CHANCE: 0.65
  };

  /** Facções jogáveis */
  var FACTIONS = [
    {
      id: "camarilla",
      name: "Camarilla",
      blurb: "A Torre de Marfim: tradição, mascarada e poder político. Preferem controlar a cidade nas sombras, com regras e hierarquia."
    },
    {
      id: "sabbat",
      name: "Sabbat",
      blurb: "A Espada de Caim: guerra santa contra os anciões. Violentos, leais entre si e pouco preocupados com a Masquerade humana."
    },
    {
      id: "anarch",
      name: "Anarch",
      blurb: "O Movimento: liberdade acima de tronos. Rejeitam a tirania dos anciões e lutam por território sem se curvar a príncipes."
    }
  ];

  /**
   * Clãs com bônus passivos.
   * factionIds: facções onde o clã aparece na criação.
   */
  var CLANS = [
    {
      id: "ventrue",
      name: "Ventrue",
      factionIds: ["camarilla"],
      blurb: "Aristocratas do sangue. Mandam com dinheiro, títulos e influência institucional.",
      hint: "+25% influência ganha",
      bonuses: { influenceMult: 1.25 }
    },
    {
      id: "toreador",
      name: "Toreador",
      factionIds: ["camarilla"],
      blurb: "Artistas e sedutores. Movem a alta sociedade com charme e desejo.",
      hint: "−1 sangue ao aumentar influência",
      bonuses: { influenceBloodDiscount: 1 }
    },
    {
      id: "nosferatu",
      name: "Nosferatu",
      factionIds: ["camarilla", "anarch"],
      blurb: "Aparência amaldiçoada, rede de esgotos e segredos. Caçam onde ninguém olha.",
      hint: "+30% recursos na caça",
      bonuses: { huntResourceMult: 1.3 }
    },
    {
      id: "lasombra",
      name: "Lasombra",
      factionIds: ["sabbat"],
      blurb: "Senhores das trevas. Preferem o controle absoluto e o golpe certeiro.",
      hint: "+2 no roll de ataque",
      bonuses: { attackRollBonus: 2 }
    },
    {
      id: "tzimisce",
      name: "Tzimisce",
      factionIds: ["sabbat"],
      blurb: "Senhores da terra e da carne. Defendem o que consideram seu com obsessão.",
      hint: "+1 defesa nos distritos controlados",
      bonuses: { ownedDefenseBonus: 1 }
    },
    {
      id: "brujah",
      name: "Brujah",
      factionIds: ["sabbat", "anarch"],
      blurb: "Rebeldes e guerreiros. Atacam rápido, pensam depois.",
      hint: "−20% cooldown de ataque",
      bonuses: { attackCooldownMult: 0.8 }
    },
    {
      id: "gangrel",
      name: "Gangrel",
      factionIds: ["anarch"],
      blurb: "Bestas da periferia. Sobrevivem longe dos salões, ligados ao instinto.",
      hint: "+25% regeneração de sangue",
      bonuses: { regenMult: 1.25 }
    },
    {
      id: "malkavian",
      name: "Malkavian",
      factionIds: ["camarilla", "anarch"],
      blurb: "Oráculos partidos. A loucura revela caminhos — e às vezes devolve o sangue perdido.",
      hint: "15% de chance de reaver sangue em falha de ataque",
      bonuses: { failRefundChance: 0.15 }
    }
  ];

  /** Distritos iniciais da cidade (dono = facção controladora) */
  var DISTRICT_TEMPLATES = [
    { id: "centro", name: "Centro Histórico", ownerFaction: "camarilla", defense: 8, income: 3 },
    { id: "docks", name: "Docks do Porto", ownerFaction: "sabbat", defense: 7, income: 4 },
    { id: "universidade", name: "Universidade", ownerFaction: "anarch", defense: 5, income: 2 },
    { id: "industrial", name: "Zona Industrial", ownerFaction: "sabbat", defense: 6, income: 3 },
    { id: "jardins", name: "Jardins Altos", ownerFaction: "camarilla", defense: 9, income: 5 },
    { id: "necropole", name: "Necrópole", ownerFaction: "anarch", defense: 6, income: 2 },
    { id: "bazar", name: "Bazar Noturno", ownerFaction: "camarilla", defense: 5, income: 3 },
    { id: "ferroviaria", name: "Estação Ferroviária", ownerFaction: "sabbat", defense: 7, income: 4 }
  ];

  var TUTORIAL_STEPS = [
    {
      title: "Bem-vindo à noite",
      body: "Você é um Cainita recém-despertado. Sangue alimenta suas ações; influência decide quem manda; recursos sustentam a guerra de facções."
    },
    {
      title: "Sangue",
      body: "A barra de sangue regenera sozinha com o tempo. Sem sangue, você não age. Clãs como Gangrel regeneram mais rápido."
    },
    {
      title: "Ações",
      body: "Caçe para ganhar recursos. Gaste sangue e recursos para aumentar influência. Cada ação tem um breve cooldown."
    },
      {
      title: "Distritos",
      body: "A cidade é dividida em distritos. Ataque os que não são da sua facção. Vitória muda o dono; falha custa sangue e influência."
    },
    {
      title: "Rivais na noite",
      body: "Camarilla, Sabbat e Anarch também se movem sozinhos. De tempos em tempos uma facção rival tenta tomar distritos — inclusive os seus. Olhe o alerta acima do mapa e as Crônicas."
    },
    {
      title: "Sua primeira meta",
      body: "O progresso é salvo automaticamente neste navegador. Você pode limpar tudo em Recomeçar.",
      goal: "Meta: conquiste 1 distrito para sua facção."
    }
  ];

  /* ========================================================
   * 2. STATE
   * ======================================================== */

  /** @type {object|null} */
  var state = null;
  var tickTimer = null;
  var uiTimer = null;
  var toastTimer = null;

  function cloneDistricts() {
    return DISTRICT_TEMPLATES.map(function (d) {
      return {
        id: d.id,
        name: d.name,
        ownerFaction: d.ownerFaction,
        defense: d.defense,
        income: d.income
      };
    });
  }

  function createPlayer(name, factionId, clanId) {
    return {
      name: name,
      faction: factionId || null,
      clan: clanId || null,
      blood: CONFIG.START_BLOOD,
      maxBlood: CONFIG.MAX_BLOOD,
      influence: CONFIG.START_INFLUENCE,
      resources: CONFIG.START_RESOURCES,
      xp: 0
    };
  }

  /**
   * @param {string} name
   * @param {string|null} factionId
   * @param {string|null} clanId
   * @param {{ needsAllegiance?: boolean, withTutorial?: boolean }} [opts]
   */
  function createFreshState(name, factionId, clanId, opts) {
    opts = opts || {};
    var needsAllegiance = !!opts.needsAllegiance;
    return {
      version: CONFIG.SAVE_VERSION,
      player: createPlayer(name, factionId, clanId),
      districts: cloneDistricts(),
      log: [],
      /** Facção/clã ainda não escolhidos (primeira vez no hub) */
      needsAllegiance: needsAllegiance,
      tutorial: {
        active: false,
        step: 0,
        completed: false,
        goalDone: false
      },
      /** Apresentação pós-tutorial: facções → clãs */
      lore: {
        active: false,
        phase: null,
        step: 0,
        completed: false
      },
      cooldowns: {
        hunt: 0,
        influence: 0,
        attack: 0
      },
      /** Contador de ticks para disparar rivais NPC */
      rivalTick: 0,
      /** Última ameaça/rivalidade (UI) */
      rivalStatus: {
        text: "A cidade observa em silêncio…",
        level: "calm",
        lastHitDistrictId: null,
        lastHitAt: 0
      },
      lastTick: Date.now(),
      createdAt: Date.now()
    };
  }

  function getFaction(id) {
    for (var i = 0; i < FACTIONS.length; i++) {
      if (FACTIONS[i].id === id) return FACTIONS[i];
    }
    return FACTIONS[0];
  }

  function getClan(id) {
    for (var i = 0; i < CLANS.length; i++) {
      if (CLANS[i].id === id) return CLANS[i];
    }
    return CLANS[0];
  }

  function clansForFaction(factionId) {
    return CLANS.filter(function (c) {
      return c.factionIds.indexOf(factionId) !== -1;
    });
  }

  function clanBonuses() {
    if (!state || !state.player.clan) return {};
    return getClan(state.player.clan).bonuses || {};
  }

  function hasAllegiance() {
    return !!(state && state.player.faction && state.player.clan && !state.needsAllegiance);
  }

  function ownedDistrictCount() {
    var faction = state.player.faction;
    if (!faction) return 0;
    var n = 0;
    for (var i = 0; i < state.districts.length; i++) {
      if (state.districts[i].ownerFaction === faction) n++;
    }
    return n;
  }

  function effectiveDefense(district) {
    var bonus = 0;
    if (state.player.faction && district.ownerFaction === state.player.faction) {
      bonus = clanBonuses().ownedDefenseBonus || 0;
    }
    return district.defense + bonus;
  }

  /* ========================================================
   * 3. PERSIST
   * ======================================================== */

  function save() {
    if (!state) return;
    try {
      localStorage.setItem(CONFIG.SAVE_KEY, JSON.stringify(state));
    } catch (err) {
      console.warn("Não foi possível salvar:", err);
    }
  }

  function load() {
    try {
      var raw = localStorage.getItem(CONFIG.SAVE_KEY);
      if (!raw) return null;
      var data = JSON.parse(raw);
      return migrateSave(data);
    } catch (err) {
      console.warn("Save corrompido, ignorando:", err);
      return null;
    }
  }

  /** Migração mínima por versão (pronta para saves futuros). */
  function migrateSave(data) {
    if (!data || typeof data !== "object") return null;
    if (!data.player || !data.districts) return null;
    if (!data.version) data.version = 1;
    if (!data.cooldowns) {
      data.cooldowns = { hunt: 0, influence: 0, attack: 0 };
    }
    if (!data.tutorial) {
      data.tutorial = { active: false, step: 0, completed: true, goalDone: false };
    }
    if (typeof data.tutorial.goalDone !== "boolean") {
      data.tutorial.goalDone = ownedCountIn(data) > 0;
    }
    if (typeof data.rivalTick !== "number") data.rivalTick = 0;
    if (!data.rivalStatus) {
      data.rivalStatus = {
        text: "A cidade observa em silêncio…",
        level: "calm",
        lastHitDistrictId: null,
        lastHitAt: 0
      };
    }
    if (typeof data.needsAllegiance !== "boolean") {
      data.needsAllegiance = !(data.player && data.player.faction && data.player.clan);
    }
    if (!data.lore) {
      data.lore = {
        active: false,
        phase: null,
        step: 0,
        completed: !data.needsAllegiance
      };
    }
    data.version = CONFIG.SAVE_VERSION;
    if (!data.lastTick) data.lastTick = Date.now();
    return data;
  }

  function ownedCountIn(data) {
    var n = 0;
    var f = data.player && data.player.faction;
    if (!f || !data.districts) return 0;
    for (var i = 0; i < data.districts.length; i++) {
      if (data.districts[i].ownerFaction === f) n++;
    }
    return n;
  }

  function clearSave() {
    try {
      localStorage.removeItem(CONFIG.SAVE_KEY);
    } catch (err) {
      /* ignore */
    }
  }

  /* ========================================================
   * 4. MECHANICS
   * ======================================================== */

  function pushLog(message, kind) {
    state.log.unshift({
      message: message,
      kind: kind || "system",
      at: Date.now()
    });
    if (state.log.length > CONFIG.LOG_CAP) {
      state.log.length = CONFIG.LOG_CAP;
    }
  }

  function cooldownRemaining(key) {
    var until = state.cooldowns[key] || 0;
    return Math.max(0, until - Date.now());
  }

  function setCooldown(key, ms) {
    state.cooldowns[key] = Date.now() + ms;
  }

  function canAffordBlood(cost) {
    return state.player.blood >= cost;
  }

  function spendBlood(cost) {
    state.player.blood = Math.max(0, state.player.blood - cost);
    pulseBlood();
  }

  function gainBlood(amount) {
    var before = state.player.blood;
    state.player.blood = Math.min(state.player.maxBlood, state.player.blood + amount);
    if (state.player.blood > before) pulseBlood();
  }

  /**
   * Aplica ticks acumulados desde lastTick, com teto CATCHUP_CAP.
   */
  function applyCatchUp() {
    var now = Date.now();
    var elapsed = now - (state.lastTick || now);
    var ticks = Math.floor(elapsed / CONFIG.TICK_MS);
    if (ticks <= 0) {
      state.lastTick = now;
      return;
    }
    if (ticks > CONFIG.CATCHUP_CAP) ticks = CONFIG.CATCHUP_CAP;

    for (var i = 0; i < ticks; i++) {
      // Rivais não punem o jogador offline — só regen e renda
      tickOnce(false, { skipRivals: true });
    }
    state.lastTick = now;
  }

  /**
   * @param {boolean} [doSave]
   * @param {{ skipRivals?: boolean }} [opts]
   */
  function tickOnce(doSave, opts) {
    opts = opts || {};

    // Regeneração de sangue (bônus Gangrel)
    var regen = CONFIG.BLOOD_REGEN_PER_TICK * (clanBonuses().regenMult || 1);
    // Acumula frações via contador interno
    if (!state._regenAcc) state._regenAcc = 0;
    state._regenAcc += regen;
    var whole = Math.floor(state._regenAcc);
    if (whole > 0) {
      gainBlood(whole);
      state._regenAcc -= whole;
    }

    // Renda passiva dos distritos da facção
    var income = 0;
    var faction = state.player.faction;
    for (var i = 0; i < state.districts.length; i++) {
      if (state.districts[i].ownerFaction === faction) {
        income += state.districts[i].income;
      }
    }
    if (income > 0) {
      state.player.resources += income;
    }

    if (!opts.skipRivals && hasAllegiance()) {
      state.rivalTick = (state.rivalTick || 0) + 1;
      if (state.rivalTick >= CONFIG.RIVAL_EVERY_N_TICKS) {
        state.rivalTick = 0;
        rivalStrike();
      }
    }

    state.lastTick = Date.now();
    if (doSave !== false) save();
  }

  /** Conta distritos de uma facção. */
  function countOwnedBy(factionId) {
    var n = 0;
    for (var i = 0; i < state.districts.length; i++) {
      if (state.districts[i].ownerFaction === factionId) n++;
    }
    return n;
  }

  /**
   * Facção rival tenta conquistar um distrito.
   * Prioriza território do jogador; senão disputa entre NPCs.
   */
  function rivalStrike() {
    var playerFaction = state.player.faction;
    var rivals = FACTIONS.filter(function (f) {
      return f.id !== playerFaction;
    });
    if (!rivals.length) return;

    // Prefere o rival com menos território (pressiona o mapa)
    rivals.sort(function (a, b) {
      return countOwnedBy(a.id) - countOwnedBy(b.id);
    });
    var attacker = rivals[0];
    if (rivals.length > 1 && Math.random() < 0.35) {
      attacker = rivals[1 + Math.floor(Math.random() * (rivals.length - 1))] || rivals[0];
    }

    var playerDistricts = state.districts.filter(function (d) {
      return d.ownerFaction === playerFaction;
    });
    var otherDistricts = state.districts.filter(function (d) {
      return d.ownerFaction !== attacker.id && d.ownerFaction !== playerFaction;
    });

    var target = null;
    var aimingPlayer = false;

    if (playerDistricts.length && Math.random() < CONFIG.RIVAL_TARGET_PLAYER_CHANCE) {
      target = playerDistricts[Math.floor(Math.random() * playerDistricts.length)];
      aimingPlayer = true;
    } else if (otherDistricts.length) {
      target = otherDistricts[Math.floor(Math.random() * otherDistricts.length)];
    } else if (playerDistricts.length) {
      target = playerDistricts[Math.floor(Math.random() * playerDistricts.length)];
      aimingPlayer = true;
    }

    if (!target) {
      setRivalStatus(
        getFaction(attacker.id).name + " observa a cidade, sem alvo claro.",
        "calm",
        null
      );
      return;
    }

    var ownedByAttacker = countOwnedBy(attacker.id);
    var roll = 1 + Math.floor(Math.random() * CONFIG.RIVAL_ROLL_MAX);
    var power =
      CONFIG.RIVAL_POWER_BASE +
      ownedByAttacker * CONFIG.RIVAL_POWER_PER_OWNED +
      roll;
    var defense = aimingPlayer ? effectiveDefense(target) : target.defense;
    var attackerName = getFaction(attacker.id).name;
    var defenderName = getFaction(target.ownerFaction).name;

    shakeDistrict(target.id);

    if (power > defense) {
      target.ownerFaction = attacker.id;
      if (aimingPlayer) {
        pushLog(
          "Rivais! " + attackerName + " tomou " + target.name + " de você (poder " +
            power + " vs defesa " + defense + ").",
          "rival"
        );
        showToast(attackerName + " conquistou " + target.name + "!");
        setRivalStatus(
          attackerName + " arrancou " + target.name + " das suas garras.",
          "danger",
          target.id
        );
      } else {
        pushLog(
          attackerName + " tomou " + target.name + " de " + defenderName +
            " (poder " + power + " vs defesa " + defense + ").",
          "rival"
        );
        setRivalStatus(
          attackerName + " avançou sobre " + target.name + ".",
          "warn",
          target.id
        );
      }
    } else {
      if (aimingPlayer) {
        pushLog(
          "Sua defesa em " + target.name + " repeliu " + attackerName +
            " (poder " + power + " vs defesa " + defense + ").",
          "success"
        );
        showToast("Defesa bem-sucedida em " + target.name);
        setRivalStatus(
          attackerName + " falhou ao atacar " + target.name + ".",
          "warn",
          target.id
        );
      } else {
        pushLog(
          defenderName + " manteve " + target.name + " contra " + attackerName + ".",
          "system"
        );
        setRivalStatus(
          "Escaramuça em " + target.name + " — " + defenderName + " resiste.",
          "calm",
          target.id
        );
      }
    }
  }

  function setRivalStatus(text, level, districtId) {
    state.rivalStatus = {
      text: text,
      level: level || "calm",
      lastHitDistrictId: districtId || null,
      lastHitAt: Date.now()
    };
  }

  function actionHunt() {
    if (!hasAllegiance()) {
      showToast("Escolha facção e clã antes de agir.");
      syncOnboardingUI();
      return;
    }
    var cd = cooldownRemaining("hunt");
    if (cd > 0) {
      showToast("Caça em cooldown (" + formatSeconds(cd) + ")");
      return;
    }
    var cost = CONFIG.HUNT_BLOOD_COST;
    if (!canAffordBlood(cost)) {
      showToast("Sangue insuficiente para caçar.");
      return;
    }

    spendBlood(cost);
    var mult = clanBonuses().huntResourceMult || 1;
    var gained = Math.round(CONFIG.HUNT_RESOURCES * mult);
    state.player.resources += gained;
    state.player.xp += CONFIG.HUNT_XP;
    setCooldown("hunt", CONFIG.HUNT_COOLDOWN_MS);

    pushLog("Você caçou nas ruas e obteve " + gained + " recursos.", "success");
    save();
    renderAll();
  }

  function actionInfluence() {
    if (!hasAllegiance()) {
      showToast("Escolha facção e clã antes de agir.");
      syncOnboardingUI();
      return;
    }
    var cd = cooldownRemaining("influence");
    if (cd > 0) {
      showToast("Influência em cooldown (" + formatSeconds(cd) + ")");
      return;
    }

    var discount = clanBonuses().influenceBloodDiscount || 0;
    var bloodCost = Math.max(1, CONFIG.INFLUENCE_BLOOD_COST - discount);
    var resCost = CONFIG.INFLUENCE_RESOURCE_COST;

    if (!canAffordBlood(bloodCost)) {
      showToast("Sangue insuficiente.");
      return;
    }
    if (state.player.resources < resCost) {
      showToast("Recursos insuficientes. Caçe primeiro.");
      return;
    }

    spendBlood(bloodCost);
    state.player.resources -= resCost;

    var mult = clanBonuses().influenceMult || 1;
    var gained = Math.max(1, Math.round(CONFIG.INFLUENCE_GAIN * mult));
    state.player.influence += gained;
    state.player.xp += 1;
    setCooldown("influence", CONFIG.INFLUENCE_COOLDOWN_MS);

    pushLog("Sua influência cresceu em +" + gained + ".", "success");
    save();
    renderAll();
  }

  function actionAttack(districtId) {
    if (!hasAllegiance()) {
      showToast("Escolha facção e clã antes de agir.");
      syncOnboardingUI();
      return;
    }
    var cd = cooldownRemaining("attack");
    if (cd > 0) {
      showToast("Ataque em cooldown (" + formatSeconds(cd) + ")");
      return;
    }

    var district = null;
    for (var i = 0; i < state.districts.length; i++) {
      if (state.districts[i].id === districtId) {
        district = state.districts[i];
        break;
      }
    }
    if (!district) return;

    if (district.ownerFaction === state.player.faction) {
      showToast("Este distrito já é da sua facção.");
      return;
    }

    if (state.player.influence < CONFIG.ATTACK_MIN_INFLUENCE) {
      showToast("Precisa de pelo menos " + CONFIG.ATTACK_MIN_INFLUENCE + " de influência.");
      return;
    }

    var bloodCost = CONFIG.ATTACK_BLOOD_COST;
    if (!canAffordBlood(bloodCost)) {
      showToast("Sangue insuficiente para atacar.");
      return;
    }

    spendBlood(bloodCost);

    var roll = 1 + Math.floor(Math.random() * CONFIG.ATTACK_ROLL_MAX);
    var rollBonus = clanBonuses().attackRollBonus || 0;
    var power = state.player.influence + roll + rollBonus;
    var defense = district.defense;

    var cdMult = clanBonuses().attackCooldownMult || 1;
    setCooldown("attack", Math.round(CONFIG.ATTACK_COOLDOWN_MS * cdMult));

    shakeDistrict(districtId);

    if (power > defense) {
      var oldOwner = getFaction(district.ownerFaction).name;
      district.ownerFaction = state.player.faction;
      state.player.xp += 5;
      pushLog(
        "Vitória em " + district.name + "! Tomado de " + oldOwner + " (poder " + power + " vs defesa " + defense + ").",
        "success"
      );
      showToast("Distrito conquistado: " + district.name);

      if (!state.tutorial.goalDone) {
        state.tutorial.goalDone = true;
        pushLog("Meta cumprida: você conquistou um distrito.", "system");
      }
    } else {
      // Falha: custo extra
      spendBlood(CONFIG.ATTACK_FAIL_EXTRA_BLOOD);
      state.player.influence = Math.max(0, state.player.influence - CONFIG.ATTACK_FAIL_INFLUENCE_LOSS);

      var refundChance = clanBonuses().failRefundChance || 0;
      var refunded = false;
      if (refundChance > 0 && Math.random() < refundChance) {
        gainBlood(CONFIG.ATTACK_FAIL_EXTRA_BLOOD);
        refunded = true;
      }

      var failMsg =
        "Fracasso em " + district.name + " (poder " + power + " vs defesa " + defense + "). Perdeu sangue e influência.";
      if (refunded) failMsg += " Visões malkavianas devolveram parte do sangue.";
      pushLog(failMsg, "fail");
      showToast("Ataque falhou.");
    }

    save();
    renderAll();
  }

  function formatSeconds(ms) {
    return Math.ceil(ms / 1000) + "s";
  }

  /* ========================================================
   * 5. ALLEGIANCE + TUTORIAL
   * ======================================================== */

  function openAllegiance() {
    if (!state) return;
    el("allegiance-overlay").classList.remove("hidden");
    el("tutorial-overlay").classList.add("hidden");
    populateFactionSelect();
    populateClanSelect();
  }

  function closeAllegiance() {
    el("allegiance-overlay").classList.add("hidden");
  }

  function confirmAllegiance(factionId, clanId) {
    if (!state) return;
    state.player.faction = factionId;
    state.player.clan = clanId;
    state.needsAllegiance = false;
    if (state.lore) {
      state.lore.active = false;
      state.lore.completed = true;
    }
    var faction = getFaction(factionId);
    var clan = getClan(clanId);
    pushLog(
      state.player.name + " jura lealdade à " + faction.name + " (Clã " + clan.name + ").",
      "system"
    );
    closeAllegiance();
    save();
    renderAll();
    showToast("Lealdade selada: " + faction.name + " · " + clan.name);
  }

  function openTutorial(fromStart) {
    if (!state) return;
    if (state.lore) state.lore.active = false;
    closeAllegiance();
    if (fromStart) {
      state.tutorial.active = true;
      state.tutorial.step = 0;
    } else {
      state.tutorial.active = true;
      if (state.tutorial.completed) state.tutorial.step = 0;
    }
    renderGuideOverlay();
    save();
  }

  function afterTutorial() {
    if (!state) return;
    state.tutorial.active = false;
    state.tutorial.completed = true;
    if (state.needsAllegiance) {
      startLoreFactions();
    } else {
      renderGuideOverlay();
      save();
    }
  }

  function nextTutorialStep() {
    if (!state) return;
    if (state.tutorial.step >= TUTORIAL_STEPS.length - 1) {
      afterTutorial();
      return;
    }
    state.tutorial.step += 1;
    renderGuideOverlay();
    save();
  }

  function startLoreFactions() {
    state.lore = state.lore || {};
    state.lore.active = true;
    state.lore.phase = "factions";
    state.lore.step = 0;
    state.lore.completed = false;
    state.tutorial.active = false;
    closeAllegiance();
    renderGuideOverlay();
    save();
  }

  function startLoreClans() {
    state.lore.active = true;
    state.lore.phase = "clans";
    state.lore.step = 0;
    state.tutorial.active = false;
    closeAllegiance();
    renderGuideOverlay();
    save();
  }

  function finishLoreAndChoose() {
    state.lore.active = false;
    state.lore.completed = true;
    state.tutorial.active = false;
    renderGuideOverlay();
    openAllegiance();
    save();
  }

  function nextLoreStep() {
    if (!state || !state.lore || !state.lore.active) return;
    var list = state.lore.phase === "factions" ? FACTIONS : CLANS;
    if (state.lore.step >= list.length - 1) {
      if (state.lore.phase === "factions") {
        startLoreClans();
      } else {
        finishLoreAndChoose();
      }
      return;
    }
    state.lore.step += 1;
    renderGuideOverlay();
    save();
  }

  function skipGuide() {
    if (!state) return;
    if (state.lore && state.lore.active) {
      finishLoreAndChoose();
      return;
    }
    if (state.tutorial.active) {
      afterTutorial();
    }
  }

  function clanFactionLabels(clan) {
    return clan.factionIds
      .map(function (id) {
        return getFaction(id).name;
      })
      .join(" / ");
  }

  /**
   * Overlay unificado: tutorial OU apresentação de facções/clãs.
   */
  function renderGuideOverlay() {
    var overlay = el("tutorial-overlay");
    if (!state) {
      overlay.classList.add("hidden");
      return;
    }

    if (state.lore && state.lore.active) {
      var list = state.lore.phase === "factions" ? FACTIONS : CLANS;
      var step = state.lore.step;
      var item = list[step];
      overlay.classList.remove("hidden");

      if (state.lore.phase === "factions") {
        el("tutorial-step-indicator").textContent =
          "Facções · " + (step + 1) + " / " + list.length;
        el("tutorial-title").textContent = item.name;
        el("tutorial-body").textContent = item.blurb;
        el("tutorial-goal").classList.add("hidden");
        el("btn-tutorial-next").textContent =
          step >= list.length - 1 ? "Ver os clãs" : "Próxima facção";
        el("btn-tutorial-skip").textContent = "Pular apresentações";
      } else {
        el("tutorial-step-indicator").textContent =
          "Clãs · " + (step + 1) + " / " + list.length;
        el("tutorial-title").textContent = "Clã " + item.name;
        el("tutorial-body").textContent =
          item.blurb + " Presente em: " + clanFactionLabels(item) + ".";
        var goalEl = el("tutorial-goal");
        goalEl.textContent = "Bônus: " + item.hint;
        goalEl.classList.remove("hidden");
        el("btn-tutorial-next").textContent =
          step >= list.length - 1 ? "Escolher lealdade" : "Próximo clã";
        el("btn-tutorial-skip").textContent = "Pular apresentações";
      }
      return;
    }

    if (!state.tutorial.active) {
      overlay.classList.add("hidden");
      return;
    }

    var tStep = state.tutorial.step;
    var data = TUTORIAL_STEPS[tStep];
    overlay.classList.remove("hidden");
    el("tutorial-step-indicator").textContent = tStep + 1 + " / " + TUTORIAL_STEPS.length;
    el("tutorial-title").textContent = data.title;
    el("tutorial-body").textContent = data.body;

    var tGoal = el("tutorial-goal");
    if (data.goal) {
      tGoal.textContent = data.goal + (state.tutorial.goalDone ? " ✓" : "");
      tGoal.classList.remove("hidden");
    } else {
      tGoal.classList.add("hidden");
    }

    var nextBtn = el("btn-tutorial-next");
    if (tStep >= TUTORIAL_STEPS.length - 1) {
      nextBtn.textContent = state.needsAllegiance ? "Conhecer as facções" : "Começar";
    } else {
      nextBtn.textContent = "Próximo";
    }
    el("btn-tutorial-skip").textContent = "Pular";
  }

  /** Compat: código antigo chama renderTutorial */
  function renderTutorial() {
    renderGuideOverlay();
  }

  /**
   * Decide o que mostrar no onboarding (tutorial → lore → juramento).
   */
  function syncOnboardingUI() {
    if (!state) return;

    if (!state.needsAllegiance) {
      if (state.lore) state.lore.active = false;
      closeAllegiance();
      renderGuideOverlay();
      return;
    }

    if (!state.tutorial.completed) {
      if (state.lore) state.lore.active = false;
      closeAllegiance();
      if (!state.tutorial.active) {
        state.tutorial.active = true;
      }
      renderGuideOverlay();
      return;
    }

    if (!state.lore.completed) {
      closeAllegiance();
      state.tutorial.active = false;
      if (!state.lore.active) {
        if (!state.lore.phase) {
          startLoreFactions();
          return;
        }
        state.lore.active = true;
      }
      renderGuideOverlay();
      return;
    }

    if (state.lore) state.lore.active = false;
    state.tutorial.active = false;
    renderGuideOverlay();
    openAllegiance();
  }

  /* ========================================================
   * 6. RENDER
   * ======================================================== */

  function el(id) {
    return document.getElementById(id);
  }

  function showCreate() {
    el("screen-create").classList.remove("hidden");
    el("screen-hub").classList.add("hidden");
  }

  function showHub() {
    el("screen-create").classList.add("hidden");
    el("screen-hub").classList.remove("hidden");
  }

  function pulseBlood() {
    var wrap = document.querySelector(".blood-stat");
    if (!wrap) return;
    wrap.classList.remove("pulse");
    // force reflow
    void wrap.offsetWidth;
    wrap.classList.add("pulse");
    setTimeout(function () {
      wrap.classList.remove("pulse");
    }, 520);
  }

  function shakeDistrict(id) {
    var node = document.querySelector('[data-district-id="' + id + '"]');
    if (!node) return;
    node.classList.remove("shake");
    void node.offsetWidth;
    node.classList.add("shake");
    setTimeout(function () {
      node.classList.remove("shake");
    }, 450);
  }

  function showToast(msg) {
    var t = el("toast");
    t.textContent = msg;
    t.classList.remove("hidden");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      t.classList.add("hidden");
    }, 2600);
  }

  function populateFactionSelect() {
    var sel = el("select-faction");
    sel.innerHTML = "";
    FACTIONS.forEach(function (f) {
      var opt = document.createElement("option");
      opt.value = f.id;
      opt.textContent = f.name;
      sel.appendChild(opt);
    });
  }

  function populateClanSelect() {
    var factionId = el("select-faction").value;
    var sel = el("select-clan");
    var list = clansForFaction(factionId);
    sel.innerHTML = "";
    list.forEach(function (c) {
      var opt = document.createElement("option");
      opt.value = c.id;
      opt.textContent = c.name;
      sel.appendChild(opt);
    });
    updateClanHint();
  }

  function updateClanHint() {
    var clan = getClan(el("select-clan").value);
    el("clan-bonus-hint").textContent = clan ? "Bônus: " + clan.hint : "";
  }

  function renderStatus() {
    var p = state.player;
    var pct = Math.round((p.blood / p.maxBlood) * 100);
    el("blood-text").textContent = p.blood + " / " + p.maxBlood;
    el("blood-bar").style.width = pct + "%";
    el("blood-bar-wrap").setAttribute("aria-valuenow", String(pct));
    el("influence-text").textContent = String(p.influence);
    el("resources-text").textContent = String(p.resources);
    el("districts-owned-text").textContent = String(ownedDistrictCount());

    if (hasAllegiance()) {
      var faction = getFaction(p.faction);
      var clan = getClan(p.clan);
      el("player-identity").textContent =
        p.name + " · " + faction.name + " · Clã " + clan.name;
      el("clan-passive-note").textContent = "Bônus do clã: " + clan.hint;
    } else {
      el("player-identity").textContent = p.name + " · sem lealdade definida";
      el("clan-passive-note").textContent = "Escolha facção e clã para despertar seus bônus.";
    }

    var emptyBlood = hasAllegiance() && p.blood < CONFIG.HUNT_BLOOD_COST;
    el("empty-actions-hint").classList.toggle("hidden", !emptyBlood);
    el("empty-districts-hint").classList.toggle(
      "hidden",
      !hasAllegiance() || ownedDistrictCount() > 0
    );
  }

  function renderActions() {
    var huntCd = cooldownRemaining("hunt");
    var infCd = cooldownRemaining("influence");
    var discount = clanBonuses().influenceBloodDiscount || 0;
    var bloodCostInf = Math.max(1, CONFIG.INFLUENCE_BLOOD_COST - discount);
    var huntMult = clanBonuses().huntResourceMult || 1;
    var huntGain = Math.round(CONFIG.HUNT_RESOURCES * huntMult);

    var huntBtn = el("btn-hunt");
    var infBtn = el("btn-influence");

    el("meta-hunt").textContent =
      "Custo: " + CONFIG.HUNT_BLOOD_COST + " sangue · +" + huntGain + " recursos" +
      (huntCd > 0 ? " · CD " + formatSeconds(huntCd) : "");

    el("meta-influence").textContent =
      "Custo: " + bloodCostInf + " sangue + " + CONFIG.INFLUENCE_RESOURCE_COST + " recursos" +
      (infCd > 0 ? " · CD " + formatSeconds(infCd) : "");

    huntBtn.disabled =
      !hasAllegiance() ||
      huntCd > 0 ||
      state.player.blood < CONFIG.HUNT_BLOOD_COST;
    infBtn.disabled =
      !hasAllegiance() ||
      infCd > 0 ||
      state.player.blood < bloodCostInf ||
      state.player.resources < CONFIG.INFLUENCE_RESOURCE_COST;

    huntBtn.classList.toggle("on-cooldown", huntCd > 0);
    infBtn.classList.toggle("on-cooldown", infCd > 0);
  }

  function renderRivalStatus() {
    var node = el("rival-status");
    if (!node || !state.rivalStatus) return;
    node.textContent = state.rivalStatus.text;
    node.setAttribute("data-level", state.rivalStatus.level || "calm");
  }

  function renderDistricts() {
    var list = el("district-list");
    list.innerHTML = "";
    var attackCd = cooldownRemaining("attack");
    var cdMult = clanBonuses().attackCooldownMult || 1;
    var attackCdLabel = attackCd > 0 ? " · CD " + formatSeconds(attackCd) : "";
    var hitId = state.rivalStatus && state.rivalStatus.lastHitDistrictId;
    var hitFresh =
      hitId &&
      state.rivalStatus.lastHitAt &&
      Date.now() - state.rivalStatus.lastHitAt < 12000;

    state.districts.forEach(function (d) {
      var owned = d.ownerFaction === state.player.faction;
      var li = document.createElement("li");
      var cls = "district-item" + (owned ? " owned" : "");
      if (hitFresh && d.id === hitId) cls += " rival-hit";
      li.className = cls;
      li.setAttribute("data-district-id", d.id);

      var faction = getFaction(d.ownerFaction);
      var info = document.createElement("div");
      info.className = "district-info";
      info.innerHTML =
        "<h3>" + escapeHtml(d.name) + "</h3>" +
        '<p class="district-meta">' +
        '<span class="faction-tag ' + faction.id + '">' + escapeHtml(faction.name) + "</span>" +
        "Defesa " + d.defense + " · Renda +" + d.income + "/tick" +
        "</p>";

      var actionWrap = document.createElement("div");
      if (owned) {
        var badge = document.createElement("span");
        badge.className = "owned-badge";
        badge.textContent = "Controlado";
        actionWrap.appendChild(badge);
      } else {
        var btn = document.createElement("button");
        btn.type = "button";
        btn.className = "btn-attack";
        btn.textContent = "Atacar";
        btn.title =
          "Custo: " + CONFIG.ATTACK_BLOOD_COST + " sangue · mín. influência " +
          CONFIG.ATTACK_MIN_INFLUENCE + attackCdLabel;
        btn.disabled =
          !hasAllegiance() ||
          attackCd > 0 ||
          state.player.blood < CONFIG.ATTACK_BLOOD_COST ||
          state.player.influence < CONFIG.ATTACK_MIN_INFLUENCE;
        btn.addEventListener("click", function () {
          actionAttack(d.id);
        });
        actionWrap.appendChild(btn);
      }

      li.appendChild(info);
      li.appendChild(actionWrap);
      list.appendChild(li);
    });

    // silencia lint de variável não usada em alguns ambientes
    void cdMult;
  }

  function renderLog() {
    var ul = el("event-log");
    ul.innerHTML = "";
    if (!state.log.length) {
      var empty = document.createElement("li");
      empty.className = "system";
      empty.textContent = "A noite ainda não escreveu sua crônica.";
      ul.appendChild(empty);
      return;
    }
    state.log.forEach(function (entry) {
      var li = document.createElement("li");
      li.className = entry.kind || "system";
      var time = document.createElement("span");
      time.className = "event-time";
      time.textContent = formatClock(entry.at);
      li.appendChild(time);
      li.appendChild(document.createTextNode(entry.message));
      ul.appendChild(li);
    });
  }

  function formatClock(ts) {
    var d = new Date(ts);
    var h = String(d.getHours()).padStart(2, "0");
    var m = String(d.getMinutes()).padStart(2, "0");
    var s = String(d.getSeconds()).padStart(2, "0");
    return h + ":" + m + ":" + s;
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function renderAll() {
    if (!state) return;
    showHub();
    renderStatus();
    renderActions();
    renderRivalStatus();
    renderDistricts();
    renderLog();
    syncOnboardingUI();
  }

  /* ========================================================
   * 7. INIT
   * ======================================================== */

  function startCharacter(name, isQuick) {
    if (isQuick) {
      state = createFreshState(name, "camarilla", "ventrue", {
        needsAllegiance: false
      });
      state.lore.completed = true;
      pushLog("Entrada rápida: " + name + " desperta sob a Camarilla.", "system");
      save();
      startLoops();
      renderAll();
      openTutorial(true);
      return;
    }

    state = createFreshState(name, null, null, { needsAllegiance: true });
    pushLog(name + " desperta nas sombras — ainda sem lealdade.", "system");
    save();
    startLoops();
    renderAll();
    openTutorial(true);
  }

  function resumeGame(saved) {
    state = saved;
    applyCatchUp();
    save();
    startLoops();
    renderAll();
  }

  function startLoops() {
    stopLoops();
    tickTimer = setInterval(function () {
      if (!state) return;
      var beforeLog = state.log.length;
      var beforeRivalAt = state.rivalStatus && state.rivalStatus.lastHitAt;
      tickOnce(true);
      renderStatus();
      renderActions();
      renderRivalStatus();
      // Re-render mapa/log quando rivais agiram
      if (
        state.log.length !== beforeLog ||
        (state.rivalStatus && state.rivalStatus.lastHitAt !== beforeRivalAt)
      ) {
        renderDistricts();
        renderLog();
      }
    }, CONFIG.TICK_MS);

    // Atualiza textos de cooldown a cada segundo
    uiTimer = setInterval(function () {
      if (!state) return;
      renderActions();
      renderDistricts();
    }, 1000);
  }

  function stopLoops() {
    if (tickTimer) clearInterval(tickTimer);
    if (uiTimer) clearInterval(uiTimer);
    tickTimer = null;
    uiTimer = null;
  }

  function resetProgress() {
    var ok = window.confirm(
      "Apagar todo o progresso salvo neste navegador e recomeçar?"
    );
    if (!ok) return;
    stopLoops();
    clearSave();
    state = null;
    showCreate();
    el("tutorial-overlay").classList.add("hidden");
    closeAllegiance();
    showToast("Progresso apagado. Crie um novo Cainita.");
  }

  function bindEvents() {
    el("select-faction").addEventListener("change", populateClanSelect);
    el("select-clan").addEventListener("change", updateClanHint);

    el("form-create").addEventListener("submit", function (e) {
      e.preventDefault();
      var name = el("input-name").value.trim();
      if (!name) {
        showToast("Dê um nome ao seu Cainita.");
        return;
      }
      startCharacter(name, false);
    });

    el("btn-quick-start").addEventListener("click", function () {
      startCharacter("Neófito", true);
    });

    el("form-allegiance").addEventListener("submit", function (e) {
      e.preventDefault();
      confirmAllegiance(el("select-faction").value, el("select-clan").value);
    });

    el("btn-hunt").addEventListener("click", actionHunt);
    el("btn-influence").addEventListener("click", actionInfluence);
    el("btn-reset").addEventListener("click", resetProgress);
    el("btn-tutorial").addEventListener("click", function () {
      if (!state) return;
      if (state.needsAllegiance) {
        syncOnboardingUI();
        return;
      }
      openTutorial(false);
    });
    el("btn-tutorial-next").addEventListener("click", function () {
      if (state && state.lore && state.lore.active) {
        nextLoreStep();
      } else {
        nextTutorialStep();
      }
    });
    el("btn-tutorial-skip").addEventListener("click", skipGuide);
  }

  function init() {
    bindEvents();
    var saved = load();
    if (saved) {
      resumeGame(saved);
    } else {
      showCreate();
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
