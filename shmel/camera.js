// Камера «Шмель»: показывает часть большого мира в окне игры.
// camera.x, camera.y — левый верхний угол видимой области в координатах мира.
// Камера не выходит за край мира и плавно едет за игроком в follow().
(function () {
  'use strict';

  const Shmel = window.Shmel || (window.Shmel = {});

  class Camera {
    // width, height — размер окна игры (видимой области).
    constructor(width, height) {
      this.width = width || 640;
      this.height = height || 360;
      this.x = 0;
      this.y = 0;
    }

    // Держать точку мира (cx, cy) в центре экрана.
    // worldW, worldH — размер мира; за их пределы камера не выходит.
    // Если мир меньше экрана, камера стоит в 0.
    follow(cx, cy, worldW, worldH) {
      const maxX = Math.max(0, worldW - this.width);
      const maxY = Math.max(0, worldH - this.height);
      this.x = Math.max(0, Math.min(maxX, cx - this.width / 2));
      this.y = Math.max(0, Math.min(maxY, cy - this.height / 2));
      return this;
    }

    // Поставить камеру в точку (x, y) без привязки к центру
    // (например, при старте уровня), с теми же ограничениями.
    set(x, y, worldW, worldH) {
      const maxX = Math.max(0, worldW - this.width);
      const maxY = Math.max(0, worldH - this.height);
      this.x = Math.max(0, Math.min(maxX, x));
      this.y = Math.max(0, Math.min(maxY, y));
      return this;
    }

    // Перевод координат мира в координаты экрана и обратно.
    toScreenX(wx) { return wx - this.x; }
    toScreenY(wy) { return wy - this.y; }
    toWorldX(sx) { return sx + this.x; }
    toWorldY(sy) { return sy + this.y; }
  }

  Shmel.Camera = Camera;
})();
