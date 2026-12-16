// Ядро движка «Шмель»: игровой цикл, сцены, пауза.
// Подключается обычным <script> и кладёт классы в общий объект Shmel.
(function () {
  'use strict';

  const Shmel = window.Shmel || (window.Shmel = {});

  // Шаг логики в секундах: 60 обновлений в секунду.
  const STEP = 1 / 60;
  // Если вкладка была скрыта, не догоняем всё время разом.
  const MAX_FRAME_DT = 0.25;

  // Сцена — это объект с методами (все необязательные):
  //   enter(params, game)  — вызывается при входе в сцену;
  //   update(dt, game)     — обновление логики;
  //   render(renderer, game) — рисование кадра;
  //   exit(game)           — вызывается при выходе из сцены.
  class Game {
    constructor(renderer, input, audio) {
      this.renderer = renderer;
      this.input = input;
      this.audio = audio || null;

      this.scenes = {};        // имя -> объект сцены
      this.scene = null;       // текущая сцена
      this.sceneName = '';
      this.paused = false;
      this.running = false;

      this.fps = 0;            // кадров в секунду (для отладки и HUD)

      this._raf = 0;
      this._last = null;
      this._acc = 0;
      this._fpsFrames = 0;
      this._fpsTime = 0;
      this._frame = this._frame.bind(this);
    }

    // Добавить сцену под именем. Сцену можно добавить до или после старта.
    addScene(name, scene) {
      this.scenes[name] = scene;
      return this;
    }

    // Переключиться на сцену по имени. params передаётся в scene.enter.
    switchScene(name, params) {
      const next = this.scenes[name];
      if (!next) {
        throw new Error('Сцена не найдена: ' + name);
      }
      if (this.scene && typeof this.scene.exit === 'function') {
        this.scene.exit(this);
      }
      this.scene = next;
      this.sceneName = name;
      this._acc = 0;
      if (typeof next.enter === 'function') {
        next.enter(params, this);
      }
    }

    pause() {
      this.paused = true;
    }

    resume() {
      this.paused = false;
      this._last = null; // чтобы после паузы не было большого скачка времени
      // Сразу делаем один шаг логики на кадре снятия паузы,
      // чтобы ввод этого кадра был обработан и сброшен.
      this._acc = STEP;
    }

    togglePause() {
      if (this.paused) this.resume();
      else this.pause();
    }

    // Запустить игровой цикл.
    start() {
      if (this.running) return;
      this.running = true;
      this._last = null;
      this._raf = requestAnimationFrame(this._frame);
    }

    // Остановить игровой цикл.
    stop() {
      this.running = false;
      cancelAnimationFrame(this._raf);
      this._raf = 0;
    }

    _frame(timestamp) {
      if (!this.running) return;
      this._raf = requestAnimationFrame(this._frame);

      if (this._last === null) this._last = timestamp;
      let dt = (timestamp - this._last) / 1000;
      this._last = timestamp;
      if (dt > MAX_FRAME_DT) dt = MAX_FRAME_DT;

      // Счётчик FPS: считаем кадры за половину секунды.
      this._fpsFrames++;
      this._fpsTime += dt;
      if (this._fpsTime >= 0.5) {
        this.fps = Math.round(this._fpsFrames / this._fpsTime);
        this._fpsFrames = 0;
        this._fpsTime = 0;
      }

      // Необязательный метод onFrame(dt, game) вызывается каждый кадр,
      // даже на паузе. В нём удобно обрабатывать клавишу паузы.
      if (this.scene && typeof this.scene.onFrame === 'function') {
        this.scene.onFrame(dt, this);
      }

      // Логика идёт фиксированными шагами, чтобы движение не зависело от FPS.
      let updated = false;
      if (!this.paused && this.scene) {
        this._acc += dt;
        while (this._acc >= STEP) {
          this._acc -= STEP;
          const scene = this.scene;
          if (scene && typeof scene.update === 'function') {
            scene.update(STEP, this);
          }
          updated = true;
        }
      } else {
        this._acc = 0;
      }

      // Рисуем один раз за кадр, даже на паузе.
      if (this.scene && typeof this.scene.render === 'function') {
        this.scene.render(this.renderer, this);
      }

      // Сбрасываем разовые состояния ввода («только что нажат»,
      // «клик в этом кадре») только после того, как их увидела сцена.
      // На мониторах 120–144 Гц логика идёт не в каждом кадре, и если
      // сбрасывать ввод раньше, быстрые нажатия теряются. На паузе ввод
      // сбрасываем сразу, чтобы он не сработал после её снятия.
      if (updated || this.paused || !this.scene) {
        this.input.endFrame();
      }
    }
  }

  Shmel.STEP = STEP;
  Shmel.Game = Game;
})();
