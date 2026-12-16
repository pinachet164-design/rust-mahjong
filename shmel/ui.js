// Экранные кнопки и меню «Шмель».
// Button — прямоугольная кнопка с надписью на холсте. Нажимается мышью и пальцем.
// Menu   — вертикальный список кнопок (и, при желании, затемнение фона под ним).
// Кнопки читают указатели из Input (input.pointers): нажатие засчитывается,
// если оно началось на кнопке и отпущено на ней же. Кнопка занимает указатель
// до отпускания, поэтому второй палец может нажимать другую кнопку.
// Под джойстик отведена левая половина экрана, кнопки ставьте в правой.
(function () {
  'use strict';

  const Shmel = window.Shmel || (window.Shmel = {});

  // --- Кнопка ---

  class Button {
    // options:
    //   x, y, w, h — место и размер в точках игры;
    //   text       — надпись;
    //   onClick    — функция(button), вызывается по нажатию;
    //   font       — шрифт надписи ('20px monospace');
    //   color, hoverColor, pressedColor, borderColor, textColor — цвета;
    //   disabledColor, disabledBorderColor, disabledTextColor — цвета, когда кнопка выключена;
    //   visible    — показывать ли кнопку (true);
    //   enabled    — можно ли на неё нажимать (true).
    constructor(options) {
      const o = options || {};
      this.x = o.x || 0;
      this.y = o.y || 0;
      this.w = o.w || 120;
      this.h = o.h || 40;
      this.text = o.text === undefined ? '' : String(o.text);
      this.onClick = o.onClick || null;

      this.font = o.font || '20px monospace';
      this.color = o.color || '#2b4a6f';
      this.hoverColor = o.hoverColor || '#375e8a';
      this.pressedColor = o.pressedColor || '#1d334f';
      this.borderColor = o.borderColor || '#6fa8dc';
      this.textColor = o.textColor || '#ffffff';
      this.disabledColor = o.disabledColor || '#2a2f38';
      this.disabledBorderColor = o.disabledBorderColor || '#4a515c';
      this.disabledTextColor = o.disabledTextColor || '#8a93a0';

      this.visible = o.visible !== false;
      this.enabled = o.enabled !== false;
      this.hover = false;        // мышь над кнопкой (только для мыши)

      this._pointerId = null;    // указатель, который сейчас нажал на кнопку
    }

    // Поменять надпись (например, «Звук: вкл» / «Звук: выкл»).
    setText(text) {
      this.text = String(text);
      return this;
    }

    // Точка (x, y) внутри кнопки.
    contains(x, y) {
      return x >= this.x && x <= this.x + this.w && y >= this.y && y <= this.y + this.h;
    }

    // Кнопка нажата прямо сейчас (палец или мышь на ней).
    isPressed() {
      return this._pointerId !== null;
    }

    // Снять нажатие без вызова onClick.
    reset() {
      this._pointerId = null;
    }

    // Обновить состояние кнопки за кадр. Возвращает true, если кнопку нажали.
    // Нажатие и отпускание в одном кадре тоже считаются нажатием.
    update(input) {
      const pointers = input.pointers;
      const m = input.mouse;
      this.hover = !!(this.visible && this.enabled && m && m.inside && this.contains(m.x, m.y));

      if (!this.visible || !this.enabled) {
        this._pointerId = null;
        return false;
      }

      // Начало нажатия: запоминаем указатель, который попал на кнопку.
      if (this._pointerId === null) {
        for (const id in pointers) {
          const p = pointers[id];
          if (p.justDown && this.contains(p.x, p.y)) {
            p.justDown = false; // нажатие занято этой кнопкой
            this._pointerId = id;
            break;
          }
        }
      }

      if (this._pointerId !== null) {
        const p = pointers[this._pointerId];
        if (!p || (!p.down && !p.justUp)) {
          // Указатель пропал без отпускания (например, окно потеряло фокус).
          this._pointerId = null;
        } else if (p.justUp) {
          p.justUp = false;
          const inside = this.contains(p.x, p.y);
          this._pointerId = null;
          if (inside) {
            if (typeof this.onClick === 'function') this.onClick(this);
            return true;
          }
        }
      }
      return false;
    }

    // Нарисовать кнопку: рамка, фон, надпись по центру.
    render(renderer) {
      if (!this.visible) return;
      const enabled = this.enabled;
      let fill;
      if (!enabled) fill = this.disabledColor;
      else if (this._pointerId !== null) fill = this.pressedColor;
      else if (this.hover) fill = this.hoverColor;
      else fill = this.color;

      renderer.rect(this.x - 2, this.y - 2, this.w + 4, this.h + 4,
        enabled ? this.borderColor : this.disabledBorderColor);
      renderer.rect(this.x, this.y, this.w, this.h, fill);
      if (this.text) {
        renderer.text(this.text, this.x + this.w / 2, this.y + this.h / 2, {
          font: this.font,
          color: enabled ? this.textColor : this.disabledTextColor,
          align: 'center',
          baseline: 'middle'
        });
      }
    }
  }

  // --- Ползунок ---

  // Ползунок с подписью и числом процентов. Меняет значение мышью и пальцем:
  // нажатие в любом месте ползунка сразу ставит новое значение, затем
  // указатель можно вести вдоль ползунка. Как и кнопка, ползунок занимает
  // указатель до отпускания.
  class Slider {
    // options:
    //   x, y, w, h — место и размер в точках игры;
    //   text       — подпись ('Громкость');
    //   value      — значение от 0 до 1;
    //   onChange   — функция(value), вызывается при изменении;
    //   font, color, borderColor, trackColor, fillColor, knobColor, textColor — вид;
    //   visible, enabled — показывать ли и можно ли двигать.
    constructor(options) {
      const o = options || {};
      this.x = o.x || 0;
      this.y = o.y || 0;
      this.w = o.w || 260;
      this.h = o.h || 44;
      this.text = o.text === undefined ? '' : String(o.text);
      this.value = Slider.clamp(o.value === undefined ? 0 : o.value);
      this.onChange = o.onChange || null;

      this.font = o.font || '13px monospace';
      this.color = o.color || '#2b4a6f';
      this.borderColor = o.borderColor || '#6fa8dc';
      this.trackColor = o.trackColor || '#1d334f';
      this.fillColor = o.fillColor || '#6fa8dc';
      this.knobColor = o.knobColor || '#ffffff';
      this.textColor = o.textColor || '#ffffff';

      this.visible = o.visible !== false;
      this.enabled = o.enabled !== false;
      this.hover = false;        // мышь над ползунком
      this._pointerId = null;    // указатель, который сейчас двигает ползунок
    }

    static clamp(v) {
      const n = Number(v);
      if (!isFinite(n)) return 0;
      return Math.max(0, Math.min(1, n));
    }

    // Поменять подпись.
    setText(text) {
      this.text = String(text);
      return this;
    }

    // Поставить значение без вызова onChange.
    setValue(value) {
      this.value = Slider.clamp(value);
      return this;
    }

    // Надпись: «Громкость: 70%».
    label() {
      const percent = Math.round(this.value * 100);
      return (this.text ? this.text + ': ' : '') + percent + '%';
    }

    // Точка (x, y) внутри ползунка.
    contains(x, y) {
      return x >= this.x && x <= this.x + this.w && y >= this.y && y <= this.y + this.h;
    }

    // Ползунок двигают прямо сейчас.
    isPressed() {
      return this._pointerId !== null;
    }

    // Снять нажатие без вызова onChange.
    reset() {
      this._pointerId = null;
      return this;
    }

    _knobRadius() {
      return Math.max(6, Math.min(9, Math.floor(this.h / 5)));
    }

    // Края шкалы с отступом под кружок.
    _track() {
      const pad = this._knobRadius() + 2;
      const left = this.x + pad;
      const width = Math.max(1, this.w - pad * 2);
      const r = this._knobRadius();
      const cy = this.y + this.h - r - (this.h >= 40 ? 4 : 3);
      return { left: left, width: width, cy: cy, r: r };
    }

    // Обновить состояние ползунка за кадр. Возвращает false (это не кнопка).
    update(input) {
      const m = input.mouse;
      this.hover = !!(this.visible && this.enabled && m && m.inside && this.contains(m.x, m.y));
      if (!this.visible || !this.enabled) {
        this._pointerId = null;
        return false;
      }
      const pointers = input.pointers;
      if (this._pointerId === null) {
        for (const id in pointers) {
          const p = pointers[id];
          if (p.justDown && this.contains(p.x, p.y)) {
            p.justDown = false; // нажатие занято ползунком
            this._pointerId = id;
            this._setFromX(p.x);
            break;
          }
        }
      }
      if (this._pointerId !== null) {
        const p = pointers[this._pointerId];
        if (!p || (!p.down && !p.justUp)) {
          // Указатель пропал без отпускания (например, окно потеряло фокус).
          this._pointerId = null;
        } else {
          this._setFromX(p.x);
          if (p.justUp) {
            p.justUp = false;
            this._pointerId = null;
          }
        }
      }
      return false;
    }

    _setFromX(px) {
      const t = this._track();
      const v = Math.round(Slider.clamp((px - t.left) / t.width) * 100) / 100;
      if (v === this.value) return;
      this.value = v;
      if (typeof this.onChange === 'function') this.onChange(v);
    }

    // Нарисовать подложку, подпись, шкалу и кружок.
    render(renderer) {
      if (!this.visible) return;
      renderer.rect(this.x - 2, this.y - 2, this.w + 4, this.h + 4, this.borderColor);
      renderer.rect(this.x, this.y, this.w, this.h, this.color);

      const t = this._track();
      const labelTop = this.y + (this.h >= 40 ? 4 : 2);
      renderer.text(this.label(), this.x + this.w / 2, labelTop, {
        font: this.font,
        color: this.textColor,
        align: 'center',
        baseline: 'top'
      });

      const trackH = 6;
      renderer.rect(t.left, t.cy - trackH / 2, t.width, trackH, this.trackColor);
      const knobX = t.left + this.value * t.width;
      renderer.rect(t.left, t.cy - trackH / 2, knobX - t.left, trackH, this.fillColor);
      renderer.circle(knobX, t.cy, t.r, this.borderColor);
      renderer.circle(knobX, t.cy, Math.max(2, t.r - 2), this.knobColor);
    }
  }

  // --- Меню ---

  class Menu {
    // options:
    //   items    — массив кнопок: { text, onClick, ... } или готовые Button;
    //   x, y     — левый верхний угол первой кнопки;
    //   w, h     — размер кнопки (260 x 44);
    //   gap      — промежуток между кнопками (12);
    //   button   — общие настройки кнопок (шрифт, цвета);
    //   backdrop — цвет затемнения всего экрана под меню (null — без него).
    constructor(options) {
      const o = options || {};
      this.buttons = [];
      this.visible = true;
      this.backdrop = o.backdrop || null;

      const w = o.w || 260;
      const h = o.h || 44;
      const gap = o.gap === undefined ? 12 : o.gap;
      const x = o.x === undefined ? 0 : o.x;
      const y = o.y === undefined ? 0 : o.y;
      const common = o.button || {};
      const items = o.items || [];

      let row = 0;
      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        if (item instanceof Button) {
          this.buttons.push(item);
          row++;
          continue;
        }
        const opts = {};
        for (const k in common) opts[k] = common[k];
        for (const k in item) opts[k] = item[k];
        if (opts.x === undefined) opts.x = x;
        if (opts.y === undefined) opts.y = y + row * (h + gap);
        if (opts.w === undefined) opts.w = w;
        if (opts.h === undefined) opts.h = h;
        this.buttons.push(new Button(opts));
        row++;
      }
    }

    // Добавить кнопку в конец меню.
    addButton(item) {
      this.buttons.push(item instanceof Button ? item : new Button(item));
      return this;
    }

    // Обновить все кнопки. Возвращает нажатую кнопку или null.
    update(input) {
      if (!this.visible) return null;
      let clicked = null;
      for (let i = 0; i < this.buttons.length; i++) {
        if (this.buttons[i].update(input)) clicked = this.buttons[i];
      }
      return clicked;
    }

    // Нарисовать затемнение (если задано) и все кнопки.
    render(renderer) {
      if (!this.visible) return;
      if (this.backdrop) {
        renderer.rect(0, 0, renderer.width, renderer.height, this.backdrop);
      }
      for (let i = 0; i < this.buttons.length; i++) {
        this.buttons[i].render(renderer);
      }
    }

    show() {
      this.visible = true;
      return this;
    }

    // Скрыть меню и снять все нажатия.
    hide() {
      this.visible = false;
      for (let i = 0; i < this.buttons.length; i++) this.buttons[i].reset();
      return this;
    }
  }

  Shmel.Button = Button;
  Shmel.Slider = Slider;
  Shmel.Menu = Menu;
})();
