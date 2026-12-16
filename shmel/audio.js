// Звук «Шмель»: пока заглушка. Методы пустые, но структура готова:
// позже сюда можно добавить Web Audio без изменений в играх.
(function () {
  'use strict';

  const Shmel = window.Shmel || (window.Shmel = {});

  class Audio {
    constructor() {
      this.muted = false;
      this.volume = 1;
      this.loaded = false;
    }

    // Подготовить звук. Вызывать после первого действия игрока (клика),
    // потому что браузеры не дают запускать звук до него.
    init() {
      // Заглушка. Здесь будет создание AudioContext и загрузка звуков.
    }

    // Проиграть звук по имени.
    play(name, options) {
      // Заглушка.
    }

    // Остановить звук по имени.
    stop(name) {
      // Заглушка.
    }

    // Остановить все звуки.
    stopAll() {
      // Заглушка.
    }

    // Включить или выключить звук целиком.
    setMuted(muted) {
      this.muted = !!muted;
    }

    // Общая громкость от 0 до 1.
    setVolume(volume) {
      this.volume = Math.max(0, Math.min(1, Number(volume) || 0));
    }
  }

  Shmel.Audio = Audio;
})();
