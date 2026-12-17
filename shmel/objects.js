// Объекты и блюпринты «Шмель».
// Блюпринт — карточка объекта (данные, без кода): картинка, размер, команда
// и список механик. Механика — готовый кубик поведения (патруль, стрельба,
// урон, подбор и т.д.). World создаёт объекты по блюпринтам, обновляет их
// механики и рисует.
//
// Пример блюпринта:
//   Shmel.Blueprints.define('enemyTank', {
//     image: 'tankEnemy', size: 24, team: 'enemy', rotate: true,
//     mechanics: [
//       { type: 'patrol', speed: 55, distance: 128, pause: 0.7 },
//       { type: 'shoot', bullet: 'shell', cooldown: 1.4, range: 250, auto: true },
//       { type: 'health', max: 50 }
//     ]
//   });
// Вариант блюпринта: поле parent задаёт базовый блюпринт. Поля и data
// варианта заменяют родительские, механики одного типа сливаются,
// механика с disabled: true убирается. Данные блюпринта попадают в obj.data.
//
// Механика — объект с необязательными функциями:
//   init(obj, params, world)                     — при создании объекта;
//   update(obj, params, dt, world)               — каждый шаг логики;
//   render(obj, params, renderer, camera, world) — при рисовании;
//   destroy(obj, params, world)                  — когда объект убран из мира.
(function () {
  'use strict';

  const Shmel = window.Shmel || (window.Shmel = {});

  // --- Блюпринты ---

  const Blueprints = {
    list: Object.create(null),

    // Завести блюпринт под именем name. Повторный вызов заменяет старый.
    define(name, blueprint) {
      if (!name) throw new Error('Блюпринт: нужно имя');
      this.list[name] = blueprint || {};
      return this.list[name];
    },

    // Собрать блюпринт с учётом наследования (поле parent).
    // Поля и data варианта заменяют поля родителя. Механики одного типа
    // сливаются: значения варианта заменяют значения родителя, остальные
    // остаются от родителя. Механика с disabled: true убирается. Циклы
    // наследования обрезаются. list — список блюпринтов (по умолчанию this.list).
    // override — переопределения отдельного объекта (той же формы, что
    // блюпринт): поля заменяют поля, data сливается, механики сливаются по типу.
    resolve(name, list, override) {
      const src = list || this.list;
      const raw = src[name];
      if (!raw) return null;
      const chain = [];
      const seen = Object.create(null);
      let cur = name;
      while (cur && src[cur] && !seen[cur]) {
        seen[cur] = true;
        chain.push(src[cur]);
        cur = typeof src[cur].parent === 'string' ? src[cur].parent : '';
      }
      chain.reverse();
      if (override && typeof override === 'object' && !Array.isArray(override)) {
        chain.push(override);
      }
      const out = { data: {}, mechanics: [] };
      for (let i = 0; i < chain.length; i++) {
        const bp = chain[i];
        for (const k in bp) {
          if (k === 'mechanics' || k === 'data' || k === 'parent') continue;
          out[k] = bp[k];
        }
        if (bp.data && typeof bp.data === 'object' && !Array.isArray(bp.data)) {
          for (const k in bp.data) out.data[k] = bp.data[k];
        }
        // Механики одного типа из разных блюпринтов цепочки сливаются
        // (вариант правит родителя). Две механики одного типа в одном
        // блюпринте остаются отдельными (например, две способности).
        const ms = Array.isArray(bp.mechanics) ? bp.mechanics : [];
        const used = Object.create(null);
        for (let j = 0; j < ms.length; j++) {
          const m = ms[j];
          if (!m || !m.type) continue;
          let foundIdx = -1;
          for (let k = 0; k < out.mechanics.length; k++) {
            if (used[k]) continue;
            if (out.mechanics[k].type === m.type) { foundIdx = k; break; }
          }
          if (foundIdx !== -1) {
            used[foundIdx] = true;
            const found = out.mechanics[foundIdx];
            for (const key in m) found[key] = m[key];
          } else {
            out.mechanics.push(Object.assign({}, m));
            used[out.mechanics.length - 1] = true;
          }
        }
      }
      const kept = [];
      for (let i = 0; i < out.mechanics.length; i++) {
        const m = out.mechanics[i];
        if (m.disabled) continue;
        delete m.disabled;
        kept.push(m);
      }
      out.mechanics = kept;
      return out;
    },

    // Взять блюпринт по имени (с наследованием или null).
    get(name) {
      return this.resolve(name);
    },

    has(name) {
      return !!this.list[name];
    },

    // Имена всех блюпринтов.
    names() {
      return Object.keys(this.list);
    },

    // Найти характеристику по id среди блюпринтов (с учётом наследования).
    findStat(id) {
      if (!id) return null;
      for (const name in this.list) {
        const bp = this.resolve(name);
        const stats = Stats.clean(bp ? bp.stats : null);
        for (let i = 0; i < stats.length; i++) {
          if (stats[i].id === id) return stats[i];
        }
      }
      return null;
    }
  };

  // --- Характеристики (модули и навыки) ---
  // Запись характеристики блюпринта:
  //   { id, title, kind, target, values, start, cost }.
  // id — имя характеристики (ключ прогресса); kind — 'module' (модуль) или
  // 'skill' (навык); target — 'механика.поле' (например 'player.speed');
  // values — значения по уровням 1..N; start — стартовый уровень (1);
  // cost — цена следующего уровня в очках прокачки (50).
  // Уровни характеристики меняют поле механики у объекта при spawn.
  const Stats = {
    // Очистить список характеристик блюпринта (после чтения файла).
    clean(list) {
      const out = [];
      if (!Array.isArray(list)) return out;
      const seen = Object.create(null);
      for (let i = 0; i < list.length; i++) {
        const raw = list[i];
        if (!raw || typeof raw !== 'object') continue;
        const id = typeof raw.id === 'string' ? raw.id.trim() : '';
        if (!id || seen[id]) continue;
        const values = [];
        if (Array.isArray(raw.values)) {
          for (let j = 0; j < raw.values.length; j++) {
            const v = Number(raw.values[j]);
            if (isFinite(v)) values.push(v);
          }
        }
        if (values.length === 0) continue;
        seen[id] = true;
        let start = Math.floor(Number(raw.start));
        if (!isFinite(start)) start = 1;
        start = Math.max(1, Math.min(values.length, start));
        // Цена следующего уровня в очках прокачки (по умолчанию 50).
        let cost = Math.floor(Number(raw.cost));
        if (!isFinite(cost) || cost < 0) cost = 50;
        out.push({
          id: id,
          title: typeof raw.title === 'string' && raw.title ? raw.title : id,
          kind: raw.kind === 'skill' ? 'skill' : 'module',
          target: typeof raw.target === 'string' ? raw.target.trim() : '',
          values: values,
          start: start,
          cost: cost
        });
      }
      return out;
    },

    // Уровень характеристики из карты уровней с учётом границ значений.
    levelFor(stat, levels) {
      const max = stat.values.length;
      let level = stat.start === undefined ? 1 : stat.start;
      if (levels && stat.id && levels[stat.id] !== undefined) {
        const v = Math.floor(Number(levels[stat.id]));
        if (isFinite(v)) level = v;
      }
      return Math.max(1, Math.min(max, level));
    },

    // Значение характеристики на текущем уровне.
    valueFor(stat, levels) {
      return stat.values[this.levelFor(stat, levels) - 1];
    },

    // Применить уровни характеристик к параметрам механик объекта.
    // target 'тип.поле' меняет поле первой механики этого типа.
    apply(obj, stats, levels) {
      const list = this.clean(stats);
      obj.stats = {};
      obj.levels = {};
      for (let i = 0; i < list.length; i++) {
        const stat = list[i];
        const level = this.levelFor(stat, levels);
        const value = stat.values[level - 1];
        obj.levels[stat.id] = level;
        obj.stats[stat.id] = { stat: stat, level: level, value: value };
        const dot = stat.target.indexOf('.');
        if (dot <= 0 || dot === stat.target.length - 1) continue;
        let type = stat.target.slice(0, dot);
        const key = stat.target.slice(dot + 1);
        // Тип может уточнить номер механики: 'ability#2.cooldown'.
        let index = -1;
        const hash = type.indexOf('#');
        if (hash > 0) {
          const n = parseInt(type.slice(hash + 1), 10);
          if (isFinite(n) && n >= 1) index = n;
          type = type.slice(0, hash);
        }
        let seen = 0;
        for (let j = 0; j < obj.mechanics.length; j++) {
          const m = obj.mechanics[j];
          if (!m.params || m.params.type !== type) continue;
          seen++;
          if (index === -1 ? seen === 1 : seen === index) {
            m.params[key] = value;
            break;
          }
        }
      }
    }
  };

  // --- Механики ---

  const Mechanics = {
    list: Object.create(null),

    // Завести механику под именем name. Повторный вызов заменяет старую.
    define(name, def) {
      if (!name) throw new Error('Механика: нужно имя');
      this.list[name] = def || {};
      return this.list[name];
    },

    // Взять механику по имени (или null).
    get(name) {
      return this.list[name] || null;
    },

    has(name) {
      return !!this.list[name];
    },

    // Имена всех механик.
    names() {
      return Object.keys(this.list);
    }
  };

  // Пересекаются ли два прямоугольника {x, y, w, h}.
  function boxesOverlap(a, b) {
    return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
  }

  // Параметры механики объекта по типу (или null).
  function findMechanic(obj, type) {
    if (!obj || !obj.mechanics) return null;
    for (let i = 0; i < obj.mechanics.length; i++) {
      const params = obj.mechanics[i].params;
      if (params && params.type === type) return params;
    }
    return null;
  }

  // Длина ствола башни в пикселях (по умолчанию 14).
  function turretLength(params) {
    if (params.length === undefined) return 14;
    const v = Number(params.length);
    return isFinite(v) ? Math.max(0, v) : 14;
  }

  // Точка крепления башни в мире: центр корпуса плюс смещение
  // (offsetX, offsetY) в осях корпуса (X — вперёд, Y — вправо).
  // Смещение поворачивается вместе с корпусом (obj.angle).
  function turretMount(obj, params) {
    const cx = obj.x + obj.w / 2;
    const cy = obj.y + obj.h / 2;
    const ox = Number(params.offsetX) || 0;
    const oy = Number(params.offsetY) || 0;
    if (!ox && !oy) return { x: cx, y: cy };
    const a = obj.angle || 0;
    const cos = Math.cos(a);
    const sin = Math.sin(a);
    return { x: cx + cos * ox - sin * oy, y: cy + sin * ox + cos * oy };
  }

  // Зона попадания по корпусу цели: 'front' (лоб), 'side' (борт), 'rear' (корма).
  // Цель смотрит по углу obj.angle. Лоб — в пределах ±60° от взгляда,
  // корма — дальше 120°, остальное — борт.
  function hitZone(target, px, py) {
    const dx = px - (target.x + target.w / 2);
    const dy = py - (target.y + target.h / 2);
    if (!dx && !dy) return 'front';
    let diff = Math.atan2(dy, dx) - (target.angle || 0);
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    diff = Math.abs(diff);
    if (diff <= Math.PI / 3) return 'front';
    if (diff >= Math.PI * 2 / 3) return 'rear';
    return 'side';
  }

  // Урон с учётом брони по зонам (механика armor: front, side, rear — % урона,
  // которое броня гасит). opts: pierce — сколько % брони игнорировать;
  // x, y — точка удара (по умолчанию центр source). Без направления урона
  // броня не работает.
  function armorDamage(target, amount, source, opts) {
    const armor = findMechanic(target, 'armor');
    if (!armor) return amount;
    const o = opts || {};
    let px;
    let py;
    if (typeof o.x === 'number' && typeof o.y === 'number') {
      px = o.x;
      py = o.y;
    } else if (source && typeof source.x === 'number' && typeof source.y === 'number') {
      px = source.x + (source.w || 0) / 2;
      py = source.y + (source.h || 0) / 2;
    } else {
      return amount;
    }
    const zone = typeof o.zone === 'string' ? o.zone : hitZone(target, px, py);
    const value = Math.max(0, Math.min(100, Number(armor[zone]) || 0));
    if (value <= 0) return amount;
    const pierce = Math.max(0, Math.min(100, Number(o.pierce) || 0));
    const reduce = value * (1 - pierce / 100);
    return amount * (1 - reduce / 100);
  }

  // --- Мир объектов ---

  class World {
    // options:
    //   map      — TileMap для стен и столкновений (необязательно);
    //   input    — Input (нужен механике player и башне);
    //   joystick — Joystick (необязательно, для player);
    //   camera   — Camera (необязательно, для прицела башни);
    //   levels   — карта уровней характеристик { id: уровень } (необязательно);
    //   onEvent  — функция(name, data, world) для событий:
    //              'shoot', 'damage', 'destroyed', 'pickup', 'timeout', 'door',
    //              'wave', 'waveclear', 'goto', 'trigger', 'levelup', 'ability'.
    // Объект со свойством solid = true (закрытая дверь) не пропускает другие
    // объекты и пули. Объект со свойством hidden = true не рисуется.
    constructor(options) {
      const o = options || {};
      this.map = o.map || null;
      this.input = o.input || null;
      this.joystick = o.joystick || null;
      this.camera = o.camera || null;
      this.onEvent = o.onEvent || null;
      this.levels = o.levels && typeof o.levels === 'object' && !Array.isArray(o.levels)
        ? o.levels : {};
      // Необязательный план волн: функция(wave, obj, p, world) → список имён
      // блюпринтов врагов по порядку. Если задан, механика waves берёт врагов
      // из него, а не из одного поля enemy.
      this.wavePlan = typeof o.wavePlan === 'function' ? o.wavePlan : null;

      this.objects = [];       // объекты мира (исчезнувшие убираются в конце шага)
      this.fx = [];            // временные эффекты боя (вспышки, взрывы, следы)
      this.player = null;      // объект с механикой player (ставит она сама)
      this.score = 0;          // очки (прибавляет механика pickup)
      this.fireDown = false;   // нажат ли огонь (ставит сцена перед update)
      this.aim = null;         // точка прицела в мире {x, y} или null
      this.watchers = Object.create(null); // подписчики на события мира
      this._nextId = 1;
    }

    // Создать объект по блюпринту type в точке (cx, cy) — это центр объекта.
    // overrides — поля, которые заменяют поля блюпринта у этого объекта
    // (например, { team: 'player', angle: 1.5, damage: 25 }).
    // blueprintOverride — переопределения параметров блюпринта для этого
    // объекта (форма блюпринта: поля и mechanics), база не меняется.
    spawn(type, cx, cy, overrides, blueprintOverride) {
      const bp = blueprintOverride
        ? Blueprints.resolve(type, null, blueprintOverride)
        : Blueprints.get(type);
      if (!bp) throw new Error('Блюпринт не найден: ' + type);

      const size = bp.size === undefined ? 24 : bp.size;
      const w = Array.isArray(size) ? size[0] : size;
      const h = Array.isArray(size) ? size[1] : size;

      const obj = {
        id: this._nextId++,
        type: type,
        blueprint: bp,
        x: cx - w / 2,
        y: cy - h / 2,
        w: w,
        h: h,
        team: bp.team || '',
        angle: 0,
        turretAngle: 0,
        alive: true,
        m: {},                 // состояние механик объекта
        data: bp.data ? Object.assign({}, bp.data) : {}, // данные блюпринта
        mechanics: []          // [{ def, params }]
      };
      if (overrides) {
        for (const k in overrides) obj[k] = overrides[k];
      }

      const list = bp.mechanics || [];
      for (let i = 0; i < list.length; i++) {
        const params = list[i];
        const def = Mechanics.get(params.type);
        if (!def) throw new Error('Механика не найдена: ' + params.type);
        obj.mechanics.push({ def: def, params: params });
      }

      // Характеристики блюпринта меняют параметры механик до их запуска.
      Stats.apply(obj, bp.stats, this.levels);

      this.objects.push(obj);
      for (let i = 0; i < obj.mechanics.length; i++) {
        const m = obj.mechanics[i];
        if (typeof m.def.init === 'function') m.def.init(obj, m.params, this);
      }
      return obj;
    }

    // Убрать объект из мира (он исчезнет в конце текущего шага).
    remove(obj) {
      if (!obj || !obj.alive) return;
      obj.alive = false;
      for (let i = 0; i < obj.mechanics.length; i++) {
        const m = obj.mechanics[i];
        if (typeof m.def.destroy === 'function') m.def.destroy(obj, m.params, this);
      }
      this.emit('destroyed', { obj: obj });
    }

    // Нанести урон объекту с механикой health. Броня (механика armor)
    // уменьшает урон по зоне попадания. opts: pierce — сколько % брони
    // игнорировать; x, y — точка удара (по умолчанию центр source).
    damage(target, amount, source, opts) {
      if (!target || !target.alive || target.hp === undefined) return;
      const dealt = armorDamage(target, amount, source, opts);
      target.hp -= dealt;
      this.emit('damage', { target: target, amount: dealt, source: source || null });
      if (target.hp <= 0) {
        target.hp = 0;
        this.remove(target);
      }
    }

    // Повысить характеристику statId на step уровней (по умолчанию 1).
    // Уровни лежат в world.levels; новые значения применяются к объектам
    // при следующем spawn (новая карта или новая игра).
    // Событие: 'levelup' { stat, title, level, max }.
    upgrade(statId, step) {
      const stat = Blueprints.findStat(statId);
      if (!stat) return 0;
      const cur = Stats.levelFor(stat, this.levels);
      const max = stat.values.length;
      const add = step === undefined ? 1 : Math.floor(Number(step) || 0);
      const next = Math.max(1, Math.min(max, cur + add));
      if (next === cur) return cur;
      this.levels[statId] = next;
      this.emit('levelup', { stat: statId, title: stat.title, level: next, max: max });
      return next;
    }

    // Ближайшая живая цель другой команды с запасом здоровья в радиусе maxDist.
    // Если цели нет — null.
    findTarget(from, maxDist) {
      let best = null;
      let bestD = maxDist === undefined ? Infinity : maxDist;
      const fx = from.x + from.w / 2;
      const fy = from.y + from.h / 2;
      for (let i = 0; i < this.objects.length; i++) {
        const o = this.objects[i];
        if (!o.alive || o === from) continue;
        if (o.hp === undefined) continue;
        if (!o.team || !from.team || o.team === from.team) continue;
        const dx = o.x + o.w / 2 - fx;
        const dy = o.y + o.h / 2 - fy;
        const d = Math.sqrt(dx * dx + dy * dy);
        if (d <= bestD) {
          bestD = d;
          best = o;
        }
      }
      return best;
    }

    // Подписаться на событие мира (например, из механики trigger).
    // Возвращает fn — её же передают в unwatch, чтобы отписаться.
    watch(name, fn) {
      if (!name || typeof fn !== 'function') return null;
      if (!this.watchers[name]) this.watchers[name] = [];
      this.watchers[name].push(fn);
      return fn;
    }

    // Отписаться от события мира: убрать обработчик fn из списка.
    unwatch(name, fn) {
      const list = this.watchers[name];
      if (!list) return;
      const i = list.indexOf(fn);
      if (i !== -1) list.splice(i, 1);
      if (list.length === 0) delete this.watchers[name];
    }

    // Сообщить сцене о событии.
    emit(name, data) {
      const list = this.watchers[name];
      if (list) {
        const copy = list.slice();
        for (let i = 0; i < copy.length; i++) copy[i](data, this);
      }
      if (typeof this.onEvent === 'function') this.onEvent(name, data, this);
    }

    // Точка прицела в координатах мира: палец на экране (не джойстик) или
    // курсор мыши. Нет указателя — null.
    _aimPoint() {
      const input = this.input;
      if (!input) return null;
      let point = null;
      const pointers = input.pointers;
      if (pointers) {
        for (const id in pointers) {
          if (id === 'mouse') continue;
          const p = pointers[id];
          if (!p || !p.down) continue;
          if (this.joystick && this.joystick.pointerId === id) continue;
          point = p;
        }
      }
      if (!point && input.mouse && input.mouse.inside) point = input.mouse;
      if (!point) return null;
      const camX = this.camera ? this.camera.x : 0;
      const camY = this.camera ? this.camera.y : 0;
      return { x: point.x + camX, y: point.y + camY };
    }

    // Шаг логики: обновить механики всех объектов и убрать исчезнувшие.
    update(dt) {
      this.aim = this._aimPoint();
      const list = this.objects.slice();
      for (let i = 0; i < list.length; i++) {
        const obj = list[i];
        if (!obj.alive) continue;
        for (let j = 0; j < obj.mechanics.length; j++) {
          const m = obj.mechanics[j];
          if (typeof m.def.update === 'function') m.def.update(obj, m.params, dt, this);
          if (!obj.alive) break;
        }
      }
      for (let i = this.objects.length - 1; i >= 0; i--) {
        if (!this.objects[i].alive) this.objects.splice(i, 1);
      }
      // Эффекты боя живут своё time секунд.
      for (let i = this.fx.length - 1; i >= 0; i--) {
        this.fx[i].life -= dt;
        if (this.fx[i].life <= 0) this.fx.splice(i, 1);
      }
    }

    // Стена ли в точке мира: стена карты или препятствие (solid), которое
    // не пропускает объекты.
    isSolidAt(x, y) {
      if (this.map && this.map.isSolidAt(x, y)) return true;
      for (let i = 0; i < this.objects.length; i++) {
        const o = this.objects[i];
        if (!o.alive || !o.solid) continue;
        if (x >= o.x && x < o.x + o.w && y >= o.y && y < o.y + o.h) return true;
      }
      return false;
    }

    // Останавливает ли пулю точка мира: стена карты, препятствие или объект
    // со свойством solid (если blocksBullets не false). Объект с
    // blocksBullets = true останавливает пули, даже если не мешает движению.
    blocksBulletsAt(x, y) {
      if (this.map && this.map.isSolidAt(x, y)) return true;
      for (let i = 0; i < this.objects.length; i++) {
        const o = this.objects[i];
        if (!o.alive) continue;
        if (o.blocksBullets === false) continue;
        if (!o.solid && o.blocksBullets !== true) continue;
        if (x >= o.x && x < o.x + o.w && y >= o.y && y < o.y + o.h) return true;
      }
      return false;
    }

    // Двинуть объект box {x, y, w, h} на dx, dy пикселей, не пуская его
    // в стены карты и в закрытые двери (объекты со свойством solid = true).
    // Оси обрабатываются по очереди: вдоль препятствия объект скользит.
    moveBox(box, dx, dy) {
      const steps = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) / 8));
      for (let i = 0; i < steps; i++) {
        if (dx) this._moveAxis(box, dx / steps, 0);
        if (dy) this._moveAxis(box, 0, dy / steps);
      }
      return box;
    }

    // Сдвинуть box по одной оси и встать вплотную к препятствию.
    _moveAxis(box, dx, dy) {
      const startX = box.x;
      const startY = box.y;
      box.x += dx;
      box.y += dy;
      if (!this._boxBlocked(box)) return;
      // Ищем наибольшее смещение без столкновения — встаём вплотную.
      let lo = 0;
      let hi = 1;
      for (let i = 0; i < 10; i++) {
        const mid = (lo + hi) / 2;
        box.x = startX + dx * mid;
        box.y = startY + dy * mid;
        if (this._boxBlocked(box)) hi = mid;
        else lo = mid;
      }
      box.x = startX + dx * lo;
      box.y = startY + dy * lo;
    }

    // Пересекает ли прямоугольник стену карты или закрытую дверь.
    _boxBlocked(box) {
      const eps = 0.001;
      const x0 = box.x;
      const y0 = box.y;
      const x1 = box.x + box.w - eps;
      const y1 = box.y + box.h - eps;
      if (this.map) {
        const ts = this.map.tileSize;
        const c0 = Math.floor(x0 / ts);
        const c1 = Math.floor(x1 / ts);
        const r0 = Math.floor(y0 / ts);
        const r1 = Math.floor(y1 / ts);
        for (let r = r0; r <= r1; r++) {
          for (let c = c0; c <= c1; c++) {
            if (this.map.isSolid(c, r)) return true;
          }
        }
      }
      for (let i = 0; i < this.objects.length; i++) {
        const o = this.objects[i];
        if (!o.alive || !o.solid || o === box) continue;
        if (x0 < o.x + o.w && x1 > o.x && y0 < o.y + o.h && y1 > o.y) return true;
      }
      return false;
    }

    // Нарисовать объекты. camera — Camera или null (без камеры).
    render(renderer, camera) {
      const camX = camera ? camera.x : 0;
      const camY = camera ? camera.y : 0;

      // Сначала слои с меньшим layer, внутри слоя — кто ниже, тот поверх.
      const list = this.objects.slice().sort(function (a, b) {
        const la = a.blueprint.layer || 0;
        const lb = b.blueprint.layer || 0;
        if (la !== lb) return la - lb;
        return (a.y + a.h) - (b.y + b.h);
      });

      for (let i = 0; i < list.length; i++) {
        const obj = list[i];
        if (!obj.alive) continue;
        const sx = obj.x - camX;
        const sy = obj.y - camY;
        const onScreen = !(sx + obj.w < 0 || sy + obj.h < 0 || sx > renderer.width || sy > renderer.height);
        if (!obj.hidden && !onScreen) continue;

        if (!obj.hidden) {
          const bp = obj.blueprint;
          const img = bp.image && Shmel.Assets ? Shmel.Assets.get(bp.image) : null;
          if (img) {
            if (bp.rotate) {
              renderer.imageRotated(img, sx + obj.w / 2, sy + obj.h / 2, obj.angle, obj.w, obj.h);
            } else {
              renderer.image(img, sx, sy, obj.w, obj.h);
            }
          } else {
            renderer.rect(sx, sy, obj.w, obj.h, bp.color || '#cccccc');
          }

          // Башня: своя картинка (turretImage) или ствол цветом (turretColor).
          // Крепится в точке смещения от центра корпуса (offsetX, offsetY).
          const turret = findMechanic(obj, 'turret');
          if (turret) {
            const mount = turretMount(obj, turret);
            const cx = mount.x - camX;
            const cy = mount.y - camY;
            const ta = obj.turretAngle || 0;
            const timg = bp.turretImage && Shmel.Assets ? Shmel.Assets.get(bp.turretImage) : null;
            if (timg) {
              const ts = Number(bp.turretSize) > 0 ? Number(bp.turretSize) : Math.max(obj.w, obj.h);
              renderer.imageRotated(timg, cx, cy, ta, ts, ts);
            } else {
              const len = turretLength(turret);
              const lw = Math.max(2, Math.round(Math.min(obj.w, obj.h) * 0.2));
              renderer.line(cx, cy, cx + Math.cos(ta) * len, cy + Math.sin(ta) * len,
                lw, bp.turretColor || '#d0d8e8');
            }
          }
        }

        // Механики рисуются и у скрытых объектов: так счётчик волн виден на экране.
        for (let j = 0; j < obj.mechanics.length; j++) {
          const m = obj.mechanics[j];
          if (typeof m.def.render === 'function') {
            m.def.render(obj, m.params, renderer, camera, this);
          }
        }
      }

      // Эффекты боя поверх объектов.
      for (let i = 0; i < this.fx.length; i++) {
        drawFx(this.fx[i], renderer, camX, camY);
      }
    }
  }

  // --- Готовые механики ---

  // Здоровье объекта и полоска над ним.
  // params: max — запас здоровья (10); hitSound — имя звука для события
  // 'damage' (по умолчанию 'hit'); sound — имя звука для события 'destroyed'
  // (необязательно). Звуки читает страница игры.
  Mechanics.define('health', {
    init(obj, p) {
      obj.maxHp = p.max === undefined ? 10 : p.max;
      obj.hp = obj.maxHp;
    },
    render(obj, p, r, camera) {
      if (obj.hp >= obj.maxHp || obj.hp <= 0) return;
      const camX = camera ? camera.x : 0;
      const camY = camera ? camera.y : 0;
      const w = 26;
      const x = Math.round(obj.x + obj.w / 2 - w / 2 - camX);
      const y = Math.round(obj.y - 8 - camY);
      const ratio = Math.max(0, Math.min(1, obj.hp / obj.maxHp));
      r.rect(x - 1, y - 1, w + 2, 6, '#10141c');
      r.rect(x, y, w, 4, '#3a2020');
      r.rect(x, y, Math.round(w * ratio), 4,
        ratio > 0.5 ? '#5fd35f' : ratio > 0.25 ? '#ffcc33' : '#ff5a4a');
    }
  });

  // Управление игроком: стрелки/WASD и джойстик из world.joystick.
  // params: speed — скорость движения, пикселей в секунду (120).
  // Объект становится world.player.
  Mechanics.define('player', {
    init(obj, p, world) {
      world.player = obj;
      obj.angle = -Math.PI / 2; // сначала смотрит вверх
    },
    update(obj, p, dt, world) {
      const input = world.input;
      if (!input) return;
      const speed = p.speed === undefined ? 120 : p.speed;
      let dx = 0;
      let dy = 0;
      if (input.isAnyDown(['ArrowLeft', 'KeyA'])) dx -= 1;
      if (input.isAnyDown(['ArrowRight', 'KeyD'])) dx += 1;
      if (input.isAnyDown(['ArrowUp', 'KeyW'])) dy -= 1;
      if (input.isAnyDown(['ArrowDown', 'KeyS'])) dy += 1;
      if (world.joystick) {
        dx += world.joystick.x;
        dy += world.joystick.y;
      }
      const len = Math.sqrt(dx * dx + dy * dy);
      if (len > 1) {
        dx /= len;
        dy /= len;
      }
      world.moveBox(obj, dx * speed * dt, dy * speed * dt);
      // Смотрит туда, куда едет. Механика shoot может повернуть к цели.
      if (Math.abs(dx) > 0.01 || Math.abs(dy) > 0.01) {
        obj.angle = Math.atan2(dy, dx);
      }
    }
  });

  // Башня и прицел: у объекта свой угол башни obj.turretAngle.
  // У игрока (world.player) башня целится в курсор мыши или палец (world.aim).
  // Остальные объекты наводят башню на цель, которую нашла механика shoot
  // (obj.targetAngle). Стрельба из башни идёт по её углу (см. shoot).
  // params:
  //   turn    — скорость поворота, градусов в секунду (360); 0 — сразу;
  //   length  — длина ствола, пикс. (14): конец ствола и место вылета пули;
  //   offsetX — смещение крепления от центра корпуса вперёд, пикс. (0);
  //   offsetY — смещение крепления вправо от корпуса, пикс. (0).
  // Смещение задаётся в осях корпуса и поворачивается вместе с ним.
  // Блюпринт: turretImage — картинка башни (необязательно), turretColor —
  // цвет ствола без картинки ('#d0d8e8'), turretSize — размер башни, пикс.
  Mechanics.define('turret', {
    init(obj, p) {
      obj.turretAngle = obj.angle || 0;
      obj.m.turret = {};
    },
    update(obj, p, dt, world) {
      const mount = turretMount(obj, p);
      let want = null;
      if (obj === world.player && world.aim) {
        want = Math.atan2(world.aim.y - mount.y, world.aim.x - mount.x);
      } else if (typeof obj.targetAngle === 'number') {
        want = obj.targetAngle;
      }
      if (want === null) return;
      let diff = want - obj.turretAngle;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      const turn = p.turn === undefined ? 360 : Number(p.turn) || 0;
      if (turn <= 0) {
        obj.turretAngle = want;
        return;
      }
      const step = turn * Math.PI / 180 * dt;
      if (Math.abs(diff) <= step) obj.turretAngle = want;
      else obj.turretAngle += diff > 0 ? step : -step;
    }
  });

  // Броня по зонам: уменьшает входящий урон по зонам корпуса.
  // params:
  //   front — броня лба, % урона, которое она гасит (0..100);
  //   side  — броня борта, %;
  //   rear  — броня кормы, %.
  // Зону считает hitZone по направлению удара и углу корпуса obj.angle.
  // Урон с учётом брони наносит world.damage(target, amount, source, opts).
  Mechanics.define('armor', {});

  // Таран: при касании объекта чужой команды с health наносит ему урон.
  // params:
  //   damage   — урон при ударе (25);
  //   cooldown — пауза между ударами, секунд (0.8).
  // Урон идёт через world.damage, поэтому броня цели работает.
  Mechanics.define('ram', {
    init(obj) {
      obj.m.ram = { cooldown: 0 };
    },
    update(obj, p, dt, world) {
      const st = obj.m.ram;
      if (st.cooldown > 0) {
        st.cooldown -= dt;
        if (st.cooldown > 0) return;
      }
      const dmg = p.damage === undefined ? 25 : Math.max(0, Number(p.damage) || 0);
      if (dmg <= 0) return;
      for (let i = 0; i < world.objects.length; i++) {
        const other = world.objects[i];
        if (!other.alive || other === obj) continue;
        if (other.hp === undefined) continue;
        if (!other.team || !obj.team || other.team === obj.team) continue;
        if (!boxesOverlap(obj, other)) continue;
        world.damage(other, dmg, obj);
        st.cooldown = p.cooldown === undefined ? 0.8 : Math.max(0, Number(p.cooldown) || 0);
        break;
      }
    }
  });

  // Препятствие: стена, которая стоит на карте и мешает проходить.
  // params:
  //   blocksMove    — не пропускать объекты (true);
  //   blocksBullets — останавливать пули (true).
  // Если blocksMove = false, объект не мешает движению (можно проехать),
  // но с blocksBullets = true пули всё равно останавливаются.
  Mechanics.define('obstacle', {
    init(obj, p) {
      obj.solid = p.blocksMove !== false;
      obj.blocksBullets = p.blocksBullets !== false;
    }
  });

  // --- Эффекты боя ---

  function fxNum(value, def, min, max) {
    if (value === undefined || value === null || value === '') return def;
    const v = Number(value);
    if (!isFinite(v)) return def;
    return Math.max(min, Math.min(max, v));
  }

  // Вспышка выстрела в точке (x, y) по направлению angle.
  function addFlash(world, x, y, angle, p) {
    if (!world || !world.fx) return;
    const time = fxNum(p.muzzleTime, 0.08, 0.01, 2);
    world.fx.push({
      kind: 'flash', x: x, y: y, angle: angle || 0,
      size: fxNum(p.muzzleSize, 10, 1, 200),
      color: p.muzzleColor || '#ffe680',
      time: time, life: time
    });
  }

  // Взрыв в точке (x, y).
  function addExplosion(world, x, y, p) {
    if (!world || !world.fx) return;
    const time = fxNum(p.explosionTime, 0.35, 0.05, 5);
    world.fx.push({
      kind: 'explode', x: x, y: y,
      radius: fxNum(p.explosionRadius, 28, 1, 600),
      color: p.explosionColor || '#ff9a3c',
      sparks: Math.floor(fxNum(p.sparks, 8, 0, 36)),
      time: time, life: time
    });
  }

  // След движения в точке (x, y); spread — половина колеи, пикс.
  function addTrail(world, x, y, angle, spread, p) {
    if (!world || !world.fx) return;
    const time = fxNum(p.trailTime, 4, 0.1, 30);
    world.fx.push({
      kind: 'trail', x: x, y: y, angle: angle || 0,
      spread: spread,
      width: fxNum(p.trailSize, 3, 1, 32),
      color: p.trailColor || '#20262f',
      time: time, life: time
    });
  }

  // Нарисовать один эффект. k — доля оставшегося времени (1 → 0).
  function drawFx(e, r, camX, camY) {
    const k = Math.max(0, Math.min(1, e.life / e.time));
    const x = e.x - camX;
    const y = e.y - camY;
    if (e.kind === 'flash') {
      const a = Math.cos(e.angle);
      const b = Math.sin(e.angle);
      r.line(x, y, x + a * e.size * 1.8, y + b * e.size * 1.8, Math.max(1, e.size * 0.3), e.color, k);
      r.circle(x, y, e.size * (0.35 + 0.65 * k), e.color, k);
      r.circle(x, y, e.size * 0.35 * k, '#ffffff', k);
      return;
    }
    if (e.kind === 'explode') {
      const progress = 1 - k;
      const rad = e.radius * (0.4 + 0.6 * progress);
      r.circle(x, y, rad, e.color, k * 0.85);
      r.circle(x, y, rad * 0.45, '#fff2b0', k);
      const sr = Math.max(1, e.radius * 0.06);
      for (let i = 0; i < e.sparks; i++) {
        const ang = Math.PI * 2 * (i + 0.37) / e.sparks;
        const dist = e.radius * (0.35 + 0.85 * progress);
        r.circle(x + Math.cos(ang) * dist, y + Math.sin(ang) * dist, sr, e.color, k);
      }
      return;
    }
    if (e.kind === 'trail') {
      const a = e.angle;
      const len = Math.max(2, e.width * 1.8);
      const ox = -Math.sin(a) * e.spread;
      const oy = Math.cos(a) * e.spread;
      for (let s = -1; s <= 1; s += 2) {
        const mx = x + ox * s;
        const my = y + oy * s;
        r.line(mx - Math.cos(a) * len / 2, my - Math.sin(a) * len / 2,
          mx + Math.cos(a) * len / 2, my + Math.sin(a) * len / 2,
          e.width, e.color, k * 0.8);
      }
    }
  }

  // Боевые эффекты: вспышка выстрела, взрыв и следы движения.
  // params:
  //   muzzle — показывать вспышку при выстреле (true);
  //   muzzleColor — цвет вспышки ('#ffe680');
  //   muzzleSize — размер вспышки, пикс. (10);
  //   muzzleTime — сколько живёт вспышка, сек (0.08);
  //   explosion — показывать взрыв при уничтожении объекта (true);
  //   explosionColor — цвет взрыва ('#ff9a3c');
  //   explosionRadius — радиус взрыва, пикс. (28);
  //   explosionTime — сколько живёт взрыв, сек (0.35);
  //   sparks — сколько искр разлетается (8);
  //   trail — оставлять следы при движении (true);
  //   trailColor — цвет следа ('#20262f');
  //   trailSize — толщина следа, пикс. (3);
  //   trailTime — сколько живёт след, сек (4);
  //   trailGap — через сколько пикселей пути ставить новый след (6).
  // Вспышка появляется по событию 'shoot' (в точке вылета пули), взрыв —
  // когда объект убирают из мира (в центре объекта), следы — пока объект
  // движется. Эффекты лежат в world.fx и рисуются поверх объектов.
  Mechanics.define('fx', {
    init(obj, p, world) {
      const onShoot = function (data) {
        if (!data || data.obj !== obj || !obj.alive) return;
        if (p.muzzle === false) return;
        const mx = typeof data.x === 'number' ? data.x : obj.x + obj.w / 2;
        const my = typeof data.y === 'number' ? data.y : obj.y + obj.h / 2;
        const ma = typeof data.angle === 'number' ? data.angle : (obj.angle || 0);
        addFlash(world, mx, my, ma, p);
      };
      obj.m.fx = {
        x: obj.x + obj.w / 2,
        y: obj.y + obj.h / 2,
        trail: 0,
        onShoot: onShoot
      };
      if (world && typeof world.watch === 'function') {
        world.watch('shoot', onShoot);
      }
    },
    update(obj, p, dt, world) {
      const st = obj.m.fx;
      if (!st || obj.hidden) return;
      const cx = obj.x + obj.w / 2;
      const cy = obj.y + obj.h / 2;
      const dx = cx - st.x;
      const dy = cy - st.y;
      const dist = Math.sqrt(dx * dx + dy * dy);
      if (dist < 0.05) return;
      st.x = cx;
      st.y = cy;
      if (p.trail === false) return;
      const gap = fxNum(p.trailGap, 6, 1, 256);
      st.trail += dist;
      if (st.trail < gap) return;
      st.trail = st.trail % gap;
      const spread = Math.min(10, Math.max(1, Math.min(obj.w, obj.h) * 0.3));
      addTrail(world, cx, cy, Math.atan2(dy, dx), spread, p);
    },
    destroy(obj, p, world) {
      // Снимаем подписку на shoot, чтобы обработчики удалённых объектов не копились.
      const st = obj.m.fx;
      if (st && st.onShoot && world && typeof world.unwatch === 'function') {
        world.unwatch('shoot', st.onShoot);
        st.onShoot = null;
      }
      if (p.explosion === false) return;
      addExplosion(world, obj.x + obj.w / 2, obj.y + obj.h / 2, p);
    }
  });

  // Ящик: твёрдый объект, который можно разбить. Ящик не пропускает
  // объекты и пули. Разрушается уроном (механика health); когда здоровье
  // кончилось, ящик исчезает, даёт очки и выбрасывает предмет.
  // params:
  //   drop      — блюпринт предмета, который выпадает при разрушении
  //               (пусто — ничего не выпадает);
  //   dropCount — сколько предметов выпадает (1);
  //   score     — сколько очков дать за разрушение (0).
  Mechanics.define('crate', {
    init(obj) {
      obj.solid = true;
    },
    destroy(obj, p, world) {
      const score = p.score === undefined ? 0 : Math.max(0, Number(p.score) || 0);
      if (score > 0) world.score += score;
      const drop = typeof p.drop === 'string' ? p.drop : '';
      if (!drop || !Blueprints.has(drop)) return;
      const count = p.dropCount === undefined ? 1 : Math.max(1, Math.floor(Number(p.dropCount) || 1));
      const cx = obj.x + obj.w / 2;
      const cy = obj.y + obj.h / 2;
      const radius = count > 1 ? Math.min(12, Math.max(obj.w, obj.h) / 4) : 0;
      for (let i = 0; i < count; i++) {
        const a = Math.PI * 2 * i / count;
        world.spawn(drop, cx + Math.cos(a) * radius, cy + Math.sin(a) * radius);
      }
    },
    render(obj, p, r, camera) {
      const bp = obj.blueprint;
      const img = bp && bp.image && Shmel.Assets ? Shmel.Assets.get(bp.image) : null;
      if (img) return;
      const camX = camera ? camera.x : 0;
      const camY = camera ? camera.y : 0;
      const x = obj.x - camX;
      const y = obj.y - camY;
      r.line(x + 4, y + 4, x + obj.w - 4, y + obj.h - 4, 2, 'rgba(0, 0, 0, 0.35)');
      r.line(x + obj.w - 4, y + 4, x + 4, y + obj.h - 4, 2, 'rgba(0, 0, 0, 0.35)');
    }
  });

  // Боекомплект и перезарядка снарядов. У объекта до трёх типов снарядов
  // (блюпринты). Выстрел (механика shoot) берёт блюпринт выбранного типа и
  // уменьшает его запас на 1; поле damage у shoot тогда не используется.
  // params:
  //   shell1, shell2, shell3 — блюпринты снарядов (пусто — слота нет);
  //   count  — сколько снарядов каждого типа в запасе (8);
  //   reload — секунд на пополнение одного снаряда (3; 0 — не пополнять);
  //   show, x, y, size, color — надпись боекомплекта на экране игрока
  //          (true, 8, 92, 14, '#ffffff').
  // Игрок выбирает снаряд клавишами 1, 2, 3 или Q/E (по кругу).
  function ammoSlots(p) {
    const out = [];
    for (let i = 1; i <= 3; i++) {
      const name = p['shell' + i];
      out.push(typeof name === 'string' && name ? name : '');
    }
    return out;
  }

  function ammoMax(p) {
    return p.count === undefined ? 8 : Math.max(1, Math.floor(Number(p.count) || 1));
  }

  function ammoReloadTime(p) {
    return p.reload === undefined ? 3 : Math.max(0, Number(p.reload) || 0);
  }

  Mechanics.define('ammo', {
    init(obj, p) {
      const slots = ammoSlots(p);
      const max = ammoMax(p);
      const counts = [0, 0, 0];
      let index = 0;
      for (let i = 0; i < 3; i++) {
        if (!slots[i]) continue;
        counts[i] = max;
      }
      for (let i = 0; i < 3; i++) {
        if (slots[i]) { index = i; break; }
      }
      obj.m.ammo = { index: index, counts: counts, timer: 0 };
    },
    update(obj, p, dt, world) {
      const st = obj.m.ammo;
      const slots = ammoSlots(p);
      const max = ammoMax(p);
      // Выбор снаряда у игрока: цифры 1, 2, 3 и Q/E по кругу.
      const input = world.input;
      if (obj === world.player && input) {
        for (let i = 0; i < 3; i++) {
          if (input.wasPressed('Digit' + (i + 1)) && slots[i]) st.index = i;
        }
        if (input.wasPressed('KeyQ') || input.wasPressed('KeyE')) {
          const dir = input.wasPressed('KeyE') ? 1 : -1;
          for (let k = 1; k <= 3; k++) {
            const i = ((st.index + dir * k) % 3 + 3) % 3;
            if (slots[i]) { st.index = i; break; }
          }
        }
        if (!slots[st.index]) {
          for (let i = 0; i < 3; i++) {
            if (slots[i]) { st.index = i; break; }
          }
        }
      }
      // Перезарядка: пополняем текущий тип, а если он полон — первый неполный.
      const reload = ammoReloadTime(p);
      if (reload <= 0) {
        st.timer = 0;
        return;
      }
      st.timer += dt;
      if (st.timer < reload) return;
      st.timer -= reload;
      let target = -1;
      if (slots[st.index] && st.counts[st.index] < max) target = st.index;
      if (target === -1) {
        for (let k = 1; k <= 3; k++) {
          const i = (st.index + k) % 3;
          if (slots[i] && st.counts[i] < max) { target = i; break; }
        }
      }
      if (target === -1) {
        st.timer = 0;
        return;
      }
      st.counts[target]++;
    },
    render(obj, p, r, camera, world) {
      if (p.show === false) return;
      if (world && world.player && obj !== world.player) return;
      const st = obj.m.ammo;
      if (!st) return;
      const slots = ammoSlots(p);
      const i = st.index;
      const name = slots[i];
      const bp = name ? Blueprints.get(name) : null;
      const title = bp && bp.title ? bp.title : (name || '—');
      const count = st.counts[i] || 0;
      const text = 'Снаряд ' + (i + 1) + ': ' + title + ' ' + count + '/' + ammoMax(p);
      const size = p.size === undefined ? 14 : Number(p.size) || 14;
      r.text(text, p.x === undefined ? 8 : Number(p.x) || 0,
        p.y === undefined ? 92 : Number(p.y) || 0, {
          font: size + 'px monospace',
          color: p.color || '#ffffff'
        });
    }
  });

  // Полоса брони на экране (HUD): здоровье игрока (механика health) полосой.
  // params:
  //   show — показывать (true); label — подпись ('Броня');
  //   x, y — место на экране (8, 120); width, height — размер полосы, пикс. (160, 14);
  //   color — цвет заполнения ('#5fd35f'); backColor — фон ('#3a2020');
  //   borderColor — рамка ('#10141c'); showText — писать подпись и числа (true);
  //   size — размер текста (12); textColor — цвет текста ('#ffffff').
  Mechanics.define('armorbar', {
    render(obj, p, r, camera, world) {
      if (!camera || p.show === false) return;
      const player = world ? world.player : null;
      if (!player || player.hp === undefined) return;
      const x = p.x === undefined ? 8 : Number(p.x) || 0;
      const y = p.y === undefined ? 120 : Number(p.y) || 0;
      const width = p.width === undefined ? 160 : Math.max(8, Number(p.width) || 160);
      const height = p.height === undefined ? 14 : Math.max(2, Number(p.height) || 14);
      const max = player.maxHp > 0 ? player.maxHp : 1;
      const ratio = Math.max(0, Math.min(1, player.hp / max));
      r.rect(x - 2, y - 2, width + 4, height + 4, p.borderColor || '#10141c');
      r.rect(x, y, width, height, p.backColor || '#3a2020');
      r.rect(x, y, Math.round(width * ratio), height, p.color || '#5fd35f');
      if (p.showText !== false) {
        const label = p.label === undefined ? 'Броня' : String(p.label);
        const size = Number(p.size) > 0 ? Number(p.size) : 12;
        const text = (label ? label + ': ' : '') + Math.ceil(player.hp) + '/' + Math.ceil(player.maxHp);
        r.text(text, x, y - size - 2, {
          font: size + 'px monospace',
          color: p.textColor || '#ffffff'
        });
      }
    }
  });

  // Снаряды на экране (HUD): слоты боекомплекта игрока (механика ammo).
  // params:
  //   x, y — место на экране (8, 148); slotSize — размер слота, пикс. (36);
  //   gap — промежуток между слотами (6); backColor ('#141b28');
  //   borderColor ('#3a4a63'); selectedColor ('#ffdd66');
  //   color — цвет чисел ('#ffffff'); size — размер текста (12);
  //   showTitle — подпись выбранного снаряда (true); titleColor ('#ffffff').
  Mechanics.define('hudammo', {
    render(obj, p, r, camera, world) {
      if (!camera) return;
      const player = world ? world.player : null;
      if (!player) return;
      const ap = findMechanic(player, 'ammo');
      if (!ap) return;
      const st = player.m.ammo;
      if (!st) return;
      const slots = ammoSlots(ap);
      const max = ammoMax(ap);
      const reload = ammoReloadTime(ap);
      const x = p.x === undefined ? 8 : Number(p.x) || 0;
      const y = p.y === undefined ? 148 : Number(p.y) || 0;
      const size = p.slotSize === undefined ? 36 : Math.max(16, Number(p.slotSize) || 36);
      const gap = p.gap === undefined ? 6 : Math.max(0, Number(p.gap) || 0);
      const fontSize = Number(p.size) > 0 ? Number(p.size) : 12;
      const selected = slots[st.index] ? st.index : -1;
      let shown = 0;
      for (let i = 0; i < 3; i++) {
        if (!slots[i]) continue;
        const bx = x + shown * (size + gap);
        shown++;
        const isSel = i === selected;
        const border = isSel ? (p.selectedColor || '#ffdd66') : (p.borderColor || '#3a4a63');
        r.rect(bx - 2, y - 2, size + 4, size + 4, border);
        r.rect(bx, y, size, size, p.backColor || '#141b28');
        r.text(String(i + 1), bx + 3, y + 2, {
          font: Math.max(8, fontSize - 2) + 'px monospace',
          color: p.color || '#ffffff'
        });
        r.text(String(st.counts[i] || 0), bx + size / 2, y + size / 2, {
          font: (fontSize + 4) + 'px monospace',
          color: p.color || '#ffffff',
          align: 'center',
          baseline: 'middle'
        });
        if (reload > 0) {
          const k = Math.max(0, Math.min(1, st.timer / reload));
          r.rect(bx, y + size - 3, Math.round(size * k), 3, p.selectedColor || '#ffdd66');
        }
        if (isSel && p.showTitle !== false) {
          const name = slots[i];
          const bp = name ? Blueprints.get(name) : null;
          const title = bp && bp.title ? bp.title : name;
          r.text(title + ' ' + (st.counts[i] || 0) + '/' + max, x, y + size + 6, {
            font: fontSize + 'px monospace',
            color: p.titleColor || p.color || '#ffffff'
          });
        }
      }
    }
  });

  // Взять один снаряд выбранного типа из боекомплекта.
  // Возвращает имя блюпринта снаряда или null, если снарядов нет.
  function ammoTake(obj, p) {
    const st = obj.m.ammo;
    if (!st) return null;
    const slots = ammoSlots(p);
    const i = st.index;
    if (!slots[i] || !st.counts[i] || st.counts[i] <= 0) return null;
    st.counts[i]--;
    return slots[i];
  }

  // Стрельба пулями.
  // params:
  //   bullet   — имя блюпринта пули (обязательно);
  //   cooldown — пауза между выстрелами, секунд (0.6);
  //   range    — дальность прицеливания и автострельбы (240);
  //   damage   — урон пули; если не указан, берётся из блюпринта пули;
  //   auto     — true: стреляет сама, когда цель в range (для врагов);
  //              false: стреляет, когда world.fireDown (для игрока);
  //   aim      — поворачивать к цели (true); если у объекта есть башня,
  //              наводится башня, а не корпус;
  //   aimTime  — сколько секунд целиться перед выстрелом (0 — сразу);
  //   burst    — сколько выстрелов подряд в очереди (1 — одиночные);
  //   burstGap — пауза между выстрелами очереди, секунд (0.2);
  //   sound    — имя звука для события 'shoot' (необязательно).
  // Если у объекта есть механика turret, пуля летит по углу башни.
  Mechanics.define('shoot', {
    init(obj, p) {
      obj.m.shoot = { cooldown: 0, aim: 0, left: 0 };
    },
    update(obj, p, dt, world) {
      const st = obj.m.shoot;
      if (st.cooldown > 0) st.cooldown -= dt;

      const turret = findMechanic(obj, 'turret');
      const range = p.range === undefined ? 240 : p.range;
      const target = world.findTarget(obj, range);
      if (target && p.aim !== false) {
        const dx = target.x + target.w / 2 - (obj.x + obj.w / 2);
        const dy = target.y + target.h / 2 - (obj.y + obj.h / 2);
        if (turret) obj.targetAngle = Math.atan2(dy, dx);
        else obj.angle = Math.atan2(dy, dx);
      }

      const wantFire = p.auto ? !!target : !!world.fireDown;
      if (!wantFire) {
        st.aim = 0;
        st.left = 0;
        return;
      }
      // С боекомплектом стреляем выбранным снарядом, пока он есть.
      const ammo = findMechanic(obj, 'ammo');
      let bulletName = p.bullet;
      if (ammo) {
        const slots = ammoSlots(ammo);
        const ast = obj.m.ammo;
        const ai = ast ? ast.index : -1;
        if (ai < 0 || !slots[ai] || !ast.counts[ai] || ast.counts[ai] <= 0) {
          st.aim = 0;
          st.left = 0;
          return;
        }
        bulletName = slots[ai];
      }
      // Прицеливание: перед первым выстрелом очереди нужно навестись.
      if (st.left <= 0) {
        const aimTime = p.aimTime === undefined ? 0 : Math.max(0, Number(p.aimTime) || 0);
        if (aimTime > 0) {
          st.aim += dt;
          if (st.aim < aimTime) return;
        }
      }
      if (st.cooldown > 0) return;

      const burst = p.burst === undefined ? 1 : Math.max(1, Math.floor(Number(p.burst) || 1));
      if (st.left <= 0) st.left = burst;
      const angle = turret ? (obj.turretAngle || 0) : obj.angle;
      let bx = obj.x + obj.w / 2;
      let by = obj.y + obj.h / 2;
      let off;
      if (turret) {
        const mount = turretMount(obj, turret);
        bx = mount.x;
        by = mount.y;
        off = Math.max(turretLength(turret), Math.max(obj.w, obj.h) / 2) + 2;
      } else {
        off = Math.max(obj.w, obj.h) / 2 + 4;
      }
      const cx = bx + Math.cos(angle) * off;
      const cy = by + Math.sin(angle) * off;
      const overrides = { team: obj.team, angle: angle };
      if (p.damage !== undefined && !ammo) overrides.damage = p.damage;
      if (p.pierce !== undefined) overrides.pierce = p.pierce;
      if (ammo) ammoTake(obj, ammo);
      if (bulletName) world.spawn(bulletName, cx, cy, overrides);
      world.emit('shoot', { obj: obj, x: cx, y: cy, angle: angle });
      // Следующий выстрел очереди — через короткую паузу, иначе — перезарядка.
      st.left--;
      if (st.left > 0) {
        st.cooldown = p.burstGap === undefined ? 0.2 : Math.max(0.01, Number(p.burstGap) || 0.2);
      } else {
        st.cooldown = p.cooldown === undefined ? 0.6 : p.cooldown;
        st.aim = 0;
      }
    }
  });

  // Взрыв фугасного снаряда в точке (x, y): урон по площади чужим объектам
  // с health (с падением урона к краю радиуса) и разлёт осколков.
  // skip — цель прямого попадания (её уже ранили).
  function explodeShell(obj, p, world, x, y, skip) {
    const radius = p.splash === undefined ? 60 : Math.max(0, Number(p.splash) || 0);
    const splashDamage = p.splashDamage === undefined ? 15 : Math.max(0, Number(p.splashDamage) || 0);
    if (radius > 0 && splashDamage > 0) {
      for (let i = 0; i < world.objects.length; i++) {
        const other = world.objects[i];
        if (!other.alive || other === obj || other === skip) continue;
        if (other.hp === undefined) continue;
        if (other.team && obj.team && other.team === obj.team) continue;
        const dx = other.x + other.w / 2 - x;
        const dy = other.y + other.h / 2 - y;
        const dist = Math.sqrt(dx * dx + dy * dy);
        if (dist > radius) continue;
        const factor = 1 - dist / radius;
        world.damage(other, splashDamage * factor, obj, { x: x, y: y });
      }
    }
    const count = p.fragments === undefined ? 4 : Math.max(0, Math.floor(Number(p.fragments) || 0));
    if (count <= 0 || obj.noSplash) return;
    const fragBp = p.fragment && Blueprints.has(p.fragment) ? p.fragment : obj.type;
    const fragDamage = p.fragDamage === undefined ? 6 : Math.max(0, Number(p.fragDamage) || 0);
    for (let i = 0; i < count; i++) {
      const angle = Math.PI * 2 * (i + 0.5) / count;
      world.spawn(fragBp, x + Math.cos(angle) * 3, y + Math.sin(angle) * 3,
        { team: obj.team, angle: angle, damage: fragDamage, noSplash: true });
    }
  }

  // Полёт пули: стены её останавливают, объекты другой команды получают урон.
  // params:
  //   speed    — скорость полёта, пикселей в секунду (240);
  //   damage   — урон при попадании (10), если не передан из shoot;
  //   lifetime — сколько секунд живёт пуля (2);
  //   kind     — тип снаряда: 'normal' (обычный), 'ap' (бронебойный),
  //              'he' (фугасный);
  //   pierce   — сколько % брони игнорировать (для 'ap' по умолчанию 100,
  //              иначе 0);
  //   splash, splashDamage — радиус взрыва 'he' (60) и урон в центре (15);
  //   fragments — сколько осколков разлетается при взрыве 'he' (4);
  //   fragDamage — урон осколка (6);
  //   fragment — блюпринт осколка (пусто — эта же пуля, без взрыва).
  // Осколок — такая же пуля с флагом noSplash: он не взрывается и не
  // плодит новые осколки.
  Mechanics.define('bullet', {
    init(obj, p) {
      const speed = p.speed === undefined ? 240 : p.speed;
      obj.m.bullet = {
        vx: Math.cos(obj.angle) * speed,
        vy: Math.sin(obj.angle) * speed,
        life: p.lifetime === undefined ? 2 : p.lifetime
      };
    },
    update(obj, p, dt, world) {
      const st = obj.m.bullet;
      st.life -= dt;
      if (st.life <= 0) {
        world.remove(obj);
        return;
      }

      // Большой шаг режем на части, чтобы пуля не перескочила цель.
      const speed = Math.sqrt(st.vx * st.vx + st.vy * st.vy);
      const steps = Math.max(1, Math.ceil(speed * dt / 8));
      const dmg = obj.damage !== undefined ? obj.damage
        : (p.damage === undefined ? 10 : p.damage);
      const kind = p.kind === 'ap' || p.kind === 'he' ? p.kind : 'normal';
      const pierce = obj.pierce !== undefined
        ? Math.max(0, Math.min(100, Number(obj.pierce) || 0))
        : p.pierce === undefined
          ? (kind === 'ap' ? 100 : 0)
          : Math.max(0, Math.min(100, Number(p.pierce) || 0));
      const splash = kind === 'he' && !obj.noSplash ? 1 : 0;

      for (let s = 0; s < steps; s++) {
        obj.x += st.vx * dt / steps;
        obj.y += st.vy * dt / steps;

        const cx = obj.x + obj.w / 2;
        const cy = obj.y + obj.h / 2;
        // Сначала цели с health (в том числе ящики без команды), потом стены.
        for (let i = 0; i < world.objects.length; i++) {
          const other = world.objects[i];
          if (!other.alive || other === obj) continue;
          if (other.hp === undefined) continue;
          if (other.team && obj.team && other.team === obj.team) continue;
          if (boxesOverlap(obj, other)) {
            world.damage(other, dmg, obj, { pierce: pierce });
            if (splash) explodeShell(obj, p, world, cx, cy, other);
            world.remove(obj);
            return;
          }
        }
        if (world.blocksBulletsAt(cx, cy)) {
          if (splash) explodeShell(obj, p, world, cx, cy, null);
          world.remove(obj);
          return;
        }
      }
    }
  });

  // Патруль: объект ездит туда-сюда от места появления.
  // params:
  //   speed    — скорость движения, пикселей в секунду (50);
  //   distance — сколько пикселей проехать от места появления (96);
  //   pause    — пауза на развороте, секунд (0.6);
  //   axis     — 'x' (по горизонтали) или 'y' (по вертикали).
  // Стена разворачивает объект раньше.
  Mechanics.define('patrol', {
    init(obj, p) {
      obj.m.patrol = {
        startX: obj.x,
        startY: obj.y,
        dir: 1,
        pause: 0
      };
    },
    update(obj, p, dt, world) {
      const st = obj.m.patrol;
      const speed = p.speed === undefined ? 50 : p.speed;
      const distance = p.distance === undefined ? 96 : p.distance;
      const pauseTime = p.pause === undefined ? 0.6 : p.pause;
      const axis = p.axis === 'y' ? 'y' : 'x';

      if (st.pause > 0) {
        st.pause -= dt;
        return;
      }

      const step = st.dir * speed * dt;
      const beforeX = obj.x;
      const beforeY = obj.y;
      if (axis === 'y') {
        world.moveBox(obj, 0, step);
        obj.angle = st.dir > 0 ? Math.PI / 2 : -Math.PI / 2;
      } else {
        world.moveBox(obj, step, 0);
        obj.angle = st.dir > 0 ? 0 : Math.PI;
      }

      const moved = axis === 'y' ? obj.y - beforeY : obj.x - beforeX;
      const offset = axis === 'y' ? obj.y - st.startY : obj.x - st.startX;
      const blocked = Math.abs(moved) < Math.abs(step) * 0.5;

      if (blocked || offset >= distance || offset <= 0) {
        // Не выходим за отрезок патруля.
        if (offset > distance) {
          if (axis === 'y') obj.y = st.startY + distance;
          else obj.x = st.startX + distance;
        } else if (offset < 0) {
          if (axis === 'y') obj.y = st.startY;
          else obj.x = st.startX;
        }
        st.dir = -st.dir;
        st.pause = pauseTime;
      }
    }
  });

  // Погоня: объект едет к ближайшей цели другой команды (игроку) и держит
  // дистанцию. Если цель не найдена, стоит на месте. Стена: объект обходит
  // её боком, потом меняет бок.
  // params:
  //   speed    — скорость движения, пикселей в секунду (70);
  //   distance — какую дистанцию держать, пикс. (100; 0 — вплотную);
  //   detect   — радиус, в котором объект замечает цель, пикс. (320; 0 — всегда).
  // Цель ищется через world.findTarget (объекты чужой команды с health).
  Mechanics.define('chase', {
    init(obj) {
      obj.m.chase = { side: 1, stuck: 0, sideTime: 0 };
    },
    update(obj, p, dt, world) {
      const st = obj.m.chase;
      const speed = p.speed === undefined ? 70 : Math.max(0, Number(p.speed) || 0);
      const keep = p.distance === undefined ? 100 : Math.max(0, Number(p.distance) || 0);
      const detect = p.detect === undefined ? 320 : Math.max(0, Number(p.detect) || 0);
      const target = world.findTarget(obj, detect > 0 ? detect : undefined);
      if (!target) {
        st.stuck = 0;
        st.sideTime = 0;
        return;
      }
      const tx = target.x + target.w / 2;
      const ty = target.y + target.h / 2;
      const dx = tx - (obj.x + obj.w / 2);
      const dy = ty - (obj.y + obj.h / 2);
      const dist = Math.sqrt(dx * dx + dy * dy) || 1;
      if (dist <= keep) {
        // Дистанция выдержана: стоим и смотрим на цель.
        st.stuck = 0;
        st.sideTime = 0;
        obj.angle = Math.atan2(dy, dx);
        return;
      }
      let mx = dx / dist;
      let my = dy / dist;
      if (st.sideTime > 0) {
        // Обход стены: едем боком, пока не освободится путь вперёд.
        st.sideTime -= dt;
        const sx = -my * st.side;
        const sy = mx * st.side;
        mx = sx;
        my = sy;
      }
      const step = speed * dt;
      const beforeX = obj.x;
      const beforeY = obj.y;
      world.moveBox(obj, mx * step, my * step);
      const movedX = obj.x - beforeX;
      const movedY = obj.y - beforeY;
      const moved = Math.sqrt(movedX * movedX + movedY * movedY);
      if (st.sideTime > 0) return;
      obj.angle = Math.atan2(my, mx);
      if (moved < Math.abs(step) * 0.5) {
        st.stuck += dt;
        if (st.stuck >= 0.3) {
          st.stuck = 0;
          st.side = -st.side;
          st.sideTime = 0.5;
        }
      } else {
        st.stuck = 0;
      }
    }
  });

  // Ремонт союзников: лечит ближайшего раненого объекта своей команды.
  // params:
  //   range    — радиус ремонта, пикс. (140);
  //   heal     — сколько здоровья восстановить за раз (10);
  //   interval — пауза между ремонтами, секунд (1).
  // Событие: 'heal' { obj, target, amount } — объект вылечен.
  Mechanics.define('repair', {
    init(obj) {
      obj.m.repair = { timer: 0 };
    },
    update(obj, p, dt, world) {
      const st = obj.m.repair;
      if (st.timer > 0) {
        st.timer -= dt;
        if (st.timer > 0) return;
      }
      const range = p.range === undefined ? 140 : Math.max(0, Number(p.range) || 0);
      const heal = p.heal === undefined ? 10 : Math.max(0, Number(p.heal) || 0);
      if (heal <= 0) return;
      let best = null;
      let bestD = range;
      const ox = obj.x + obj.w / 2;
      const oy = obj.y + obj.h / 2;
      for (let i = 0; i < world.objects.length; i++) {
        const o = world.objects[i];
        if (!o.alive || o === obj) continue;
        if (o.hp === undefined || o.hp >= o.maxHp) continue;
        if (!o.team || o.team !== obj.team) continue;
        const dx = o.x + o.w / 2 - ox;
        const dy = o.y + o.h / 2 - oy;
        const d = Math.sqrt(dx * dx + dy * dy);
        if (d <= bestD) {
          bestD = d;
          best = o;
        }
      }
      if (!best) return;
      const amount = Math.min(heal, best.maxHp - best.hp);
      best.hp += amount;
      st.timer = p.interval === undefined ? 1 : Math.max(0.05, Number(p.interval) || 1);
      world.emit('heal', { obj: obj, target: best, amount: amount });
    }
  });

  // Мина: взрывается, когда её касается объект чужой команды с health.
  // Урон получают все чужие объекты в радиусе взрыва, мина исчезает.
  // params:
  //   damage — урон взрыва (25);
  //   radius — радиус взрыва, пикс. (24).
  Mechanics.define('mine', {
    update(obj, p, dt, world) {
      const dmg = p.damage === undefined ? 25 : Math.max(0, Number(p.damage) || 0);
      const radius = p.radius === undefined ? 24 : Math.max(0, Number(p.radius) || 0);
      const zone = {
        x: obj.x - radius,
        y: obj.y - radius,
        w: obj.w + radius * 2,
        h: obj.h + radius * 2
      };
      const hit = [];
      for (let i = 0; i < world.objects.length; i++) {
        const o = world.objects[i];
        if (!o.alive || o === obj) continue;
        if (o.hp === undefined) continue;
        if (!o.team || !obj.team || o.team === obj.team) continue;
        if (boxesOverlap(zone, o)) hit.push(o);
      }
      if (hit.length === 0) return;
      for (let i = 0; i < hit.length; i++) world.damage(hit[i], dmg, obj);
      world.remove(obj);
    }
  });

  // Ставит мины: время от времени создаёт объект-мину рядом с собой.
  // params:
  //   blueprint — имя блюпринта мины (обязательно);
  //   interval  — пауза между минами, секунд (3);
  //   limit     — сколько мин может стоять одновременно (3).
  // Живые мины считаются по объектам мира с блюпринтом blueprint.
  Mechanics.define('miner', {
    init(obj, p, world) {
      obj.m.miner = { timer: p.interval === undefined ? 3 : Math.max(0.1, Number(p.interval) || 3) };
    },
    update(obj, p, dt, world) {
      const st = obj.m.miner;
      st.timer -= dt;
      if (st.timer > 0) return;
      const interval = p.interval === undefined ? 3 : Math.max(0.1, Number(p.interval) || 3);
      const limit = p.limit === undefined ? 3 : Math.max(1, Math.floor(Number(p.limit) || 1));
      st.timer = interval;
      if (!p.blueprint || !Blueprints.has(p.blueprint)) return;
      let count = 0;
      for (let i = 0; i < world.objects.length; i++) {
        const o = world.objects[i];
        if (o.alive && o.type === p.blueprint) count++;
      }
      if (count >= limit) return;
      world.spawn(p.blueprint, obj.x + obj.w / 2, obj.y + obj.h / 2, { team: obj.team });
    }
  });

  // Подбор: предмет исчезает, когда его касается объект игрока (world.player).
  // params:
  //   score — сколько очков дать игроку (0);
  //   heal  — сколько здоровья восстановить игроку (0);
  //   sound — имя звука для события 'pickup' (необязательно).
  Mechanics.define('pickup', {
    update(obj, p, dt, world) {
      const player = world.player;
      if (!player || !player.alive) return;
      if (!boxesOverlap(obj, player)) return;

      const score = p.score || 0;
      const heal = p.heal || 0;
      if (heal > 0 && player.hp !== undefined) {
        player.hp = Math.min(player.maxHp, player.hp + heal);
      }
      world.score += score;
      world.emit('pickup', { obj: obj, player: player, score: score, heal: heal });
      world.remove(obj);
    }
  });

  // Таймер: считает время игры. Обратный отсчёт (mode 'down') в конце
  // посылает событие 'timeout'; секундомер (mode 'up') считает вверх.
  // params:
  //   time  — время в секундах (60);
  //   mode  — 'down' (до нуля) или 'up' (вверх);
  //   show  — показывать время на экране (true);
  //   x, y  — место надписи на экране в точках игры (8, 72);
  //   size  — размер текста (16);
  //   color — цвет текста ('#ffffff');
  //   sound — имя звука для события 'timeout' (по умолчанию 'timeout').
  function formatClock(seconds) {
    const total = Math.max(0, Math.floor(seconds));
    const m = Math.floor(total / 60);
    const s = total % 60;
    return m + ':' + (s < 10 ? '0' : '') + s;
  }

  Mechanics.define('timer', {
    init(obj, p) {
      const time = p.time === undefined ? 60 : Math.max(0, Number(p.time) || 0);
      obj.m.timer = { left: time, elapsed: 0, done: false };
    },
    update(obj, p, dt, world) {
      const st = obj.m.timer;
      if (st.done) return;
      if (p.mode === 'up') {
        st.elapsed += dt;
        return;
      }
      st.left -= dt;
      if (st.left <= 0) {
        st.left = 0;
        st.done = true;
        world.emit('timeout', { obj: obj });
      }
    },
    render(obj, p, r, camera) {
      if (!camera || p.show === false) return;
      const st = obj.m.timer;
      if (!st) return;
      const text = 'Время: ' + formatClock(p.mode === 'up' ? st.elapsed : Math.ceil(st.left));
      const size = Number(p.size) > 0 ? Number(p.size) : 16;
      r.text(text, p.x === undefined ? 8 : Number(p.x) || 0, p.y === undefined ? 72 : Number(p.y) || 0, {
        font: size + 'px monospace',
        color: p.color || '#ffffff'
      });
    }
  });

  // Счётчик очков на экране: надпись «Подпись: очки» поверх игры.
  // params: text — подпись ('Очки'); x, y — место на экране (8, 48);
  // size — размер текста (16); color — цвет ('#ffffff').
  Mechanics.define('hudscore', {
    render(obj, p, r, camera, world) {
      if (!camera) return;
      const title = p.text === undefined ? 'Очки' : String(p.text);
      const score = world ? world.score : 0;
      const size = Number(p.size) > 0 ? Number(p.size) : 16;
      r.text(title + ': ' + score, p.x === undefined ? 8 : Number(p.x) || 0,
        p.y === undefined ? 48 : Number(p.y) || 0, {
          font: size + 'px monospace',
          color: p.color || '#ffffff'
        });
    }
  });

  // Состояние способности (перезарядка) у объекта. У объекта может быть
  // несколько механик ability — состояние хранится для каждой отдельно.
  function abilityState(obj, p) {
    if (!obj.m.abilities) obj.m.abilities = [];
    const list = obj.m.abilities;
    for (let i = 0; i < list.length; i++) {
      if (list[i].params === p) return list[i];
    }
    const st = { params: p, timer: 0 };
    list.push(st);
    return st;
  }

  // Способность по клавише: игрок нажимает key — объект лечится на amount
  // или создаёт объект blueprint, потом способность уходит на перезарядку.
  // params:
  //   name — название («Ремонт»);
  //   key — код клавиши (как в Input.wasPressed), например 'KeyF';
  //   cooldown — перезарядка, сек (10);
  //   effect — 'heal' (лечить игрока на amount), 'spawn' (создать объект
  //            blueprint в центре объекта), 'none' (только событие 'ability');
  //   amount — лечение (20); blueprint — блюпринт для effect 'spawn'.
  // Событие: 'ability' { obj, name, key, effect, amount, healed, blueprint }.
  Mechanics.define('ability', {
    init(obj, p) {
      abilityState(obj, p);
    },
    update(obj, p, dt, world) {
      const st = abilityState(obj, p);
      if (st.timer > 0) st.timer -= dt;
      if (obj !== world.player) return;
      const input = world.input;
      if (!input || !p.key || !input.wasPressed(p.key)) return;
      if (st.timer > 0) return;
      const effect = p.effect === 'spawn' || p.effect === 'none' ? p.effect : 'heal';
      const amount = p.amount === undefined ? 20 : Math.max(0, Number(p.amount) || 0);
      let healed = 0;
      if (effect === 'heal' && obj.hp !== undefined && amount > 0) {
        const before = obj.hp;
        obj.hp = Math.min(obj.maxHp, obj.hp + amount);
        healed = obj.hp - before;
      } else if (effect === 'spawn' && p.blueprint && Blueprints.has(p.blueprint)) {
        world.spawn(p.blueprint, obj.x + obj.w / 2, obj.y + obj.h / 2,
          { team: obj.team, angle: obj.angle || 0 });
      }
      const cd = p.cooldown === undefined ? 10 : Math.max(0, Number(p.cooldown) || 0);
      st.timer = cd;
      world.emit('ability', {
        obj: obj, name: p.name === undefined ? 'Способность' : String(p.name),
        key: p.key, effect: effect, amount: amount, healed: healed,
        blueprint: p.blueprint || ''
      });
    }
  });

  // Способности на экране (HUD): слоты способностей игрока (механика ability)
  // с названием, клавишей и перезарядкой.
  // params:
  //   x, y — место на экране (8, 212); slotSize — размер слота (44);
  //   gap — промежуток (6); size — размер текста (10);
  //   readyColor ('#2f6b3a'), waitColor ('#3a2020'), borderColor ('#6fa8dc');
  //   color — цвет текста ('#ffffff'); showKeys — показывать клавишу (true).
  Mechanics.define('abilities', {
    render(obj, p, r, camera, world) {
      if (!camera) return;
      const player = world ? world.player : null;
      if (!player || !Array.isArray(player.mechanics)) return;
      const x = p.x === undefined ? 8 : Number(p.x) || 0;
      const y = p.y === undefined ? 212 : Number(p.y) || 0;
      const size = p.slotSize === undefined ? 44 : Math.max(20, Number(p.slotSize) || 44);
      const gap = p.gap === undefined ? 6 : Math.max(0, Number(p.gap) || 0);
      const fontSize = Number(p.size) > 0 ? Number(p.size) : 10;
      let n = 0;
      for (let i = 0; i < player.mechanics.length; i++) {
        const m = player.mechanics[i];
        const ap = m.params;
        if (!ap || ap.type !== 'ability') continue;
        const st = abilityState(player, ap);
        const bx = x + n * (size + gap);
        n++;
        const ready = st.timer <= 0;
        r.rect(bx - 2, y - 2, size + 4, size + 4, p.borderColor || '#6fa8dc');
        r.rect(bx, y, size, size, ready ? (p.readyColor || '#2f6b3a') : (p.waitColor || '#3a2020'));
        const label = ap.name === undefined ? 'Способность' : String(ap.name);
        if (!ready) {
          const cd = ap.cooldown === undefined ? 10 : Math.max(0, Number(ap.cooldown) || 0);
          const k = cd > 0 ? Math.max(0, Math.min(1, 1 - st.timer / cd)) : 1;
          r.rect(bx, y + size - 4, Math.round(size * k), 4, p.borderColor || '#6fa8dc');
          r.text(String(Math.ceil(st.timer)), bx + size / 2, y + size / 2, {
            font: (fontSize + 6) + 'px monospace',
            color: p.color || '#ffffff',
            align: 'center',
            baseline: 'middle'
          });
        } else if (p.showKeys !== false && ap.key) {
          r.text(String(ap.key).replace(/^Key/, ''), bx + size / 2, y + size / 2, {
            font: (fontSize + 6) + 'px monospace',
            color: p.color || '#ffffff',
            align: 'center',
            baseline: 'middle'
          });
        }
        r.text(label, bx + size / 2, y + size + 4, {
          font: fontSize + 'px monospace',
          color: p.color || '#ffffff',
          align: 'center'
        });
      }
    }
  });

  // Начать следующую волну: в очередь ставится count врагов.
  // false — блюпринт врага не задан или не найден.
  function startWave(obj, p, world) {
    const st = obj.m.waves;
    if (!p.enemy || !Blueprints.has(p.enemy)) return false;
    // Список врагов из плана (бой «Танчиков»), если он задан.
    var plan = world && typeof world.wavePlan === 'function'
      ? world.wavePlan(st.wave + 1, obj, p, world) : null;
    st.list = Array.isArray(plan) && plan.length ? plan.slice() : null;
    st.wave++;
    st.queue = Math.max(1, Math.floor(Number(p.count) || 3));
    st.spawnTimer = 0;
    st.phase = 'spawn';
    world.emit('wave', { obj: obj, wave: st.wave });
    return true;
  }

  // Точка появления врага: случайный объект с механикой spawnpoint (по
  // возможности подальше от игрока); если точек нет — место объекта волн.
  function pickSpawnPoint(obj, world) {
    const points = [];
    for (let i = 0; i < world.objects.length; i++) {
      const o = world.objects[i];
      if (!o.alive || o === obj) continue;
      if (findMechanic(o, 'spawnpoint')) points.push(o);
    }
    if (points.length === 0) return { x: obj.x + obj.w / 2, y: obj.y + obj.h / 2 };
    let list = points;
    const player = world.player;
    if (player) {
      const px = player.x + player.w / 2;
      const py = player.y + player.h / 2;
      const far = points.filter(function (o) {
        const dx = o.x + o.w / 2 - px;
        const dy = o.y + o.h / 2 - py;
        return dx * dx + dy * dy >= 64 * 64;
      });
      if (far.length) list = far;
    }
    const pick = list[Math.floor(Math.random() * list.length)];
    return { x: pick.x + pick.w / 2, y: pick.y + pick.h / 2 };
  }

  // Создать одного врага из очереди волны.
  function spawnWaveEnemy(obj, p, world, typeName) {
    const name = typeName || p.enemy;
    if (!name || !Blueprints.has(name)) return false;
    const pos = pickSpawnPoint(obj, world);
    const enemy = world.spawn(name, pos.x, pos.y);
    obj.m.waves.alive.push(enemy);
    return true;
  }

  // Волны врагов: объект-невидимка (hidden) сам создаёт врагов по очереди.
  // Точки появления — объекты с механикой spawnpoint; если их нет, враги
  // появляются в месте этого объекта.
  // params:
  //   enemy    — имя блюпринта врага (обязательно);
  //   count    — сколько врагов в волне (3);
  //   interval — пауза между врагами в очереди, секунд (0.5);
  //   delay    — задержка между волнами, секунд (3);
  //   show     — показывать счётчик волны на экране (true);
  //   label    — подпись счётчика ('Волна');
  //   x, y     — место счётчика на экране (8, 48);
  //   size     — размер текста (16);
  //   color    — цвет текста ('#ffffff').
  // События: 'wave' { obj, wave } — волна началась;
  //           'waveclear' { obj, wave } — все враги волны уничтожены.
  Mechanics.define('waves', {
    init(obj, p) {
      obj.hidden = true;
      obj.m.waves = { wave: 0, queue: 0, list: null, timer: 0, spawnTimer: 0, alive: [], phase: 'start' };
    },
    update(obj, p, dt, world) {
      const st = obj.m.waves;
      // Убираем из списка живых исчезнувших врагов.
      if (st.alive.length) {
        st.alive = st.alive.filter(function (o) { return o && o.alive; });
      }
      if (st.phase === 'start') {
        startWave(obj, p, world);
        return;
      }
      if (st.phase === 'spawn') {
        st.spawnTimer -= dt;
        const interval = p.interval === undefined ? 0.5 : Math.max(0, Number(p.interval) || 0);
        if (st.list) {
          // Волна из плана: враги по одному из списка.
          while (st.list.length > 0 && st.spawnTimer <= 0) {
            const typeName = st.list.shift();
            if (!spawnWaveEnemy(obj, p, world, typeName)) continue;
            st.spawnTimer += interval;
          }
          if (st.list.length <= 0) st.phase = 'fight';
          return;
        }
        while (st.queue > 0 && st.spawnTimer <= 0) {
          if (!spawnWaveEnemy(obj, p, world)) { st.queue = 0; break; }
          st.queue--;
          st.spawnTimer += interval;
        }
        if (st.queue <= 0) st.phase = 'fight';
        return;
      }
      if (st.phase === 'fight') {
        if (st.alive.length === 0) {
          world.emit('waveclear', { obj: obj, wave: st.wave });
          st.phase = 'wait';
          st.timer = p.delay === undefined ? 3 : Math.max(0, Number(p.delay) || 0);
        }
        return;
      }
      if (st.phase === 'wait') {
        st.timer -= dt;
        if (st.timer <= 0) startWave(obj, p, world);
      }
    },
    render(obj, p, r, camera) {
      if (!camera || p.show === false) return;
      const st = obj.m.waves;
      if (!st || st.wave <= 0) return;
      const label = p.label === undefined ? 'Волна' : String(p.label);
      const size = Number(p.size) > 0 ? Number(p.size) : 16;
      r.text(label + ': ' + st.wave, p.x === undefined ? 8 : Number(p.x) || 0,
        p.y === undefined ? 48 : Number(p.y) || 0, {
          font: size + 'px monospace',
          color: p.color || '#ffffff'
        });
    }
  });

  // Точка появления врагов для механики waves. В игре не рисуется (hidden),
  // в предпросмотре конструктора видна.
  Mechanics.define('spawnpoint', {
    init(obj) {
      obj.hidden = true;
    }
  });

  // Дверь: не пропускает игрока и пули, пока закрыта.
  // params:
  //   open  — когда открыть: 'score' (набрать очки), 'pickups' (все предметы
  //           собраны), 'time' (через время);
  //   score — сколько очков нужно (10);
  //   after — через сколько секунд открыть (5);
  //   sound — имя звука для события 'door' (по умолчанию 'door').
  // У закрытой двери obj.solid = true, у открытой obj.hidden = true.
  // При открытии посылается событие 'door'.
  Mechanics.define('door', {
    init(obj, p) {
      obj.solid = true;
      obj.hidden = false;
      obj.m.door = { open: false, time: 0 };
    },
    update(obj, p, dt, world) {
      const st = obj.m.door;
      if (st.open) return;
      const mode = p.open || 'score';
      let openNow = false;
      if (mode === 'time') {
        st.time += dt;
        const after = p.after === undefined ? 5 : Number(p.after);
        if (st.time >= after) openNow = true;
      } else if (mode === 'pickups') {
        // Открыть, когда на карте не осталось предметов с механикой pickup.
        let left = 0;
        for (let i = 0; i < world.objects.length; i++) {
          const o = world.objects[i];
          if (!o.alive || o === obj) continue;
          for (let j = 0; j < o.mechanics.length; j++) {
            if (o.mechanics[j].params && o.mechanics[j].params.type === 'pickup') {
              left++;
              break;
            }
          }
        }
        if (left === 0) openNow = true;
      } else {
        const need = p.score === undefined ? 10 : Number(p.score);
        if (world.score >= need) openNow = true;
      }
      if (openNow) {
        st.open = true;
        obj.solid = false;
        obj.hidden = true;
        world.emit('door', { obj: obj });
      }
    }
  });

  // Портал: игрок касается объекта — переход на другую карту.
  // params:
  //   map    — имя (id) карты, куда вести (обязательно);
  //   once   — сработать один раз (true);
  //   hidden — скрыть объект в игре (false).
  // Событие: 'goto' { obj, map, player } — сцена меняет карту.
  Mechanics.define('portal', {
    init(obj, p) {
      if (p.hidden) obj.hidden = true;
      obj.m.portal = { done: false };
    },
    update(obj, p, dt, world) {
      const st = obj.m.portal;
      if (st.done) return;
      const player = world.player;
      if (!player || !player.alive) return;
      if (!boxesOverlap(obj, player)) return;
      const target = p.map === undefined ? '' : String(p.map);
      if (!target) return;
      if (p.once !== false) st.done = true;
      world.emit('goto', { obj: obj, map: target, player: player });
    }
  });

  // Сработать триггеру: выполнить действие и сообщить сцене.
  function fireTrigger(obj, p, world) {
    const st = obj.m.trigger;
    if (!st || st.done) return;
    if (p.once !== false) st.done = true;
    const action = p.action || 'message';
    const player = world.player;
    const text = p.text === undefined ? '' : String(p.text);
    const score = Number(p.score) || 0;
    const heal = Number(p.heal) || 0;
    const map = p.map === undefined ? '' : String(p.map);
    const stat = p.stat === undefined ? '' : String(p.stat);
    const points = Math.max(0, Math.floor(Number(p.points) || 0));
    let level = 0;
    if (action === 'spawn') {
      if (p.blueprint && Blueprints.has(p.blueprint)) {
        world.spawn(p.blueprint, obj.x + obj.w / 2, obj.y + obj.h / 2);
      }
    } else if (action === 'score') {
      world.score += score;
    } else if (action === 'heal' && heal > 0 && player && player.hp !== undefined) {
      player.hp = Math.min(player.maxHp, player.hp + heal);
    } else if (action === 'upgrade' && stat) {
      level = world.upgrade(stat, 1);
    }
    world.emit('trigger', {
      obj: obj, action: action, map: map, text: text,
      score: score, heal: heal, player: player, stat: stat, level: level,
      points: points
    });
    if (action === 'map' && map) {
      world.emit('goto', { obj: obj, map: map, player: player });
    }
  }

  // Триггер «событие → действие».
  // params:
  //   event     — событие: 'touch' (игрок коснулся), 'time' (прошло время),
  //               'destroyed' (объект уничтожен), 'enemyKilled' (убит враг),
  //               'pickup' (собран предмет), 'waveclear' (волна очищена),
  //               'shoot' (игрок выстрелил);
  //   once      — сработать один раз (true);
  //   after     — через сколько секунд (для event 'time', 5);
  //   hidden    — скрыть объект в игре (false);
  //   action    — действие: 'map' (перейти на карту), 'spawn' (создать
  //               объект), 'score' (дать очки), 'heal' (вылечить), 'upgrade'
  //               (повысить характеристику stat), 'points' (дать очки
  //               прокачки в гараж), 'message' (показать текст),
  //               'win' (победа), 'lose' (поражение);
  //   map       — карта для action 'map';
  //   blueprint — блюпринт для action 'spawn';
  //   stat      — id характеристики для action 'upgrade';
  //   points    — сколько очков прокачки дать (для action 'points', решает игра);
  //   score, heal, text — числа и текст для действий.
  // Событие мира: 'trigger' { obj, action, map, text, score, heal, player, stat, level, points }.
  // Действие 'upgrade' повышает уровень на 1 и посылает событие 'levelup'.
  Mechanics.define('trigger', {
    init(obj, p, world) {
      if (p.hidden) obj.hidden = true;
      obj.m.trigger = { done: false, time: 0, touching: false };
      const event = p.event || 'touch';
      if (!world || typeof world.watch !== 'function') return;
      if (event === 'destroyed') {
        world.watch('destroyed', function (data) {
          if (data && data.obj === obj) fireTrigger(obj, p, world);
        });
      } else if (event === 'enemyKilled') {
        world.watch('destroyed', function (data) {
          if (!data || !data.obj || data.obj === obj) return;
          if (data.obj.hp === undefined) return;
          if (!data.obj.team) return;
          const player = world.player;
          if (player && player.team && data.obj.team === player.team) return;
          fireTrigger(obj, p, world);
        });
      } else if (event === 'pickup' || event === 'waveclear' || event === 'shoot') {
        world.watch(event, function (data) {
          if (event === 'shoot' && world.player && data && data.obj !== world.player) return;
          fireTrigger(obj, p, world);
        });
      }
    },
    update(obj, p, dt, world) {
      const st = obj.m.trigger;
      if (!st || st.done) return;
      const event = p.event || 'touch';
      if (event === 'touch') {
        const player = world.player;
        const touching = !!(player && player.alive && boxesOverlap(obj, player));
        if (touching && !st.touching) fireTrigger(obj, p, world);
        st.touching = touching;
      } else if (event === 'time') {
        st.time += dt;
        const after = p.after === undefined ? 5 : Math.max(0.1, Number(p.after) || 0);
        if (st.time >= after) {
          st.time = 0;
          fireTrigger(obj, p, world);
        }
      }
    }
  });

  Shmel.Blueprints = Blueprints;
  Shmel.Mechanics = Mechanics;
  Shmel.Stats = Stats;
  Shmel.World = World;
})();

