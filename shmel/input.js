// Ввод «Шмель»: клавиатура, мышь и касания пальцем в координатах игры.
// Координаты окна переводятся в логические координаты холста,
// поэтому ввод работает при любом масштабе картинки на экране.
// Мышь и каждый палец — это указатели в this.pointers (id -> {x, y, down}).
(function () {
  'use strict';

  const Shmel = window.Shmel || (window.Shmel = {});

  // Имена клавиш в одном виде: буквы в верхнем регистре, стрелки и пробел —
  // стандартные значения event.code (ArrowLeft, Space и т.д.).
  function keyName(event) {
    if (event.code) return event.code;
    return String(event.key || '').toUpperCase();
  }

  // Поле ввода на странице (input, textarea, select): клавиши идут в него,
  // а не в игру.
  function isTypingTarget(target) {
    if (!target || !target.tagName) return false;
    const tag = target.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
  }

  class Input {
    constructor(canvas, renderer) {
      this.canvas = canvas;
      this.renderer = renderer;

      // Клавиатура.
      this.keys = Object.create(null);         // сейчас зажата
      this.pressed = Object.create(null);      // нажата в этом кадре (только что)

      // Мышь в координатах игры.
      this.mouse = { x: 0, y: 0, inside: false };
      this.mouseDown = false;                  // кнопка сейчас зажата
      this.clicked = false;                    // нажатие в этом кадре (только что)
      this.clickSource = '';                   // чем нажали: 'mouse' или 'touch'

      // Указатели: мышь ('mouse'), пальцы ('touch<номер>'), позже перо.
      // id -> { x, y, down, justDown, justUp }.
      // justDown / justUp — указатель нажался / отпущен в этом кадре
      // (для кнопок и меню; сбрасываются в endFrame).
      this.pointers = Object.create(null);
      this._touchDown = false;                 // сейчас на экране есть палец

      // Привязки обработчиков (нужны для removeEventListener).
      this._onKeyDown = (e) => {
        if (isTypingTarget(e.target)) return;
        const code = keyName(e);
        if (!this.keys[code]) this.pressed[code] = true;
        this.keys[code] = true;
        // Стрелки и пробел не должны прокручивать страницу.
        if (code.indexOf('Arrow') === 0 || code === 'Space') e.preventDefault();
      };
      this._onKeyUp = (e) => {
        if (isTypingTarget(e.target)) return;
        this.keys[keyName(e)] = false;
      };
      this._onBlur = () => {
        // Если окно потеряло фокус, отпускаем все клавиши и указатели.
        this.keys = Object.create(null);
        this._releaseAll();
      };
      this._onMouseMove = (e) => this._move('mouse', e.clientX, e.clientY);
      this._onMouseDown = (e) => {
        if (e.button !== 0) return;
        this._down('mouse', e.clientX, e.clientY);
      };
      this._onMouseUp = (e) => {
        if (e.button !== 0) return;
        this._up('mouse', e.clientX, e.clientY);
      };
      this._onMouseLeave = () => {
        this.mouse.inside = false;
        this._up('mouse', null, null);
      };

      // Касания пальцем. preventDefault не даёт странице прокручиваться
      // и масштабироваться, пока палец ведёт по холсту.
      this._onTouchStart = (e) => {
        e.preventDefault();
        for (let i = 0; i < e.changedTouches.length; i++) {
          const t = e.changedTouches[i];
          this._down('touch' + t.identifier, t.clientX, t.clientY);
        }
      };
      this._onTouchMove = (e) => {
        e.preventDefault();
        for (let i = 0; i < e.changedTouches.length; i++) {
          const t = e.changedTouches[i];
          this._move('touch' + t.identifier, t.clientX, t.clientY);
        }
      };
      this._onTouchEnd = (e) => {
        // touchend не отменяем: браузер считает его действием игрока
        // и после первого касания разрешает звук (см. audio.js).
        for (let i = 0; i < e.changedTouches.length; i++) {
          const t = e.changedTouches[i];
          this._up('touch' + t.identifier, t.clientX, t.clientY);
        }
      };

      window.addEventListener('keydown', this._onKeyDown);
      window.addEventListener('keyup', this._onKeyUp);
      window.addEventListener('blur', this._onBlur);

      canvas.addEventListener('mousemove', this._onMouseMove);
      canvas.addEventListener('mousedown', this._onMouseDown);
      window.addEventListener('mouseup', this._onMouseUp);
      canvas.addEventListener('mouseleave', this._onMouseLeave);
      // Чтобы на телефоне не появлялось контекстное меню по долгому нажатию.
      canvas.addEventListener('contextmenu', (e) => e.preventDefault());

      canvas.addEventListener('touchstart', this._onTouchStart, { passive: false });
      canvas.addEventListener('touchmove', this._onTouchMove, { passive: false });
      canvas.addEventListener('touchend', this._onTouchEnd, { passive: false });
      canvas.addEventListener('touchcancel', this._onTouchEnd, { passive: false });
    }

    // Перевести координаты окна (clientX/clientY) в координаты игры.
    toGame(clientX, clientY) {
      const rect = this.canvas.getBoundingClientRect();
      const w = this.renderer.width;
      const h = this.renderer.height;
      const x = rect.width > 0 ? (clientX - rect.left) * (w / rect.width) : 0;
      const y = rect.height > 0 ? (clientY - rect.top) * (h / rect.height) : 0;
      return { x: x, y: y };
    }

    // --- Общие методы для указателей (мышь, палец) ---

    _move(id, clientX, clientY) {
      const p = this.toGame(clientX, clientY);
      const pointer = this.pointers[id] ||
        (this.pointers[id] = { x: 0, y: 0, down: false, justDown: false, justUp: false });
      pointer.x = p.x;
      pointer.y = p.y;
      if (id === 'mouse') {
        this.mouse.x = p.x;
        this.mouse.y = p.y;
        this.mouse.inside = true;
      }
    }

    _down(id, clientX, clientY) {
      this._move(id, clientX, clientY);
      const pointer = this.pointers[id];
      if (pointer.down) return; // повторное событие для уже нажатого указателя
      pointer.down = true;
      pointer.justDown = true;
      if (id === 'mouse') {
        this.mouseDown = true;
        this.clicked = true;
        this.clickSource = 'mouse';
      } else if (!this._touchDown) {
        // Первый палец ведёт себя как нажатие мыши:
        // старый код с input.clicked и input.mouse.x/y работает и на телефоне.
        this._touchDown = true;
        this.clicked = true;
        this.clickSource = 'touch';
        this.mouse.x = pointer.x;
        this.mouse.y = pointer.y;
      }
    }

    _up(id, clientX, clientY) {
      if (clientX !== null && clientY !== null) {
        this._move(id, clientX, clientY);
      }
      const pointer = this.pointers[id];
      if (pointer) {
        if (pointer.down) pointer.justUp = true;
        pointer.down = false;
      }
      if (id === 'mouse') {
        this.mouseDown = false;
        return;
      }
      // Если больше нет нажатых пальцев, снимаем признак касания.
      let anyDown = false;
      for (const pid in this.pointers) {
        if (pid !== 'mouse' && this.pointers[pid].down) anyDown = true;
      }
      this._touchDown = anyDown;
    }

    _releaseAll() {
      this.mouseDown = false;
      this._touchDown = false;
      for (const id in this.pointers) {
        const p = this.pointers[id];
        p.down = false;
        // Отпускание без клика: кнопка под курсором не должна сработать.
        p.justDown = false;
        p.justUp = false;
      }
    }

    // --- Вопросы к вводу ---

    // Клавиша сейчас зажата.
    isDown(code) {
      return !!this.keys[code];
    }

    // Клавиша нажата именно в этом кадре.
    wasPressed(code) {
      return !!this.pressed[code];
    }

    // Любая из перечисленных клавиш зажата (удобно для WASD и стрелок).
    isAnyDown(codes) {
      for (let i = 0; i < codes.length; i++) {
        if (this.keys[codes[i]]) return true;
      }
      return false;
    }

    // Любая из перечисленных клавиш нажата в этом кадре.
    wasAnyPressed(codes) {
      for (let i = 0; i < codes.length; i++) {
        if (this.pressed[codes[i]]) return true;
      }
      return false;
    }

    // Указатель с таким id сейчас нажат (мышь или палец).
    isPointerDown(id) {
      const p = this.pointers[id];
      return !!(p && p.down);
    }

    // Сбросить разовые состояния в конце кадра. Вызывает движок.
    endFrame() {
      this.pressed = Object.create(null);
      this.clicked = false;
      this.clickSource = '';
      for (const id in this.pointers) {
        const p = this.pointers[id];
        p.justDown = false;
        p.justUp = false;
      }
    }

    // Отключить обработчики (например, при перезапуске страницы).
    destroy() {
      window.removeEventListener('keydown', this._onKeyDown);
      window.removeEventListener('keyup', this._onKeyUp);
      window.removeEventListener('blur', this._onBlur);
      this.canvas.removeEventListener('mousemove', this._onMouseMove);
      this.canvas.removeEventListener('mousedown', this._onMouseDown);
      window.removeEventListener('mouseup', this._onMouseUp);
      this.canvas.removeEventListener('mouseleave', this._onMouseLeave);
      this.canvas.removeEventListener('touchstart', this._onTouchStart);
      this.canvas.removeEventListener('touchmove', this._onTouchMove);
      this.canvas.removeEventListener('touchend', this._onTouchEnd);
      this.canvas.removeEventListener('touchcancel', this._onTouchEnd);
    }
  }

  Shmel.Input = Input;
})();
