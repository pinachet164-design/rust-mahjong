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
//
// Механика — объект с необязательными функциями:
//   init(obj, params, world)                     — при создании объекта;
//   update(obj, params, dt, world)               — каждый шаг логики;
//   render(obj, params, renderer, camera, world) — при рисовании.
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

    // Взять блюпринт по имени (или null).
    get(name) {
      return this.list[name] || null;
    },

    has(name) {
      return !!this.list[name];
    },

    // Имена всех блюпринтов.
    names() {
      return Object.keys(this.list);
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

  // --- Мир объектов ---

  class World {
    // options:
    //   map      — TileMap для стен и столкновений (необязательно);
    //   input    — Input (нужен механике player);
    //   joystick — Joystick (необязательно, для player);
    //   onEvent  — функция(name, data, world) для событий:
    //              'shoot', 'damage', 'destroyed', 'pickup'.
    constructor(options) {
      const o = options || {};
      this.map = o.map || null;
      this.input = o.input || null;
      this.joystick = o.joystick || null;
      this.onEvent = o.onEvent || null;

      this.objects = [];       // объекты мира (исчезнувшие убираются в конце шага)
      this.player = null;      // объект с механикой player (ставит она сама)
      this.score = 0;          // очки (прибавляет механика pickup)
      this.fireDown = false;   // нажат ли огонь (ставит сцена перед update)
      this._nextId = 1;
    }

    // Создать объект по блюпринту type в точке (cx, cy) — это центр объекта.
    // overrides — поля, которые заменяют поля блюпринта у этого объекта
    // (например, { team: 'player', angle: 1.5, damage: 25 }).
    spawn(type, cx, cy, overrides) {
      const bp = Blueprints.get(type);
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
        alive: true,
        m: {},                 // состояние механик объекта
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
      this.emit('destroyed', { obj: obj });
    }

    // Нанести урон объекту с механикой health.
    damage(target, amount, source) {
      if (!target || !target.alive || target.hp === undefined) return;
      target.hp -= amount;
      this.emit('damage', { target: target, amount: amount, source: source || null });
      if (target.hp <= 0) {
        target.hp = 0;
        this.remove(target);
      }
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

    // Сообщить сцене о событии.
    emit(name, data) {
      if (typeof this.onEvent === 'function') this.onEvent(name, data, this);
    }

    // Шаг логики: обновить механики всех объектов и убрать исчезнувшие.
    update(dt) {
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
        if (sx + obj.w < 0 || sy + obj.h < 0 || sx > renderer.width || sy > renderer.height) continue;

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

        for (let j = 0; j < obj.mechanics.length; j++) {
          const m = obj.mechanics[j];
          if (typeof m.def.render === 'function') {
            m.def.render(obj, m.params, renderer, camera, this);
          }
        }
      }
    }
  }

  // --- Готовые механики ---

  // Здоровье объекта и полоска над ним.
  // params: max — запас здоровья (10); sound — имя звука для события
  // 'destroyed' (необязательно, читает страница игры).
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
      if (world.map) {
        world.map.moveBox(obj, dx * speed * dt, dy * speed * dt);
      } else {
        obj.x += dx * speed * dt;
        obj.y += dy * speed * dt;
      }
      // Смотрит туда, куда едет. Механика shoot может повернуть к цели.
      if (Math.abs(dx) > 0.01 || Math.abs(dy) > 0.01) {
        obj.angle = Math.atan2(dy, dx);
      }
    }
  });

  // Стрельба пулями.
  // params:
  //   bullet   — имя блюпринта пули (обязательно);
  //   cooldown — пауза между выстрелами, секунд (0.6);
  //   range    — дальность прицеливания и автострельбы (240);
  //   damage   — урон пули; если не указан, берётся из блюпринта пули;
  //   auto     — true: стреляет сама, когда цель в range (для врагов);
  //              false: стреляет, когда world.fireDown (для игрока);
  //   aim      — поворачивать объект к цели (true);
  //   sound    — имя звука для события 'shoot' (необязательно).
  Mechanics.define('shoot', {
    init(obj, p) {
      obj.m.shoot = { cooldown: 0 };
    },
    update(obj, p, dt, world) {
      const st = obj.m.shoot;
      if (st.cooldown > 0) st.cooldown -= dt;

      const range = p.range === undefined ? 240 : p.range;
      const target = world.findTarget(obj, range);
      if (target && p.aim !== false) {
        const dx = target.x + target.w / 2 - (obj.x + obj.w / 2);
        const dy = target.y + target.h / 2 - (obj.y + obj.h / 2);
        obj.angle = Math.atan2(dy, dx);
      }

      const wantFire = p.auto ? !!target : !!world.fireDown;
      if (!wantFire || st.cooldown > 0) return;

      st.cooldown = p.cooldown === undefined ? 0.6 : p.cooldown;
      const off = Math.max(obj.w, obj.h) / 2 + 4;
      const cx = obj.x + obj.w / 2 + Math.cos(obj.angle) * off;
      const cy = obj.y + obj.h / 2 + Math.sin(obj.angle) * off;
      const overrides = { team: obj.team, angle: obj.angle };
      if (p.damage !== undefined) overrides.damage = p.damage;
      world.spawn(p.bullet, cx, cy, overrides);
      world.emit('shoot', { obj: obj });
    }
  });

  // Полёт пули: стены её останавливают, объекты другой команды получают урон.
  // params:
  //   speed    — скорость полёта, пикселей в секунду (240);
  //   damage   — урон при попадании (10), если не передан из shoot;
  //   lifetime — сколько секунд живёт пуля (2).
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

      for (let s = 0; s < steps; s++) {
        obj.x += st.vx * dt / steps;
        obj.y += st.vy * dt / steps;

        const cx = obj.x + obj.w / 2;
        const cy = obj.y + obj.h / 2;
        if (world.map && world.map.isSolidAt(cx, cy)) {
          world.remove(obj);
          return;
        }

        for (let i = 0; i < world.objects.length; i++) {
          const other = world.objects[i];
          if (!other.alive || other === obj) continue;
          if (other.hp === undefined) continue;
          if (!other.team || !obj.team || other.team === obj.team) continue;
          if (boxesOverlap(obj, other)) {
            world.damage(other, dmg, obj);
            world.remove(obj);
            return;
          }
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
        if (world.map) world.map.moveBox(obj, 0, step);
        else obj.y += step;
        obj.angle = st.dir > 0 ? Math.PI / 2 : -Math.PI / 2;
      } else {
        if (world.map) world.map.moveBox(obj, step, 0);
        else obj.x += step;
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

  Shmel.Blueprints = Blueprints;
  Shmel.Mechanics = Mechanics;
  Shmel.World = World;
})();
