// Бой «Танчиков» в движке «Шмель»: танки, снаряды, враги и волны.
// Данные перенесены из tanki.html: 3 класса танков по 10 ступеней,
// 3 типа снарядов (ББ, БП, ОФ), 9 типов врагов (8 обычных и босс),
// состав волн, ступень врагов и классовые сдвиги.
// Всё лежит в project.battle и настраивается на вкладке «Бой» конструктора.
(function () {
  'use strict';

  const Shmel = window.Shmel || (window.Shmel = {});

  // Таблица танков из tanki.html:
  // [класс, ступень, вариант, название, здоровье (×10), скорость (клетки/с),
  //  поворот башни (рад/с), урон (×10), перезарядка, рикошет %]
  const TD = [
    ['l', 1, '', 'Шакал', 70, 6.5, 16, .70, .154, 0], ['l', 2, '', 'Оса', 76, 6.7, 17, .76, .150, 0],
    ['l', 3, 'A', 'Гепард', 82, 7.0, 18, .82, .146, 0], ['l', 3, 'B', 'Гепард-мод', 82, 7.0, 14, .98, .170, 0],
    ['l', 4, '', 'Вихрь', 80, 7.5, 19, .86, .140, 0],
    ['l', 5, 'A', 'Стриж', 86, 7.7, 26, .90, .132, 0], ['l', 5, 'B', 'Стриж-мод', 104, 7.0, 12, 1.30, .175, 0],
    ['l', 6, '', 'Ястреб', 98, 7.9, 22, 1.00, .128, 0], ['l', 7, '', 'Мираж', 108, 8.2, 23, 1.08, .124, 0],
    ['l', 8, '', 'Призрак', 118, 8.5, 24, 1.16, .120, 0],
    ['l', 9, '', 'Шторм', 128, 8.8, 25, 1.26, .116, 0], ['l', 10, '', 'Феникс', 140, 9.2, 27, 1.40, .110, 0],
    ['m', 1, '', 'Мустанг', 100, 5.0, 14, 1.00, .220, 5], ['m', 2, '', 'Бизон', 110, 5.1, 14.5, 1.10, .215, 5],
    ['m', 3, '', 'Кабан', 120, 5.3, 15, 1.20, .210, 8],
    ['m', 4, 'A', 'Лось', 128, 5.2, 15.5, 1.30, .205, 8], ['m', 4, 'B', 'Лось-мод', 128, 5.0, 11, 1.65, .290, 8],
    ['m', 5, '', 'Барс', 138, 5.5, 16, 1.45, .200, 10],
    ['m', 6, 'A', 'Рысь', 150, 5.6, 17, 1.60, .195, 10], ['m', 6, 'B', 'Рысь-мод', 138, 5.9, 22, 1.15, .140, 10],
    ['m', 7, '', 'Ягуар', 162, 5.8, 17.5, 1.80, .190, 12], ['m', 8, '', 'Пума', 176, 6.0, 18, 1.95, .185, 12],
    ['m', 9, '', 'Тайфун', 190, 6.1, 19, 2.15, .180, 15], ['m', 10, '', 'Скорпион', 206, 6.3, 20, 2.40, .175, 15],
    ['h', 1, '', 'Бульдог', 160, 3.6, 10, 1.90, .396, 15], ['h', 2, '', 'Носорог', 176, 3.7, 10.5, 2.05, .390, 18],
    ['h', 3, 'A', 'Медведь', 194, 3.8, 11, 2.25, .384, 20], ['h', 3, 'B', 'Медведь-мод', 194, 4.0, 14, 1.60, .300, 18],
    ['h', 4, '', 'Бык', 214, 3.9, 11.5, 2.45, .376, 22], ['h', 5, '', 'Мамонт', 236, 4.0, 12, 2.70, .370, 25],
    ['h', 6, 'A', 'Титан', 260, 4.1, 12.5, 2.95, .364, 28], ['h', 6, 'B', 'Титан-мод', 260, 3.8, 9, 3.90, .560, 30],
    ['h', 7, '', 'Голем', 286, 4.2, 13, 3.25, .358, 30], ['h', 8, '', 'Колосс', 314, 4.3, 13.5, 3.55, .352, 33],
    ['h', 9, '', 'Левиафан', 344, 4.4, 14, 3.90, .346, 36], ['h', 10, '', 'Бегемот', 380, 4.5, 15, 4.30, .340, 40]
  ];

  // Броня и пробитие в мм от I к X ступени (как в tanki.html).
  const ARM = { l: [20, 70], m: [35, 140], h: [50, 260] };
  const PEN = { l: [30, 110], m: [45, 170], h: [65, 250] };

  const CLASS_NAMES = { l: 'Лёгкие', m: 'Средние', h: 'Тяжёлые' };

  function lerp(a, b, t) {
    return a + (b - a) * (t - 1) / 9;
  }

  function num(v, def, min, max) {
    const n = Number(v);
    if (!isFinite(n)) return def;
    return Math.max(min, Math.min(max, n));
  }

  function int(v, def, min, max) {
    return Math.round(num(v, def, min, max));
  }

  // Собрать танки по умолчанию из таблицы TD.
  // Скорость переводится в пиксели в секунду (1 клетка = 32 пикс.),
  // поворот башни — в градусы в секунду.
  function defaultTanks() {
    const out = [];
    for (let i = 0; i < TD.length; i++) {
      const a = TD[i];
      const c = a[0];
      const t = a[1];
      const variant = a[2];
      const wt = c === 'l' ? 8 + 1.5 * (t - 1) : c === 'm' ? 22 + 2.5 * (t - 1) : 40 + 4 * (t - 1);
      out.push({
        id: c + t + variant.toLowerCase(),
        cls: c,
        tier: t,
        variant: variant,
        name: a[3],
        hp: a[4] * 10,
        speed: Math.round(a[5] * 32),
        turn: Math.round(a[6] * 20),
        damage: Math.round(a[7] * 100) / 10,
        armor: Math.round(lerp(ARM[c][0], ARM[c][1], t)),
        penetration: Math.round(lerp(PEN[c][0], PEN[c][1], t)),
        weight: Math.round(wt),
        ricochet: a[9],
        reload: a[8]
      });
    }
    return out;
  }

  // Снаряды из tanki.html: множители урона, скорости и пробития.
  function defaultShells() {
    return [
      { id: 'ap', title: 'Бронебойный', short: 'ББ', color: '#ffd27a', damage: 1, speed: 1, pierce: 1, splash: 0 },
      { id: 'pc', title: 'Бронебойный подкалиберный', short: 'БП', color: '#9fe0ff', damage: 0.75, speed: 1.25, pierce: 1.4, splash: 0 },
      { id: 'he', title: 'Осколочно-фугасный', short: 'ОФ', color: '#ff9a3c', damage: 1.6, speed: 1, pierce: 0.45, splash: 56 }
    ];
  }

  // Враги из tanki.html (таблица TY): коэффициенты к танку того же класса
  // и ступени, с какой волны появляется, вес в волне, предел числа.
  function defaultEnemies() {
    return [
      { id: 's', title: 'Штурмовик', icon: '⚡', cls: 'l', color: '#d9a32e', radius: 0.45, points: 150,
        hp: 1, damage: 1, speed: 0.8, armor: 1, pen: 1, weight: 1, cooldown: 1.2,
        unlock: 1, weightWave: 4, cap: 99, distance: 96 },
      { id: 'Q', title: 'Поджигатель', icon: '🔥', cls: 'l', color: '#2f8fbf', radius: 0.6, points: 200,
        hp: 1.3, damage: 0.6, speed: 0.5, armor: 1.1, pen: 0.9, weight: 1.2, cooldown: 2.4,
        unlock: 4, weightWave: 2, cap: 99, distance: 96 },
      { id: 'n', title: 'Пехотинец', icon: '⚙', cls: 'm', color: '#c2453a', radius: 0.55, points: 100,
        hp: 1, damage: 1, speed: 0.65, armor: 1, pen: 1, weight: 1, cooldown: 1.6,
        unlock: 7, weightWave: 4, cap: 99, distance: 224 },
      { id: 'M', title: 'Минёр', icon: '💣', cls: 'l', color: '#6b6f2a', radius: 0.55, points: 200,
        hp: 1.1, damage: 1, speed: 0.45, armor: 1, pen: 1, weight: 1.2, cooldown: 3.2,
        unlock: 10, weightWave: 1.5, cap: 99, distance: 224 },
      { id: 'K', title: 'Камикадзе', icon: '💥', cls: 'l', color: '#ff5a2a', radius: 0.42, points: 180,
        hp: 0.45, damage: 1, speed: 1.1, armor: 0.5, pen: 0, weight: 0.6, cooldown: 99,
        unlock: 12, weightWave: 1.5, cap: 4, distance: 0 },
      { id: 'h', title: 'Тяжёлый', icon: '🛡', cls: 'h', color: '#7b4fc2', radius: 0.75, points: 300,
        hp: 1, damage: 1, speed: 0.6, armor: 1, pen: 1, weight: 1, cooldown: 2.3,
        unlock: 15, weightWave: 2, cap: 99, distance: 224 },
      { id: 'Z', title: 'Снайпер', icon: '🎯', cls: 'm', color: '#c8ccd8', radius: 0.6, points: 350,
        hp: 0.8, damage: 2.2, speed: 0.4, armor: 0.9, pen: 1.5, weight: 1, cooldown: 4,
        unlock: 20, weightWave: 1, cap: 1, distance: 512 },
      { id: 'R', title: 'Ремонтник', icon: '✚', cls: 'm', color: '#3fb06a', radius: 0.55, points: 250,
        hp: 0.9, damage: 0, speed: 0.55, armor: 0.7, pen: 0, weight: 1, cooldown: 3,
        unlock: 25, weightWave: 1, cap: 2, distance: 320 },
      { id: 'B', title: 'Босс', icon: '👑', cls: 'm', color: '#8c1f1f', radius: 1.15, points: 1000,
        hp: 8, damage: 0.7, speed: 0.4, armor: 1.1, pen: 1.1, weight: 5, cooldown: 1,
        unlock: 5, weightWave: 0, cap: 99, distance: 224 }
    ];
  }

  // Настройки волн из tanki.html:
  // count = min(base + wave*step, max), ступень врага растёт раз в tierEvery волн,
  // босс приходит каждые bossEvery волн.
  function defaultWaves() {
    return {
      baseCount: 3,
      stepCount: 2,
      maxCount: 24,
      tierEvery: 10,
      hitsToKillEnemy: 5,   // сколько попаданий равного танка нужно врагу
      hitsToKillPlayer: 9,  // сколько попаданий равного врага нужно игроку
      bossEvery: 5,
      bossCap: 6,
      classOffsets: { l: 0, m: 2, h: 4 },
      playerCooldown: 0.22,
      ammoCount: 30,
      spawnInterval: 0.5,
      waveDelay: 2.5,
      pointGrowth: 0.1,
      startTank: 'l1'
    };
  }

  function defaults() {
    return {
      tanks: defaultTanks(),
      shells: defaultShells(),
      enemies: defaultEnemies(),
      waves: defaultWaves()
    };
  }

  // Привести описание боя к полному виду: все поля и числа в пределах нормы.
  function normalize(raw) {
    const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
    const out = defaults();

    // Танки: сохраняем порядок и id, неизвестные id отбрасываем.
    if (Array.isArray(src.tanks)) {
      const used = Object.create(null);
      const list = [];
      for (let i = 0; i < src.tanks.length; i++) {
        const t = src.tanks[i];
        if (!t || typeof t !== 'object') continue;
        const cls = t.cls === 'm' || t.cls === 'h' ? t.cls : t.cls === 'l' ? 'l' : '';
        if (!cls) continue;
        const tier = int(t.tier, 1, 1, 10);
        const variant = t.variant === 'A' || t.variant === 'B' ? t.variant : '';
        const id = cls + tier + variant.toLowerCase();
        if (used[id]) continue;
        used[id] = true;
        list.push({
          id: id, cls: cls, tier: tier, variant: variant,
          name: typeof t.name === 'string' && t.name ? t.name : id,
          hp: int(t.hp, 500, 1, 100000),
          speed: int(t.speed, 160, 10, 1200),
          turn: int(t.turn, 300, 10, 1440),
          damage: num(t.damage, 10, 0.1, 10000),
          armor: int(t.armor, 30, 0, 1000),
          penetration: int(t.penetration, 40, 0, 1000),
          weight: num(t.weight, 10, 0.1, 1000),
          ricochet: num(t.ricochet, 0, 0, 100),
          reload: num(t.reload, 0.22, 0.05, 10)
        });
      }
      if (list.length) out.tanks = list;
    }

    // Снаряды: всегда три слота ap, pc, he.
    const sdef = defaultShells();
    const shells = [];
    for (let i = 0; i < sdef.length; i++) {
      const d = sdef[i];
      const s = src.shells && src.shells[i] && typeof src.shells[i] === 'object' ? src.shells[i] : null;
      shells.push({
        id: d.id,
        title: s && typeof s.title === 'string' && s.title ? s.title : d.title,
        short: s && typeof s.short === 'string' && s.short ? s.short : d.short,
        color: s && /^#[0-9a-f]{6}$/i.test(String(s.color || '')) ? s.color : d.color,
        damage: num(s && s.damage, d.damage, 0.05, 20),
        speed: num(s && s.speed, d.speed, 0.1, 5),
        pierce: num(s && s.pierce, d.pierce, 0, 5),
        splash: int(s && s.splash, d.splash, 0, 400)
      });
    }
    out.shells = shells;

    // Враги: по id из списка по умолчанию, порядок сохраняем.
    const edef = defaultEnemies();
    const enemies = [];
    for (let i = 0; i < edef.length; i++) {
      const d = edef[i];
      let e = null;
      if (Array.isArray(src.enemies)) {
        for (let j = 0; j < src.enemies.length; j++) {
          if (src.enemies[j] && src.enemies[j].id === d.id) { e = src.enemies[j]; break; }
        }
      }
      enemies.push({
        id: d.id,
        title: e && typeof e.title === 'string' && e.title ? e.title : d.title,
        icon: e && typeof e.icon === 'string' ? e.icon : d.icon,
        cls: d.cls,
        color: e && /^#[0-9a-f]{6}$/i.test(String(e.color || '')) ? e.color : d.color,
        radius: num(e && e.radius, d.radius, 0.2, 3),
        points: int(e && e.points, d.points, 0, 1000000),
        hp: num(e && e.hp, d.hp, 0.05, 100),
        damage: num(e && e.damage, d.damage, 0, 100),
        speed: num(e && e.speed, d.speed, 0, 10),
        armor: num(e && e.armor, d.armor, 0, 10),
        pen: num(e && e.pen, d.pen, 0, 10),
        weight: num(e && e.weight, d.weight, 0.05, 100),
        cooldown: num(e && e.cooldown, d.cooldown, 0.05, 120),
        unlock: int(e && e.unlock, d.unlock, 1, 1000),
        weightWave: num(e && e.weightWave, d.weightWave, 0, 1000),
        cap: int(e && e.cap, d.cap, 1, 1000),
        distance: int(e && e.distance, d.distance, 0, 2000)
      });
    }
    out.enemies = enemies;

    // Волны.
    const wdef = defaultWaves();
    const w = src.waves && typeof src.waves === 'object' && !Array.isArray(src.waves) ? src.waves : {};
    const waves = {
      baseCount: int(w.baseCount, wdef.baseCount, 1, 200),
      stepCount: int(w.stepCount, wdef.stepCount, 0, 100),
      maxCount: int(w.maxCount, wdef.maxCount, 1, 500),
      tierEvery: int(w.tierEvery, wdef.tierEvery, 1, 1000),
      hitsToKillEnemy: num(w.hitsToKillEnemy, wdef.hitsToKillEnemy, 0.1, 100),
      hitsToKillPlayer: num(w.hitsToKillPlayer, wdef.hitsToKillPlayer, 0.1, 100),
      bossEvery: int(w.bossEvery, wdef.bossEvery, 0, 1000),
      bossCap: int(w.bossCap, wdef.bossCap, 1, 100),
      classOffsets: {
        l: int(w.classOffsets && w.classOffsets.l, wdef.classOffsets.l, 0, 9),
        m: int(w.classOffsets && w.classOffsets.m, wdef.classOffsets.m, 0, 9),
        h: int(w.classOffsets && w.classOffsets.h, wdef.classOffsets.h, 0, 9)
      },
      playerCooldown: num(w.playerCooldown, wdef.playerCooldown, 0.05, 10),
      ammoCount: int(w.ammoCount, wdef.ammoCount, 1, 9999),
      spawnInterval: num(w.spawnInterval, wdef.spawnInterval, 0, 10),
      waveDelay: num(w.waveDelay, wdef.waveDelay, 0, 60),
      pointGrowth: num(w.pointGrowth, wdef.pointGrowth, 0, 100),
      startTank: wdef.startTank
    };
    waves.maxCount = Math.max(waves.maxCount, 1);
    if (typeof w.startTank === 'string') {
      for (let i = 0; i < out.tanks.length; i++) {
        if (out.tanks[i].id === w.startTank) { waves.startTank = w.startTank; break; }
      }
    }
    out.waves = waves;
    return out;
  }

  function tankById(battle, id) {
    const list = battle && battle.tanks ? battle.tanks : [];
    for (let i = 0; i < list.length; i++) {
      if (list[i].id === id) return list[i];
    }
    return list[0] || null;
  }

  // Танк класса cls ступени tier (берём базовый вариант без «-мод»).
  function baseTank(battle, cls, tier) {
    const list = battle && battle.tanks ? battle.tanks : [];
    let any = null;
    for (let i = 0; i < list.length; i++) {
      const t = list[i];
      if (t.cls !== cls || t.tier !== tier) continue;
      if (!t.variant) return t;
      if (!any) any = t;
    }
    return any;
  }

  function enemyById(battle, id) {
    const list = battle && battle.enemies ? battle.enemies : [];
    for (let i = 0; i < list.length; i++) {
      if (list[i].id === id) return list[i];
    }
    return null;
  }

  // Броня в мм → проценты гашения урона по зонам (механика armor).
  // Лоб 100%, борт 70%, корма 50% от толщины (как ASIDE/AREAR в tanki.html).
  function armorZones(mm) {
    const front = Math.max(0, Math.min(85, Math.round((Number(mm) || 0) / 3)));
    return {
      front: front,
      side: Math.max(0, Math.min(85, Math.round((Number(mm) || 0) * 0.7 / 3))),
      rear: Math.max(0, Math.min(85, Math.round((Number(mm) || 0) * 0.5 / 3)))
    };
  }

  // Пробитие в мм → процент игнорирования брони (механика bullet.pierce).
  function piercePercent(pen, shellPierce) {
    return Math.max(0, Math.min(100, Math.round((Number(pen) || 0) * (Number(shellPierce) || 0) / 2.2)));
  }

  // Ступень врагов для волны: растёт раз в tierEvery волн плюс сдвиг класса игрока.
  function enemyTier(battle, wave, playerCls) {
    const w = battle.waves;
    const off = w.classOffsets && w.classOffsets[playerCls] ? w.classOffsets[playerCls] : 0;
    return Math.max(1, Math.min(10, 1 + Math.floor((Math.max(1, wave) - 1) / w.tierEvery) + off));
  }

  // Характеристики врага на волне wave для танка игрока класса playerCls.
  // Формулы из tanki.html: здоровье = урон игрока × hitsToKillEnemy × hpk,
  // урон = здоровье игрока ÷ hitsToKillPlayer × dmk.
  function enemyStats(battle, typeId, wave, playerCls) {
    const e = enemyById(battle, typeId);
    if (!e) return null;
    const tier = enemyTier(battle, wave, playerCls);
    const base = baseTank(battle, e.cls, tier) || battle.tanks[0];
    const w = battle.waves;
    const hp = Math.max(1, Math.round(base.damage * w.hitsToKillEnemy * e.hp * 100) / 100);
    const damage = Math.max(0, Math.round(base.hp / w.hitsToKillPlayer * e.damage * 100) / 100);
    const speed = Math.round(base.speed * e.speed);
    const armorMm = Math.round(base.armor * e.armor);
    const zones = armorZones(armorMm);
    return {
      tier: tier,
      hp: hp,
      damage: damage,
      speed: speed,
      turn: base.turn,
      armor: armorMm,
      zones: zones,
      pen: Math.round(base.penetration * e.pen),
      cooldown: Math.round(e.cooldown * Math.max(0.4, base.reload / 0.22) * 100) / 100,
      weight: base.weight * e.weight,
      points: Math.round(e.points * (1 + w.pointGrowth * (tier - 1))),
      radius: e.radius,
      distance: e.distance
    };
  }

  // Состав волны: список id врагов (как compose() в tanki.html).
  // rng — функция случайного числа 0..1 (по умолчанию Math.random).
  function composeWave(battle, wave, playerCls, rng) {
    const rand = typeof rng === 'function' ? rng : Math.random;
    const w = battle.waves;
    const list = [];
    const count = Math.min(w.baseCount + Math.max(0, wave - 1) * w.stepCount, w.maxCount);
    const avail = [];
    for (let i = 0; i < battle.enemies.length; i++) {
      const e = battle.enemies[i];
      if (e.id === 'B' || e.weightWave <= 0) continue;
      if (wave >= e.unlock) avail.push(e);
    }
    if (avail.length === 0) avail.push(battle.enemies[0]);
    const counts = Object.create(null);
    for (let i = 0; i < count; i++) {
      let total = 0;
      const weights = [];
      for (let j = 0; j < avail.length; j++) {
        const e = avail[j];
        const full = (counts[e.id] || 0) >= e.cap;
        const v = full ? 0 : e.weightWave * (wave - e.unlock < 5 ? 1.6 : 1);
        weights.push(v);
        total += v;
      }
      if (total <= 0) {
        // Все типы упёрлись в предел — берём первый доступный.
        list.push(avail[0].id);
        counts[avail[0].id] = (counts[avail[0].id] || 0) + 1;
        continue;
      }
      let r = rand() * total;
      let pick = avail[0].id;
      for (let j = 0; j < avail.length; j++) {
        r -= weights[j];
        if (r <= 0) { pick = avail[j].id; break; }
      }
      counts[pick] = (counts[pick] || 0) + 1;
      list.push(pick);
    }
    // Босс каждые bossEvery волн, перед ним очередь укорачивается до bossCap.
    if (w.bossEvery > 0 && wave % w.bossEvery === 0) {
      if (list.length > w.bossCap) list.length = w.bossCap;
      list.push('B');
    }
    return list;
  }

  // Блюпринты врагов, снарядов и волн по настройкам боя.
  // Базовый враг берётся из блюпринта enemyTank (картинка, размер, эффекты).
  function install(project, progress) {
    if (!project || !project.battle || !Shmel.Blueprints) return null;
    const battle = normalize(project.battle);
    const playerTank = tankById(battle, (progress && progress.tank) || battle.waves.startTank);
    const cls = playerTank ? playerTank.cls : 'l';
    const baseBp = project.blueprints.enemyTank || null;
    let fxBase = null;
    if (baseBp && Array.isArray(baseBp.mechanics)) {
      for (let i = 0; i < baseBp.mechanics.length; i++) {
        if (baseBp.mechanics[i] && baseBp.mechanics[i].type === 'fx') { fxBase = baseBp.mechanics[i]; break; }
      }
    }

    // --- Снаряды игрока ---
    for (let i = 0; i < battle.shells.length; i++) {
      const sh = battle.shells[i];
      const dmg = Math.max(1, Math.round(playerTank.damage * sh.damage * 10) / 10);
      const isHe = sh.splash > 0;
      Shmel.Blueprints.define('tkShell_' + sh.id, {
        title: sh.title,
        color: sh.color,
        size: 6,
        rotate: true,
        layer: 2,
        team: 'player',
        mechanics: [
          {
            type: 'bullet',
            kind: isHe ? 'he' : 'normal',
            speed: Math.round(420 * sh.speed),
            damage: dmg,
            lifetime: 1.8,
            pierce: piercePercent(playerTank.penetration, sh.pierce),
            splash: isHe ? sh.splash : 0,
            splashDamage: isHe ? Math.max(1, Math.round(dmg * 0.5)) : 0,
            fragments: 0
          },
          {
            type: 'fx', muzzle: false, explosion: isHe, explosionColor: '#ff9a3c',
            explosionRadius: isHe ? sh.splash : 20, explosionTime: 0.3, sparks: 8,
            trail: true, trailColor: sh.color, trailSize: 2, trailTime: 0.15, trailGap: 4
          }
        ]
      });
    }

    // --- Выстрел врага ---
    Shmel.Blueprints.define('tkShot', {
      title: 'Выстрел врага',
      color: '#ff7a5a',
      size: 6,
      rotate: true,
      layer: 2,
      team: 'enemy',
      mechanics: [
        { type: 'bullet', speed: 300, damage: 1, lifetime: 2.4, pierce: 0 },
        { type: 'fx', muzzle: false, explosion: false, trail: true, trailColor: '#ff8a5a', trailSize: 2, trailTime: 0.15, trailGap: 4 }
      ]
    });

    // --- Мина минёра ---
    const mineDmg = Math.max(1, Math.round((baseTank(battle, 'm', 1) || playerTank).damage * 2.5));
    Shmel.Blueprints.define('tkMine', {
      title: 'Мина',
      color: '#ff5a4a',
      size: 12,
      team: 'enemy',
      mechanics: [
        { type: 'mine', damage: mineDmg, radius: 36 },
        { type: 'fx', muzzle: false, explosion: true, explosionColor: '#ff9a3c', explosionRadius: 36, explosionTime: 0.35, sparks: 10, trail: false }
      ]
    });

    // --- Враги: отдельный блюпринт на каждый тип ---
    for (let i = 0; i < battle.enemies.length; i++) {
      const e = battle.enemies[i];
      const st = enemyStats(battle, e.id, 1, cls);
      if (!st) continue;
      const size = Math.max(16, Math.min(84, Math.round(e.radius * 2 * 32)));
      const mechs = [];
      if (e.id === 'R') {
        mechs.push({ type: 'chase', speed: st.speed, distance: st.distance, detect: 0 });
        mechs.push({ type: 'repair', range: 160, heal: Math.max(1, Math.round(st.hp * 0.8)), interval: 2 });
        mechs.push({ type: 'health', max: st.hp });
      } else if (e.id === 'K') {
        mechs.push({ type: 'chase', speed: st.speed, distance: 0, detect: 0 });
        mechs.push({ type: 'ram', damage: Math.max(1, Math.round(st.damage * 2)), cooldown: 0.8 });
        mechs.push({ type: 'health', max: st.hp });
      } else {
        mechs.push({ type: 'chase', speed: st.speed, distance: st.distance, detect: 0 });
        mechs.push({ type: 'turret', turn: st.turn, length: Math.max(10, Math.round(size * 0.7)) });
        const shoot = {
          type: 'shoot', bullet: 'tkShot', cooldown: e.id === 'M' ? st.cooldown : e.id === 'Z' ? st.cooldown : st.cooldown,
          range: 520, damage: st.damage, auto: true, aim: true, sound: 'shoot'
        };
        if (e.id === 'Z') shoot.aimTime = 1.2;
        mechs.push(shoot);
        if (e.id === 'M') mechs.push({ type: 'miner', blueprint: 'tkMine', interval: 3, limit: 3 });
        mechs.push({ type: 'health', max: st.hp });
      }
      const zone = st.zones;
      mechs.push({ type: 'armor', front: zone.front, side: zone.side, rear: zone.rear });
      // Эффекты боя: берём из enemyTank, если они есть.
      if (fxBase) {
        mechs.push(Object.assign({ type: 'fx' }, fxBase));
      }
      Shmel.Blueprints.define('tkEnemy_' + e.id, {
        title: e.title,
        image: baseBp && baseBp.image ? baseBp.image : '',
        color: e.color,
        size: size,
        team: 'enemy',
        rotate: true,
        turretColor: e.color,
        turretSize: Math.max(10, Math.round(size * 0.7)),
        data: { points: e.points, enemyType: e.id },
        mechanics: mechs
      });
    }

    // --- Игрок: характеристики танка и снаряды ---
    let playerBp = null;
    for (const name in project.blueprints) {
      const bp = project.blueprints[name];
      if (!bp || !Array.isArray(bp.mechanics)) continue;
      for (let j = 0; j < bp.mechanics.length; j++) {
        if (bp.mechanics[j] && bp.mechanics[j].type === 'player') { playerBp = bp; break; }
      }
      if (playerBp) break;
    }
    if (playerBp && playerTank) {
      const zones = armorZones(playerTank.armor);
      let hasArmor = false;
      for (let i = 0; i < playerBp.mechanics.length; i++) {
        const m = playerBp.mechanics[i];
        if (!m) continue;
        if (m.type === 'player') m.speed = playerTank.speed;
        else if (m.type === 'turret') m.turn = playerTank.turn;
        else if (m.type === 'health') m.max = playerTank.hp;
        else if (m.type === 'armor') {
          m.front = zones.front; m.side = zones.side; m.rear = zones.rear;
          hasArmor = true;
        } else if (m.type === 'shoot') {
          m.damage = playerTank.damage;
          m.cooldown = battle.waves.playerCooldown;
          m.pierce = piercePercent(playerTank.penetration, 1);
        } else if (m.type === 'ammo') {
          m.shell1 = 'tkShell_' + battle.shells[0].id;
          m.shell2 = 'tkShell_' + battle.shells[1].id;
          m.shell3 = 'tkShell_' + battle.shells[2].id;
          m.count = battle.waves.ammoCount;
          m.reload = 0;
        }
      }
      if (!hasArmor) playerBp.mechanics.push({ type: 'armor', front: zones.front, side: zones.side, rear: zones.rear });
    }

    // --- Волны: невидимый объект-планировщик ---
    Shmel.Blueprints.define('tkWaves', {
      title: 'Волны «Танчиков»',
      color: '#ffcc33',
      size: 8,
      mechanics: [
        {
          type: 'waves', enemy: 'tkEnemy_' + battle.enemies[0].id, count: 1,
          interval: battle.waves.spawnInterval, delay: battle.waves.waveDelay,
          show: true, label: 'Волна', x: 8, y: 48, size: 16, color: '#ffffff'
        }
      ]
    });

    return {
      battle: battle,
      playerCls: cls,
      playerTank: playerTank,
      // План волны для механики waves (объекты: имена блюпринтов по порядку).
      wavePlan: function (wave) {
        const list = composeWave(battle, wave, cls);
        const names = [];
        for (let i = 0; i < list.length; i++) names.push('tkEnemy_' + list[i]);
        return names;
      }
    };
  }

  const Battle = {
    CLASS_NAMES: CLASS_NAMES,
    defaults: defaults,
    normalize: normalize,
    tankById: tankById,
    baseTank: baseTank,
    enemyById: enemyById,
    armorZones: armorZones,
    piercePercent: piercePercent,
    enemyTier: enemyTier,
    enemyStats: enemyStats,
    composeWave: composeWave,
    install: install
  };

  Shmel.Battle = Battle;
})();
