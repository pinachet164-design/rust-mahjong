// Карта «Шмель»: тайловая карта и столкновения со стенами.
// Карта задаётся массивом строк одинаковой длины.
// Символ стены по умолчанию '#', остальные символы — пол.
// Символ 'S' — точка появления игрока (её ищет findSpawn).
// За пределами карты — всегда стена, выйти за край нельзя.
(function () {
  'use strict';

  const Shmel = window.Shmel || (window.Shmel = {});

  class TileMap {
    // options:
    //   rows     — массив строк карты;
    //   tileSize — размер клетки в пикселях (32);
    //   wall     — символ стены ('#').
    constructor(options) {
      const o = options || {};
      this.tileSize = o.tileSize || 32;
      this.wall = o.wall || '#';
      this.cells = (o.rows || []).map(function (row) { return String(row); });
      this.rows = this.cells.length;
      this.cols = this.rows > 0 ? this.cells[0].length : 0;

      // Все строки должны быть одной длины.
      for (let r = 0; r < this.rows; r++) {
        if (this.cells[r].length !== this.cols) {
          throw new Error(
            'Карта: строка ' + r + ' длины ' + this.cells[r].length +
            ', а нужно ' + this.cols
          );
        }
      }

      this.width = this.cols * this.tileSize;   // ширина мира в пикселях
      this.height = this.rows * this.tileSize;  // высота мира в пикселях
    }

    // Символ клетки. За пределами карты возвращается стена.
    tileAt(col, row) {
      if (col < 0 || row < 0 || col >= this.cols || row >= this.rows) return this.wall;
      return this.cells[row][col];
    }

    // Стена ли клетка (col, row). За пределами карты — стена.
    isSolid(col, row) {
      return this.tileAt(col, row) === this.wall;
    }

    // Стена ли в точке мира (x, y) в пикселях.
    isSolidAt(x, y) {
      return this.isSolid(Math.floor(x / this.tileSize), Math.floor(y / this.tileSize));
    }

    // Точка появления игрока: центр клетки с символом 'S' в пикселях.
    // Если 'S' на карте нет, берётся первая свободная клетка.
    findSpawn() {
      const ts = this.tileSize;
      for (let row = 0; row < this.rows; row++) {
        const col = this.cells[row].indexOf('S');
        if (col !== -1) {
          return { x: col * ts + ts / 2, y: row * ts + ts / 2 };
        }
      }
      for (let row = 0; row < this.rows; row++) {
        for (let col = 0; col < this.cols; col++) {
          if (!this.isSolid(col, row)) {
            return { x: col * ts + ts / 2, y: row * ts + ts / 2 };
          }
        }
      }
      return { x: ts / 2, y: ts / 2 };
    }

    // Двинуть прямоугольник box {x, y, w, h} на dx, dy пикселей,
    // не пуская его в стены. Оси обрабатываются по очереди: если по X
    // мешает стена, движение по Y всё равно идёт — игрок скользит вдоль стены.
    // Возвращает тот же box.
    moveBox(box, dx, dy) {
      // Большой шаг режем на части не больше половины клетки,
      // чтобы не перескочить стену.
      const maxStep = this.tileSize / 2;
      const steps = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) / maxStep));
      for (let i = 0; i < steps; i++) {
        if (dx) this._moveX(box, dx / steps);
        if (dy) this._moveY(box, dy / steps);
      }
      return box;
    }

    _moveX(box, dx) {
      box.x += dx;
      const ts = this.tileSize;
      const eps = 0.001; // чтобы не задеть соседнюю клетку краем
      const top = Math.floor(box.y / ts);
      const bottom = Math.floor((box.y + box.h - eps) / ts);

      if (dx > 0) {
        const col = Math.floor((box.x + box.w - eps) / ts);
        for (let row = top; row <= bottom; row++) {
          if (this.isSolid(col, row)) {
            box.x = col * ts - box.w; // встаём вплотную к стене слева
            return;
          }
        }
      } else {
        const col = Math.floor(box.x / ts);
        for (let row = top; row <= bottom; row++) {
          if (this.isSolid(col, row)) {
            box.x = (col + 1) * ts; // встаём вплотную к стене справа
            return;
          }
        }
      }
    }

    _moveY(box, dy) {
      box.y += dy;
      const ts = this.tileSize;
      const eps = 0.001;
      const left = Math.floor(box.x / ts);
      const right = Math.floor((box.x + box.w - eps) / ts);

      if (dy > 0) {
        const row = Math.floor((box.y + box.h - eps) / ts);
        for (let col = left; col <= right; col++) {
          if (this.isSolid(col, row)) {
            box.y = row * ts - box.h; // встаём вплотную к стене сверху
            return;
          }
        }
      } else {
        const row = Math.floor(box.y / ts);
        for (let col = left; col <= right; col++) {
          if (this.isSolid(col, row)) {
            box.y = (row + 1) * ts; // встаём вплотную к стене снизу
            return;
          }
        }
      }
    }

    // Нарисовать видимую часть карты.
    // camera — объект Camera (left/top берутся из camera.x, camera.y)
    // или null, если рисовать от левого верхнего угла мира.
    // style — цвета: floor, floorAlt, wall, wallTop.
    render(renderer, camera, style) {
      const s = style || {};
      const floor = s.floor || '#202839';
      const floorAlt = s.floorAlt || '#1c2333';
      const wall = s.wall || '#44546f';
      const wallTop = s.wallTop || '#6d86b0';

      const ts = this.tileSize;
      const camX = camera ? camera.x : 0;
      const camY = camera ? camera.y : 0;

      // Рисуем только клетки, которые видны на экране.
      const col0 = Math.max(0, Math.floor(camX / ts));
      const row0 = Math.max(0, Math.floor(camY / ts));
      const col1 = Math.min(this.cols - 1, Math.floor((camX + renderer.width) / ts));
      const row1 = Math.min(this.rows - 1, Math.floor((camY + renderer.height) / ts));

      for (let row = row0; row <= row1; row++) {
        for (let col = col0; col <= col1; col++) {
          const x = Math.floor(col * ts - camX);
          const y = Math.floor(row * ts - camY);
          if (this.isSolid(col, row)) {
            renderer.rect(x, y, ts, ts, wall);
            // Светлая полоска сверху, если сверху не стена: видно край стены.
            if (!this.isSolid(col, row - 1)) {
              renderer.rect(x, y, ts, 4, wallTop);
            }
          } else {
            renderer.rect(x, y, ts, ts, (col + row) % 2 === 0 ? floor : floorAlt);
          }
        }
      }
    }
  }

  Shmel.TileMap = TileMap;
})();
