// Меню «Шмель»: меню из описания в проекте игры.
// Описание — объект меню по имени: { main: {...}, pause: {...}, ... }.
// У меню: title, heading, background, image, headingColor, headingSize, buttons.
// У кнопки: text, action, target, x, y, w, h, color, textColor, fontSize.
// Действия: start, resume, restart, open, back, sound.
// open и back Menus выполняет сам; остальные передаются в onAction(action, button, menuId).
// options.getText(action, text) может вернуть новую надпись кнопки (например,
// «Звук: вкл» / «Звук: выкл»); null — оставить текст из описания.
(function () {
  'use strict';

  const Shmel = window.Shmel || (window.Shmel = {});

  const HEADING_Y = 92;   // y центра заголовка меню
  const SCORE_Y = 146;    // y строки «Очки: ...» в окнах победы и поражения

  // Осветлить (amount > 0) или затемнить (amount < 0) цвет #rrggbb.
  // Для других форматов цвета возвращает null.
  function shade(color, amount) {
    const m = /^#([0-9a-f]{6})$/i.exec(String(color || ''));
    if (!m) return null;
    const n = parseInt(m[1], 16);
    let r = (n >> 16) & 255;
    let g = (n >> 8) & 255;
    let b = n & 255;
    if (amount >= 0) {
      r = Math.round(r + (255 - r) * amount);
      g = Math.round(g + (255 - g) * amount);
      b = Math.round(b + (255 - b) * amount);
    } else {
      r = Math.round(r * (1 + amount));
      g = Math.round(g * (1 + amount));
      b = Math.round(b * (1 + amount));
    }
    return '#' + ((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1);
  }

  // Настройки кнопки для Shmel.Button по описанию из проекта.
  function buttonOptions(b) {
    const color = b.color || '#2b4a6f';
    const fontSize = Number(b.fontSize) > 0 ? Number(b.fontSize) : 20;
    return {
      x: Number(b.x) || 0,
      y: Number(b.y) || 0,
      w: Number(b.w) > 0 ? Number(b.w) : 260,
      h: Number(b.h) > 0 ? Number(b.h) : 44,
      text: b.text === undefined ? '' : String(b.text),
      font: fontSize + 'px monospace',
      color: color,
      hoverColor: shade(color, 0.15) || '#375e8a',
      pressedColor: shade(color, -0.22) || '#1d334f',
      borderColor: shade(color, 0.4) || '#6fa8dc',
      textColor: b.textColor || '#ffffff'
    };
  }

  class Menus {
    // description — project.menus; options.onAction(action, button, menuId);
    // options.getText(action, text) — своя надпись кнопки или null.
    constructor(description, options) {
      const o = options || {};
      this.description = description && typeof description === 'object' ? description : {};
      this.onAction = typeof o.onAction === 'function' ? o.onAction : null;
      this.getText = typeof o.getText === 'function' ? o.getText : null;
      this.current = null;   // имя открытого меню или null
      this.stack = [];       // предыдущие меню (для действия «Назад»)
      this.buttons = [];     // кнопки открытого меню
    }

    has(id) {
      return !!(id && this.description[id] && typeof this.description[id] === 'object');
    }

    get(id) {
      return this.has(id) ? this.description[id] : null;
    }

    // Открыть меню с чистого листа (главное, пауза, победа, поражение).
    show(id) {
      if (!this.has(id)) return false;
      this.current = id;
      this.stack = [];
      this._buildButtons();
      return true;
    }

    // Открыть меню кнопкой: текущее меню запоминается для «Назад».
    open(id) {
      if (!this.has(id)) return false;
      if (this.current) this.stack.push(this.current);
      this.current = id;
      this._buildButtons();
      return true;
    }

    // Закрыть меню совсем.
    close() {
      this.current = null;
      this.stack = [];
      this.buttons = [];
    }

    // Назад: к прошлому меню, иначе к главному, иначе закрыть.
    back() {
      if (!this.current) return;
      if (this.stack.length > 0) {
        this.current = this.stack.pop();
        this._buildButtons();
        return;
      }
      if (this.current !== 'main' && this.has('main')) {
        this.current = 'main';
        this._buildButtons();
        return;
      }
      this.close();
      if (this.onAction) this.onAction('close', null, null);
    }

    _buildButtons() {
      const menu = this.get(this.current);
      this.buttons = [];
      if (!menu || !Array.isArray(menu.buttons)) return;
      for (let i = 0; i < menu.buttons.length; i++) {
        const b = menu.buttons[i];
        if (!b || typeof b !== 'object') continue;
        const btn = new Shmel.Button(buttonOptions(b));
        btn._action = b.action || '';
        btn._target = b.target || '';
        this._applyText(btn);
        this.buttons.push(btn);
      }
    }

    _applyText(btn) {
      if (!this.getText) return;
      const text = this.getText(btn._action, btn.text);
      if (typeof text === 'string') btn.setText(text);
    }

    // Обновить надписи кнопок открытого меню (после переключения звука и т. п.).
    refresh() {
      for (let i = 0; i < this.buttons.length; i++) {
        this._applyText(this.buttons[i]);
      }
    }

    // Обновить кнопки открытого меню. Возвращает нажатую кнопку или null.
    update(input) {
      if (!this.current) return null;
      const list = this.buttons;
      let clicked = null;
      for (let i = 0; i < list.length; i++) {
        const btn = list[i];
        if (!btn.update(input)) continue;
        clicked = btn;
        const action = btn._action;
        const menuId = this.current;
        if (action === 'open') {
          this.open(btn._target);
        } else if (action === 'back') {
          this.back();
        } else if (this.onAction) {
          this.onAction(action, btn, menuId);
        }
        this.refresh();
        break;
      }
      return clicked;
    }

    // Нарисовать фон, заголовок и кнопки открытого меню.
    render(renderer) {
      const menu = this.get(this.current);
      if (!menu) return;
      const w = renderer.width;
      const h = renderer.height;

      const img = menu.image ? Shmel.Assets.get(menu.image) : null;
      if (img) renderer.image(img, 0, 0, w, h);
      if (menu.background) renderer.rect(0, 0, w, h, menu.background);

      if (menu.heading) {
        const size = Number(menu.headingSize) > 0 ? Number(menu.headingSize) : 32;
        renderer.text(menu.heading, w / 2, HEADING_Y, {
          font: size + 'px monospace',
          color: menu.headingColor || '#ffffff',
          align: 'center',
          baseline: 'middle'
        });
      }
      for (let i = 0; i < this.buttons.length; i++) {
        this.buttons[i].render(renderer);
      }
    }
  }

  Menus.HEADING_Y = HEADING_Y;
  Menus.SCORE_Y = SCORE_Y;
  Menus.buttonOptions = buttonOptions;
  Shmel.Menus = Menus;
})();
