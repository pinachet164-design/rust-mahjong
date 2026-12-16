// Виртуальный джойстик «Шмель» для касаний пальцем (Android и другие сенсорные экраны).
// Своих обработчиков событий у джойстика нет: он читает указатели из Input,
// которые туда кладут обработчики касаний.
// Первый палец, коснувшийся своей зоны (по умолчанию левая половина экрана),
// становится джойстиком: основание появляется под пальцем, поэтому целиться не нужно.
// Пока палец не касается экрана, в углу зоны видно полупрозрачное основание-подсказку.
(function () {
  'use strict';

  const Shmel = window.Shmel || (window.Shmel = {});

  class Joystick {
    // options (все необязательные):
    //   radius     — радиус основания в точках игры (44);
    //   knobRadius — радиус кружка, который ходит за пальцем (20);
    //   margin     — отступ основания-подсказки от края (28);
    //   deadZone   — мёртвая зона от 0 до 1: мелкое дрожание пальца не двигает (0.15);
    //   zone       — где ловить палец: 'left' (левая половина), 'right', 'any';
    //   showIdle   — показывать основание-подсказку, когда палец не касается (true);
    //   ringColor, baseColor, knobColor — цвета кругов.
    constructor(input, options) {
      const o = options || {};
      this.input = input;
      this.radius = o.radius || 44;
      this.knobRadius = o.knobRadius || 20;
      this.margin = o.margin === undefined ? 28 : o.margin;
      this.deadZone = o.deadZone === undefined ? 0.15 : o.deadZone;
      this.zone = o.zone || 'left';
      this.showIdle = o.showIdle !== false;

      this.ringColor = o.ringColor || 'rgba(255, 255, 255, 0.22)';
      this.baseColor = o.baseColor || 'rgba(255, 255, 255, 0.10)';
      this.knobColor = o.knobColor || 'rgba(255, 255, 255, 0.45)';

      this.active = false;     // палец сейчас управляет джойстиком
      this.pointerId = null;   // имя указателя в input.pointers
      this.x = 0;              // наклон по горизонтали, от -1 до 1
      this.y = 0;              // наклон по вертикали, от -1 до 1
      this.baseX = 0;
      this.baseY = 0;
      this.knobX = 0;
      this.knobY = 0;
    }

    // Вызывать каждый шаг логики до чтения x и y.
    update() {
      const pointers = this.input.pointers;

      if (this.active) {
        const p = pointers[this.pointerId];
        // Палец отпущен — джойстик возвращается в покой.
        if (!p || !p.down) {
          this._release();
          return;
        }
        this._moveKnob(p.x, p.y);
        return;
      }

      // Ищем новый палец в своей зоне. Мышь джойстик не трогает.
      for (const id in pointers) {
        if (id === 'mouse') continue;
        const p = pointers[id];
        if (p.down && this._inZone(p)) {
          this.active = true;
          this.pointerId = id;
          this.baseX = p.x;
          this.baseY = p.y;
          this.knobX = p.x;
          this.knobY = p.y;
          this.x = 0;
          this.y = 0;
          return;
        }
      }
    }

    // Отпустить джойстик (например, при переключении сцены).
    reset() {
      this._release();
    }

    _release() {
      this.active = false;
      this.pointerId = null;
      this.x = 0;
      this.y = 0;
    }

    _inZone(p) {
      const w = this.input.renderer.width;
      if (this.zone === 'any') return true;
      if (this.zone === 'right') return p.x >= w / 2;
      return p.x < w / 2;
    }

    _moveKnob(px, py) {
      const dx = px - this.baseX;
      const dy = py - this.baseY;
      const len = Math.sqrt(dx * dx + dy * dy);

      // Кружок не выходит за пределы основания.
      let kx = dx;
      let ky = dy;
      if (len > this.radius) {
        kx = dx / len * this.radius;
        ky = dy / len * this.radius;
      }
      this.knobX = this.baseX + kx;
      this.knobY = this.baseY + ky;

      // Сила наклона от 0 до 1. В мёртвой зоне — ноль.
      const mag = Math.min(1, len / this.radius);
      if (len === 0 || mag <= this.deadZone) {
        this.x = 0;
        this.y = 0;
        return;
      }
      // За мёртвой зоной сила плавно растёт от 0 до 1.
      const strength = (mag - this.deadZone) / (1 - this.deadZone);
      this.x = (dx / len) * strength;
      this.y = (dy / len) * strength;
    }

    // Нарисовать джойстик (вызывать в конце render сцены).
    render(renderer) {
      let bx, by, kx, ky;
      if (this.active) {
        bx = this.baseX;
        by = this.baseY;
        kx = this.knobX;
        ky = this.knobY;
      } else if (this.showIdle) {
        const c = this._idleCenter(renderer);
        bx = kx = c.x;
        by = ky = c.y;
      } else {
        return;
      }
      renderer.circle(bx, by, this.radius, this.ringColor);
      renderer.circle(bx, by, this.radius - 2, this.baseColor);
      renderer.circle(kx, ky, this.knobRadius, this.knobColor);
    }

    // Где показывать основание-подсказку, когда палец не касается экрана.
    _idleCenter(renderer) {
      const x = this.zone === 'right'
        ? renderer.width - this.margin - this.radius
        : this.margin + this.radius;
      return { x: x, y: renderer.height - this.margin - this.radius };
    }
  }

  Shmel.Joystick = Joystick;
})();
