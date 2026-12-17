// Гараж «Шмель»: экран прокачки модулей и навыков (характеристик) за очки.
// Описание экрана — project.garage: заголовок, фон, цвета, тексты кнопок,
// сколько очков давать за победу. Характеристики берутся из блюпринтов
// (поле stats) через Garage.collect(). Уровни и очки лежат в прогрессе
// (Shmel.Progress): progress.levels и progress.points.
// События: onUpgrade(stat, level, progress) — после покупки уровня;
// onClose() — кнопка «Назад». Внешний вид — как у меню: кнопки Shmel.Button.
(function () {
  'use strict';

  const Shmel = window.Shmel || (window.Shmel = {});

  // Размеры экрана игры и раскладка двух колонок (модули и навыки).
  const WIDTH = 640;
  const HEIGHT = 360;
  const TOP = 86;        // начало первой строки
  const BOTTOM = 334;    // низ последней строки
  const COL_W = 302;     // ширина колонки
  const COL_X = [12, 326];
  const ROW_GAP = 4;
  const MIN_ROW = 26;
  const MAX_ROW = 44;
  const BTN_W = 92;

  const DEFAULTS = {
    title: 'Гараж',
    heading: 'ГАРАЖ',
    background: '#141a26',
    headingColor: '#ffdd66',
    headingSize: 26,
    textColor: '#dbe3f4',
    mutedColor: '#8fa0c0',
    rowColor: '#181e2b',
    borderColor: '#2a3448',
    buttonColor: '#2f6b3a',
    buttonTextColor: '#ffffff',
    buttonText: 'Улучшить',
    lockedText: 'Закрыто',
    closeText: 'Назад',
    pointsLabel: 'Очки',
    winPoints: 50
  };

  // Осветлить (amount > 0) или затемнить (amount < 0) цвет #rrggbb.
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

  class Garage {
    // Настройки экрана по умолчанию.
    static defaults() {
      return Object.assign({}, DEFAULTS);
    }

    // Привести описание гаража к полному виду (после чтения файла).
    static normalize(raw) {
      const out = Garage.defaults();
      const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
      for (const key in out) {
        if (key === 'headingSize' || key === 'winPoints') continue;
        if (typeof src[key] === 'string') out[key] = src[key];
      }
      const hs = Math.floor(Number(src.headingSize));
      if (isFinite(hs)) out.headingSize = Math.max(8, Math.min(48, hs));
      const wp = Math.floor(Number(src.winPoints));
      if (isFinite(wp)) out.winPoints = Math.max(0, Math.min(1000000, wp));
      return out;
    }

    // Собрать характеристики из блюпринтов (с учётом наследования),
    // без повторов по id. blueprints — список блюпринтов (по умолчанию
    // Shmel.Blueprints.list).
    static collect(blueprints) {
      const src = blueprints || (Shmel.Blueprints ? Shmel.Blueprints.list : {});
      const seen = Object.create(null);
      const out = [];
      for (const name in src) {
        const bp = Shmel.Blueprints ? Shmel.Blueprints.resolve(name, src) : src[name];
        if (!bp) continue;
        const stats = Shmel.Stats.clean(bp.stats);
        for (let i = 0; i < stats.length; i++) {
          const st = stats[i];
          if (seen[st.id]) continue;
          seen[st.id] = true;
          out.push(st);
        }
      }
      return out;
    }

    // config — описание из проекта; options:
    //   progress — объект прогресса (Shmel.Progress), хранит levels и points;
    //   stats — список характеристик (Garage.collect);
    //   onUpgrade(stat, level, progress) — после покупки уровня;
    //   onBuy(stat, level, progress) — своя покупка (например, через сервер):
    //     сам списывает очки и меняет уровень; если задан, Garage не тратит
    //     очки сам, а только вызывает onBuy и пересобирает строки;
    //   onClose() — нажата кнопка «Назад».
    constructor(config, options) {
      const o = options || {};
      this.config = Garage.normalize(config);
      this.progress = o.progress || (Shmel.Progress ? Shmel.Progress.load('game') : null) ||
        { levels: {}, points: 0 };
      if (!this.progress.levels || typeof this.progress.levels !== 'object') this.progress.levels = {};
      if (!isFinite(Number(this.progress.points))) this.progress.points = 0;
      this.stats = Array.isArray(o.stats) ? o.stats : [];
      this.onUpgrade = typeof o.onUpgrade === 'function' ? o.onUpgrade : null;
      this.onBuy = typeof o.onBuy === 'function' ? o.onBuy : null;
      this.onClose = typeof o.onClose === 'function' ? o.onClose : null;

      this.visible = false;
      this.message = '';
      this.messageTime = 0;
      this.rows = [];        // строки характеристик: { stat, col, x, y, w, h, button }
      this.closeButton = new Shmel.Button({
        x: 12,
        y: 10,
        w: 92,
        h: 30,
        text: this.config.closeText,
        font: '13px monospace',
        color: '#2b4a6f',
        hoverColor: '#375e8a',
        pressedColor: '#1d334f',
        borderColor: '#6fa8dc',
        textColor: '#ffffff',
        onClick: () => { this.close(); }
      });
    }

    // Открыть экран гаража.
    open() {
      this.visible = true;
      this.message = '';
      this.messageTime = 0;
      this.closeButton.reset();
      this._buildRows();
    }

    // Закрыть экран гаража.
    close() {
      if (!this.visible) return;
      this.visible = false;
      this.rows = [];
      if (this.onClose) this.onClose();
    }

    _setMessage(text) {
      this.message = text || '';
      this.messageTime = 2;
    }

    // Показать сообщение внизу экрана (для внешних покупок и подсказок).
    notify(text) {
      this._setMessage(text);
    }

    // Пересобрать строки (цены и замки могли измениться снаружи).
    refresh() {
      if (this.visible) this._buildRows();
    }

    // Собрать строки и кнопки «Улучшить» для двух колонок.
    _buildRows() {
      this.rows = [];
      const modules = [];
      const skills = [];
      for (let i = 0; i < this.stats.length; i++) {
        const st = this.stats[i];
        if (!st || !Array.isArray(st.values) || st.values.length === 0) continue;
        if (st.kind === 'skill') skills.push(st);
        else modules.push(st);
      }
      const cols = [modules, skills];
      const avail = BOTTOM - TOP;
      const maxRows = Math.max(1, Math.floor((avail + ROW_GAP) / (MIN_ROW + ROW_GAP)));
      for (let c = 0; c < 2; c++) {
        const list = cols[c];
        const count = Math.min(list.length, maxRows);
        if (count <= 0) continue;
        let rowH = Math.floor((avail - (count - 1) * ROW_GAP) / count);
        rowH = Math.max(MIN_ROW, Math.min(MAX_ROW, rowH));
        const btnH = Math.max(20, Math.min(30, rowH - 10));
        for (let i = 0; i < count; i++) {
          const stat = list[i];
          const rowY = TOP + i * (rowH + ROW_GAP);
          const bx = COL_X[c] + COL_W - 6 - BTN_W;
          const by = rowY + Math.floor((rowH - btnH) / 2);
          this.rows.push({
            stat: stat,
            col: c,
            x: COL_X[c],
            y: rowY,
            w: COL_W,
            h: rowH,
            button: this._makeButton(stat, bx, by, BTN_W, btnH)
          });
        }
      }
    }

    _makeButton(stat, x, y, w, h) {
      const max = stat.values.length;
      const level = Shmel.Progress
        ? Shmel.Progress.getLevel(this.progress, stat.id, stat.start, max)
        : Math.max(1, Math.min(max, Number(stat.start) || 1));
      const cost = stat.cost === undefined ? 50 : Math.max(0, Number(stat.cost) || 0);
      const points = Math.max(0, Math.floor(Number(this.progress.points) || 0));
      const locked = !!stat.locked;
      const can = !locked && level < max && points >= cost;
      const text = locked ? (this.config.lockedText || 'Закрыто')
        : level >= max ? 'Макс.' : (this.config.buttonText || 'Улучшить') + ' ' + cost;
      const self = this;
      return new Shmel.Button({
        x: x,
        y: y,
        w: w,
        h: h,
        text: text,
        font: (h < 26 ? 9 : 10) + 'px monospace',
        color: this.config.buttonColor,
        hoverColor: shade(this.config.buttonColor, 0.15) || '#3b8048',
        pressedColor: shade(this.config.buttonColor, -0.22) || '#1f4a28',
        borderColor: shade(this.config.buttonColor, 0.4) || '#7fd68d',
        textColor: this.config.buttonTextColor,
        disabledColor: '#2a2f38',
        disabledBorderColor: '#4a515c',
        disabledTextColor: '#8a93a0',
        enabled: can,
        onClick: function () { self.upgrade(stat.id); }
      });
    }

    // Купить следующий уровень характеристики statId за очки. true — куплено.
    upgrade(statId) {
      let stat = null;
      for (let i = 0; i < this.stats.length; i++) {
        if (this.stats[i] && this.stats[i].id === statId) { stat = this.stats[i]; break; }
      }
      if (!stat || !Array.isArray(stat.values) || stat.values.length === 0) return false;
      const max = stat.values.length;
      const level = Shmel.Progress.getLevel(this.progress, stat.id, stat.start, max);
      if (stat.locked) {
        this._setMessage((stat.title || stat.id) + ': ' + (this.config.lockedText || 'Закрыто'));
        return false;
      }
      if (level >= max) {
        this._setMessage((stat.title || stat.id) + ': максимальный уровень');
        return false;
      }
      // Своя покупка (например, через сервер): Garage сам очки не тратит.
      if (this.onBuy) {
        const ok = this.onBuy(stat, level + 1, this.progress);
        this._buildRows();
        return !!ok;
      }
      const cost = stat.cost === undefined ? 50 : Math.max(0, Math.floor(Number(stat.cost) || 0));
      if (!Shmel.Progress.spendPoints(this.progress, cost)) {
        this._setMessage('Недостаточно очков: нужно ' + cost);
        return false;
      }
      Shmel.Progress.setLevel(this.progress, stat.id, level + 1);
      this._setMessage((stat.title || stat.id) + ': уровень ' + (level + 1) + '/' + max);
      if (this.onUpgrade) this.onUpgrade(stat, level + 1, this.progress);
      this._buildRows();
      return true;
    }

    // Шаг ввода: кнопки «Улучшить», сообщение и «Назад».
    update(input, dt) {
      if (!this.visible) return;
      if (this.messageTime > 0) {
        this.messageTime -= dt || 0;
        if (this.messageTime <= 0) this.message = '';
      }
      this.closeButton.update(input);
      if (!this.visible) return;
      const rows = this.rows.slice();
      for (let i = 0; i < rows.length; i++) rows[i].button.update(input);
    }

    // Нарисовать экран гаража.
    render(r) {
      const c = this.config;
      const w = WIDTH;
      const h = HEIGHT;
      if (c.background) r.rect(0, 0, w, h, c.background);
      const hs = Number(c.headingSize) > 0 ? Number(c.headingSize) : 26;
      if (c.heading) {
        r.text(c.heading, w / 2, 26, {
          font: hs + 'px monospace',
          color: c.headingColor,
          align: 'center',
          baseline: 'middle'
        });
      }
      const points = Math.max(0, Math.floor(Number(this.progress.points) || 0));
      r.text((c.pointsLabel || 'Очки') + ': ' + points, w - 12, 26, {
        font: '13px monospace',
        color: c.headingColor,
        align: 'right',
        baseline: 'middle'
      });
      this.closeButton.render(r);

      const titles = ['Модули', 'Навыки'];
      for (let col = 0; col < 2; col++) {
        r.text(titles[col], COL_X[col] + 2, TOP - 20, {
          font: '12px monospace',
          color: c.mutedColor
        });
      }

      for (let i = 0; i < this.rows.length; i++) {
        const row = this.rows[i];
        const st = row.stat;
        const max = st.values.length;
        const level = Shmel.Progress.getLevel(this.progress, st.id, st.start, max);
        const value = st.values[level - 1];
        const next = level < max ? st.values[level] : null;
        r.rect(row.x - 1, row.y - 1, row.w + 2, row.h + 2, c.borderColor);
        r.rect(row.x, row.y, row.w, row.h, c.rowColor);
        const small = row.h < 38;
        r.text(st.title || st.id, row.x + 8, row.y + (small ? 2 : 4), {
          font: (small ? 10 : 12) + 'px monospace',
          color: c.textColor
        });
        let line = 'Ур. ' + level + '/' + max + ' · ' + value;
        if (next !== null) line += ' → ' + next;
        // Моноширинный шрифт: режем строку по ширине, чтобы не залезла на кнопку.
        const lineFont = small ? 8 : 10;
        const lineMax = Math.max(6, Math.floor((row.w - BTN_W - 22) / (lineFont * 0.6)));
        if (line.length > lineMax) line = line.slice(0, lineMax - 1) + '…';
        r.text(line, row.x + 8, row.y + (small ? 14 : 20), {
          font: lineFont + 'px monospace',
          color: c.mutedColor
        });
        row.button.render(r);
      }

      if (this.rows.length === 0) {
        r.text('Нет характеристик для прокачки. Добавьте их блюпринтам на вкладке «Карта».',
          w / 2, h / 2, {
            font: '13px monospace',
            color: c.mutedColor,
            align: 'center',
            baseline: 'middle'
          });
      }
      if (this.message) {
        r.text(this.message, w / 2, h - 12, {
          font: '12px monospace',
          color: c.headingColor,
          align: 'center'
        });
      }
    }
  }

  Shmel.Garage = Garage;
})();
