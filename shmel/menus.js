// Меню «Шмель»: меню из описания в проекте игры.
// Описание — объект меню по имени: { main: {...}, pause: {...}, ... }.
// У меню: title, heading, background, image, headingColor, headingSize, buttons.
// У кнопки: text, action, target, x, y, w, h, color, textColor, fontSize.
// Действия: start, resume, restart, open, back, sound, volume.
// Кнопка с действием volume рисуется ползунком громкости (0..1).
// open и back Menus выполняет сам; остальные передаются в onAction(action, button, menuId).
// options.getText(action, text) может вернуть новую надпись кнопки (например,
// «Звук: вкл» / «Звук: выкл»); null — оставить текст из описания.
// options.getVolume() и options.onVolume(value) читают и меняют громкость ползунка.
// options.onShow(menuId) вызывается при смене открытого меню (null — меню закрыто).
// options.onClick(button, menuId) вызывается при нажатии кнопки до её действия.
(function () {
  'use strict';

  const Shmel = window.Shmel || (window.Shmel = {});

  const HEADING_Y = 92;   // y центра заголовка меню
  const SCORE_Y = 146;    // y строки «Очки: ...» в окнах победы и поражения
  const BODY_Y = 124;     // первая строка пояснения под заголовком

  // Разбить текст на строки по ширине экрана (переносы \n сохраняются).
  function wrapBody(text, maxChars) {
    const out = [];
    const parts = String(text || '').split('\n');
    for (let i = 0; i < parts.length; i++) {
      const words = parts[i].trim().split(/\s+/);
      let line = '';
      for (let j = 0; j < words.length; j++) {
        const word = words[j];
        if (!word) continue;
        const next = line ? line + ' ' + word : word;
        if (line && next.length > maxChars) {
          out.push(line);
          line = word;
        } else {
          line = next;
        }
      }
      out.push(line);
    }
    return out;
  }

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

  // Настройки ползунка громкости для Shmel.Slider по кнопке из проекта.
  function sliderOptions(b, value) {
    const color = b.color || '#2b4a6f';
    const size = Number(b.fontSize) > 0 ? Math.max(11, Math.min(14, Number(b.fontSize))) : 13;
    return {
      x: Number(b.x) || 0,
      y: Number(b.y) || 0,
      w: Number(b.w) > 0 ? Number(b.w) : 260,
      h: Number(b.h) > 0 ? Number(b.h) : 44,
      text: b.text === undefined ? 'Громкость' : String(b.text),
      value: value === undefined ? 1 : value,
      font: size + 'px monospace',
      color: color,
      borderColor: shade(color, 0.4) || '#6fa8dc',
      trackColor: shade(color, -0.35) || '#1d334f',
      fillColor: shade(color, 0.45) || '#6fa8dc',
      textColor: b.textColor || '#ffffff'
    };
  }

  // Добавить ползунок громкости в главное меню и в паузу, если его там нет.
  // Нужно старым играм, собранным до появления ползунка. Меняет описание меню;
  // возвращает true, если что-то добавилось. Раскладка кнопок должна быть
  // стандартной (x 190, ширина 260), иначе меню не трогаем.
  function ensureVolume(description) {
    if (!description || typeof description !== 'object') return false;
    let changed = false;
    const ids = ['main', 'pause'];
    for (let k = 0; k < ids.length; k++) {
      const menu = description[ids[k]];
      if (!menu || !Array.isArray(menu.buttons)) continue;
      let has = false;
      for (let i = 0; i < menu.buttons.length; i++) {
        if (menu.buttons[i] && menu.buttons[i].action === 'volume') has = true;
      }
      if (has) continue;

      let standard = true;
      let maxBottom = 0;
      for (let i = 0; i < menu.buttons.length; i++) {
        const b = menu.buttons[i];
        if (!b || Number(b.x) !== 190 || Number(b.w) !== 260) {
          standard = false;
          break;
        }
        const bottom = Number(b.y) + Number(b.h);
        if (bottom > 360) {
          standard = false;
          break;
        }
        if (bottom > maxBottom) maxBottom = bottom;
      }
      if (!standard) continue;

      const slider = {
        text: 'Громкость', action: 'volume', x: 190, y: 0, w: 260, h: 44,
        color: '#2b4a6f', textColor: '#ffffff', fontSize: 14
      };
      if (maxBottom + 8 + 44 <= 354) {
        slider.y = menu.buttons.length ? maxBottom + 8 : 200;
      } else {
        // Тесно: выравниваем все кнопки и ползунок одним столбцом.
        const total = menu.buttons.length + 1;
        const gap = 6;
        const top = 118;
        const bottom = 350;
        const h = Math.max(28, Math.min(40, Math.floor((bottom - top - (total - 1) * gap) / total)));
        const step = h + gap;
        for (let i = 0; i < menu.buttons.length; i++) {
          const b = menu.buttons[i];
          b.x = 190;
          b.y = top + i * step;
          b.w = 260;
          b.h = h;
        }
        slider.y = top + menu.buttons.length * step;
        slider.h = h;
      }
      menu.buttons.push(slider);
      changed = true;
    }
    return changed;
  }

  class Menus {
    // description — project.menus; options.onAction(action, button, menuId);
    // options.getText(action, text) — своя надпись кнопки или null;
    // options.getVolume() и options.onVolume(value) — громкость ползунка.
    constructor(description, options) {
      const o = options || {};
      this.description = description && typeof description === 'object' ? description : {};
      this.onAction = typeof o.onAction === 'function' ? o.onAction : null;
      this.getText = typeof o.getText === 'function' ? o.getText : null;
      this.getVolume = typeof o.getVolume === 'function' ? o.getVolume : null;
      this.onVolume = typeof o.onVolume === 'function' ? o.onVolume : null;
      this.onShow = typeof o.onShow === 'function' ? o.onShow : null;
      this.onClick = typeof o.onClick === 'function' ? o.onClick : null;
      this.current = null;   // имя открытого меню или null
      this.stack = [];       // предыдущие меню (для действия «Назад»)
      this.buttons = [];     // кнопки и ползунки открытого меню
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
      if (this.onShow) this.onShow(this.current);
      return true;
    }

    // Открыть меню кнопкой: текущее меню запоминается для «Назад».
    open(id) {
      if (!this.has(id)) return false;
      if (this.current) this.stack.push(this.current);
      this.current = id;
      this._buildButtons();
      if (this.onShow) this.onShow(this.current);
      return true;
    }

    // Закрыть меню совсем.
    close() {
      this.current = null;
      this.stack = [];
      this.buttons = [];
      if (this.onShow) this.onShow(null);
    }

    // Назад: к прошлому меню, иначе к главному, иначе закрыть.
    back() {
      if (!this.current) return;
      if (this.stack.length > 0) {
        this.current = this.stack.pop();
        this._buildButtons();
        if (this.onShow) this.onShow(this.current);
        return;
      }
      if (this.current !== 'main' && this.has('main')) {
        this.current = 'main';
        this._buildButtons();
        if (this.onShow) this.onShow(this.current);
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
        if (b.action === 'volume') {
          const self = this;
          const opts = sliderOptions(b, this.getVolume ? this.getVolume() : 1);
          opts.onChange = function (value) {
            if (self.onVolume) self.onVolume(value);
          };
          this.buttons.push(new Shmel.Slider(opts));
          continue;
        }
        const btn = new Shmel.Button(buttonOptions(b));
        btn._action = b.action || '';
        btn._target = b.target || '';
        this._applyText(btn);
        this.buttons.push(btn);
      }
    }

    _applyText(ctrl) {
      if (ctrl instanceof Shmel.Slider) {
        if (this.getVolume) ctrl.setValue(this.getVolume());
        return;
      }
      if (!this.getText) return;
      const text = this.getText(ctrl._action, ctrl.text);
      if (typeof text === 'string') ctrl.setText(text);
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
        const ctrl = list[i];
        if (ctrl instanceof Shmel.Slider) {
          ctrl.update(input);
          continue;
        }
        if (!ctrl.update(input)) continue;
        clicked = ctrl;
        const btn = ctrl;
        const action = btn._action;
        const menuId = this.current;
        if (this.onClick) this.onClick(btn, menuId);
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
      Menus.drawBody(renderer, menu);
      for (let i = 0; i < this.buttons.length; i++) {
        this.buttons[i].render(renderer);
      }
    }
  }

  // Пояснение под заголовком меню: обычный текст, переносится по словам.
  Menus.drawBody = function (renderer, menu) {
    const text = menu && typeof menu.text === 'string' ? menu.text : '';
    if (!text.trim()) return;
    const w = renderer.width || 640;
    const lines = wrapBody(text, Math.max(12, Math.floor((w - 80) / 7)));
    for (let i = 0; i < lines.length; i++) {
      renderer.text(lines[i], w / 2, BODY_Y + i * 17, {
        font: '13px monospace',
        color: menu.textColor || '#c9d4e8',
        align: 'center',
        baseline: 'middle'
      });
    }
  };

  Menus.HEADING_Y = HEADING_Y;
  Menus.SCORE_Y = SCORE_Y;
  Menus.buttonOptions = buttonOptions;
  Menus.sliderOptions = sliderOptions;
  Menus.ensureVolume = ensureVolume;
  Shmel.Menus = Menus;
})();
