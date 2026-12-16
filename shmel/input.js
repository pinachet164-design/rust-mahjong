// Ввод «Шмель»: клавиатура и мышь в координатах игры.
// Координаты мыши переводятся из координат окна в логические координаты холста,
// поэтому ввод работает при любом масштабе картинки на экране.
// Касания пальцем добавляются позже: обработчики touch*-событий
// должны просто вызывать те же _down / _move / _up в координатах игры.
(function () {
  'use strict';

  const Shmel = window.Shmel || (window.Shmel = {});

  // Имена клавиш в одном виде: буквы в верхнем регистре, стрелки и пробел —
  // стандартные значения event.code (ArrowLeft, Space и т.д.).
  function keyName(event) {
    if (event.code) return event.code;
    return String(event.key || '').toUpperCase();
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
      this.clicked = false;                    // клик в этом кадре (только что)

      // Состояние указателей (мышь, а позже и пальцы): id -> {x, y, down}.
      // Пока используется один указатель с id 'mouse'.
      this.pointers = Object.create(null);

      // Привязки обработчиков (нужны для removeEventListener).
      this._onKeyDown = (e) => {
        const code = keyName(e);
        if (!this.keys[code]) this.pressed[code] = true;
        this.keys[code] = true;
        // Стрелки и пробел не должны прокручивать страницу.
        if (code.indexOf('Arrow') === 0 || code === 'Space') e.preventDefault();
      };
      this._onKeyUp = (e) => {
        this.keys[keyName(e)] = false;
      };
      this._onBlur = () => {
        // Если окно потеряло фокус, отпускаем все клавиши.
        this.keys = Object.create(null);
        this.mouseDown = false;
        for (const id in this.pointers) this.pointers[id].down = false;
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

      window.addEventListener('keydown', this._onKeyDown);
      window.addEventListener('keyup', this._onKeyUp);
      window.addEventListener('blur', this._onBlur);

      canvas.addEventListener('mousemove', this._onMouseMove);
      canvas.addEventListener('mousedown', this._onMouseDown);
      window.addEventListener('mouseup', this._onMouseUp);
      canvas.addEventListener('mouseleave', this._onMouseLeave);
      // Чтобы на телефоне не появлялось контекстное меню по долгому нажатию.
      canvas.addEventListener('contextmenu', (e) => e.preventDefault());
      // Позже здесь подключаются touchstart / touchmove / touchend / touchcancel,
      // а внутри они вызывают _down / _move / _up с координатами пальца.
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

    // --- Общие методы для указателей (мышь, в будущем палец) ---

    _move(id, clientX, clientY) {
      const p = this.toGame(clientX, clientY);
      const pointer = this.pointers[id] || (this.pointers[id] = { x: 0, y: 0, down: false });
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
      pointer.down = true;
      if (id === 'mouse') {
        this.mouseDown = true;
        this.clicked = true;
      }
    }

    _up(id, clientX, clientY) {
      if (clientX !== null && clientY !== null) {
        this._move(id, clientX, clientY);
      }
      const pointer = this.pointers[id];
      if (pointer) pointer.down = false;
      if (id === 'mouse') this.mouseDown = false;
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

    // Сбросить разовые состояния в конце кадра. Вызывает движок.
    endFrame() {
      this.pressed = Object.create(null);
      this.clicked = false;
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
    }
  }

  Shmel.Input = Input;
})();
