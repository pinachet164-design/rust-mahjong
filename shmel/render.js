// Рендер «Шмель»: холст Canvas 2D с подгонкой под окно.
// У холста фиксированное логическое разрешение (width x height),
// а на экране он растягивается под окно с сохранением пропорций.
// Сглаживание выключено, поэтому пиксели остаются чёткими.
(function () {
  'use strict';

  const Shmel = window.Shmel || (window.Shmel = {});

  class Renderer {
    // options: fit — подгонять ли холст под всё окно (true).
    // fit: false — размером холста на экране управляет CSS страницы
    // (удобно, когда рядом с холстом есть панели).
    constructor(canvas, width, height, options) {
      const o = options || {};
      this.canvas = canvas;
      this.width = width || 320;
      this.height = height || 180;
      this.ctx = canvas.getContext('2d');

      canvas.width = this.width;
      canvas.height = this.height;

      this._onResize = () => this.resize();
      if (o.fit !== false) {
        window.addEventListener('resize', this._onResize);
        this.resize();
      }
    }

    // Подогнать размер холста на экране под окно браузера.
    resize() {
      const maxW = window.innerWidth;
      const maxH = window.innerHeight;
      const scale = Math.min(maxW / this.width, maxH / this.height);
      // Размер в целых пикселях, чтобы не было размытых краёв.
      const cssW = Math.max(1, Math.floor(this.width * scale));
      const cssH = Math.max(1, Math.floor(this.height * scale));

      const style = this.canvas.style;
      style.width = cssW + 'px';
      style.height = cssH + 'px';
      style.imageRendering = 'pixelated';
    }

    // Очистить весь экран цветом.
    clear(color) {
      const ctx = this.ctx;
      ctx.imageSmoothingEnabled = false;
      ctx.globalAlpha = 1;
      if (color) {
        ctx.fillStyle = color;
        ctx.fillRect(0, 0, this.width, this.height);
      } else {
        ctx.clearRect(0, 0, this.width, this.height);
      }
    }

    // Прямоугольник. alpha — прозрачность 0..1 (необязательно).
    rect(x, y, w, h, color, alpha) {
      const ctx = this.ctx;
      ctx.globalAlpha = alpha === undefined ? 1 : Math.max(0, Math.min(1, alpha));
      ctx.fillStyle = color;
      ctx.fillRect(x, y, w, h);
      ctx.globalAlpha = 1;
    }

    // Круг (заполненный). alpha — прозрачность 0..1 (необязательно).
    circle(x, y, radius, color, alpha) {
      const ctx = this.ctx;
      ctx.globalAlpha = alpha === undefined ? 1 : Math.max(0, Math.min(1, alpha));
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    }

    // Отрезок прямой (толщина width, цвет color).
    // alpha — прозрачность 0..1 (необязательно).
    line(x1, y1, x2, y2, width, color, alpha) {
      const ctx = this.ctx;
      ctx.globalAlpha = alpha === undefined ? 1 : Math.max(0, Math.min(1, alpha));
      ctx.strokeStyle = color || '#ffffff';
      ctx.lineWidth = width === undefined ? 1 : width;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    // Картинка. Если w и h не указаны, берётся натуральный размер картинки.
    image(img, x, y, w, h) {
      const ctx = this.ctx;
      ctx.imageSmoothingEnabled = false;
      const dw = w === undefined ? img.width : w;
      const dh = h === undefined ? img.height : h;
      ctx.drawImage(img, x, y, dw, dh);
    }

    // Картинка, повёрнутая вокруг своего центра на угол angle (в радианах,
    // 0 — как есть, положительный угол — по часовой стрелке).
    imageRotated(img, cx, cy, angle, w, h) {
      const ctx = this.ctx;
      const dw = w === undefined ? img.width : w;
      const dh = h === undefined ? img.height : h;
      ctx.save();
      ctx.imageSmoothingEnabled = false;
      ctx.translate(cx, cy);
      ctx.rotate(angle);
      ctx.drawImage(img, -dw / 2, -dh / 2, dw, dh);
      ctx.restore();
    }

    // Кадр из таблицы-картинки (спрайт-листа).
    // sx, sy, sw, sh — прямоугольник кадра внутри картинки;
    // dx, dy, dw, dh — куда и какого размера рисовать в игре;
    // flipX — отразить кадр по горизонтали (персонаж смотрит влево).
    frame(img, sx, sy, sw, sh, dx, dy, dw, dh, flipX) {
      const ctx = this.ctx;
      ctx.imageSmoothingEnabled = false;
      if (!flipX) {
        ctx.drawImage(img, sx, sy, sw, sh, dx, dy, dw, dh);
        return;
      }
      // Переносим начало координат на правый край кадра и отражаем ось X.
      ctx.save();
      ctx.translate(dx + dw, dy);
      ctx.scale(-1, 1);
      ctx.drawImage(img, sx, sy, sw, sh, 0, 0, dw, dh);
      ctx.restore();
    }

    // Текст. options: font, color, align, baseline.
    text(str, x, y, options) {
      const ctx = this.ctx;
      const o = options || {};
      ctx.font = o.font || '8px monospace';
      ctx.fillStyle = o.color || '#ffffff';
      ctx.textAlign = o.align || 'left';
      ctx.textBaseline = o.baseline || 'top';
      ctx.fillText(String(str), x, y);
    }

    // Отключить обработчики при необходимости.
    destroy() {
      window.removeEventListener('resize', this._onResize);
    }
  }

  Shmel.Renderer = Renderer;
})();
