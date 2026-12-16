// Спрайты «Шмель»: загрузка картинок, таблица кадров и анимация.
//   Assets      — загрузка картинок до старта сцены (ждём Promise);
//   SpriteSheet — одна картинка, поделённая на равные клетки-кадры;
//   Sprite      — анимация: клипы из кадров таблицы с частотой fps.
// Рисует кадры Renderer.frame (с переворотом по горизонтали при flipX).
(function () {
  'use strict';

  const Shmel = window.Shmel || (window.Shmel = {});

  // --- Загрузка картинок ---

  const Assets = {
    images: Object.create(null),

    // Загрузить одну картинку. Promise вернёт готовый объект Image.
    loadImage(src) {
      return new Promise(function (resolve, reject) {
        const img = new Image();
        img.onload = function () { resolve(img); };
        img.onerror = function () {
          reject(new Error('Не удалось загрузить картинку: ' + src));
        };
        img.src = src;
      });
    },

    // Загрузить несколько картинок до старта сцены.
    // list — объект { имя: адрес } или массив [{ name, src }].
    // Promise вернёт объект { имя: Image }; он же сохраняется в Assets.images.
    load(list) {
      const entries = [];
      if (Array.isArray(list)) {
        for (let i = 0; i < list.length; i++) entries.push([list[i].name, list[i].src]);
      } else {
        for (const name in list) entries.push([name, list[name]]);
      }
      const self = this;
      return Promise.all(entries.map(function (e) {
        return self.loadImage(e[1]).then(function (img) {
          self.images[e[0]] = img;
          return img;
        });
      })).then(function (imgs) {
        const out = {};
        for (let i = 0; i < entries.length; i++) out[entries[i][0]] = imgs[i];
        return out;
      });
    },

    // Взять уже загруженную картинку по имени (или null).
    get(name) {
      return this.images[name] || null;
    },

    clear() {
      this.images = Object.create(null);
    }
  };

  // --- Таблица кадров ---

  // Одна картинка, поделённая на клетки одного размера.
  // options: frameW, frameH — размер клетки;
  //          cols, rows — сколько клеток по горизонтали и вертикали
  //          (по умолчанию считаются из размера картинки);
  //          margin — отступ от края картинки; spacing — промежуток между клетками.
  class SpriteSheet {
    constructor(image, options) {
      const o = options || {};
      this.image = image;
      this.frameW = o.frameW || image.width;
      this.frameH = o.frameH || image.height;
      this.margin = o.margin || 0;
      this.spacing = o.spacing || 0;
      this.cols = o.cols || Math.max(1, Math.floor(
        (image.width - this.margin * 2 + this.spacing) / (this.frameW + this.spacing)));
      this.rows = o.rows || Math.max(1, Math.floor(
        (image.height - this.margin * 2 + this.spacing) / (this.frameH + this.spacing)));
      this.count = this.cols * this.rows;
    }

    // Прямоугольник кадра по номеру: { x, y, w, h } в пикселях картинки.
    // Номер ходит по кругу, поэтому даже отрицательный номер даст кадр.
    frameRect(index) {
      const i = ((index % this.count) + this.count) % this.count;
      const col = i % this.cols;
      const row = Math.floor(i / this.cols);
      return {
        x: this.margin + col * (this.frameW + this.spacing),
        y: this.margin + row * (this.frameH + this.spacing),
        w: this.frameW,
        h: this.frameH
      };
    }
  }

  // --- Анимация ---

  // Клип — набор кадров таблицы с частотой fps:
  //   { frames: [0, 1, 2, 3], fps: 10, loop: true }
  // frames — номера кадров в таблице (если не указаны — все кадры подряд);
  // fps — сколько кадров в секунду (по умолчанию 8);
  // loop — повторять по кругу (по умолчанию true); если false, клип
  // проигрывается один раз и остаётся на последнем кадре (finished = true).
  class Sprite {
    constructor(sheet, options) {
      const o = options || {};
      this.sheet = sheet;
      this.scale = o.scale || 1;   // увеличение при рисовании
      this.flipX = !!o.flipX;      // отразить по горизонтали
      this.clips = Object.create(null);
      this.clipName = '';
      this.clip = null;
      this.frameIndex = 0;         // номер кадра внутри клипа
      this.time = 0;               // время с начала текущего кадра
      this.playing = false;
      this.finished = false;       // клип без повтора доиграл до конца
      if (o.clips) {
        for (const name in o.clips) this.addClip(name, o.clips[name]);
      }
      if (o.clip) this.play(o.clip);
    }

    // Добавить клип. clip — объект { frames, fps, loop } или просто массив кадров.
    addClip(name, clip) {
      let c;
      if (Array.isArray(clip)) {
        c = { frames: clip, fps: 8, loop: true };
      } else {
        c = {
          frames: clip.frames,
          fps: clip.fps || 8,
          loop: clip.loop !== false
        };
      }
      if (!c.frames || !c.frames.length) {
        c.frames = [];
        for (let i = 0; i < this.sheet.count; i++) c.frames.push(i);
      }
      this.clips[name] = c;
      return this;
    }

    // Включить клип по имени. По умолчанию клип начинается с первого кадра;
    // повторный вызов того же клипа ничего не меняет (анимация не сбрасывается).
    play(name, restart) {
      const clip = this.clips[name];
      if (!clip) {
        throw new Error('Клип не найден: ' + name);
      }
      if (this.clipName === name && !restart && this.playing) return this;
      this.clipName = name;
      this.clip = clip;
      this.frameIndex = 0;
      this.time = 0;
      this.playing = true;
      this.finished = false;
      return this;
    }

    // Остановить анимацию на текущем кадре.
    stop() {
      this.playing = false;
      return this;
    }

    // Номер текущего кадра в таблице.
    frame() {
      const clip = this.clip;
      if (!clip) return 0;
      return clip.frames[Math.min(this.frameIndex, clip.frames.length - 1)];
    }

    // Продвинуть анимацию на dt секунд. Вызывать в update сцены.
    update(dt) {
      const clip = this.clip;
      if (!clip || !this.playing) return;
      this.time += dt;
      const frameTime = 1 / clip.fps;
      while (this.time >= frameTime) {
        this.time -= frameTime;
        if (this.frameIndex + 1 < clip.frames.length) {
          this.frameIndex++;
        } else if (clip.loop) {
          this.frameIndex = 0;
        } else {
          // Клип кончился: остаёмся на последнем кадре.
          this.time = 0;
          this.playing = false;
          this.finished = true;
          break;
        }
      }
    }

    // Нарисовать текущий кадр. x, y — левый верхний угол.
    // options: flipX, scale — переопределяют настройки спрайта на один вызов.
    draw(renderer, x, y, options) {
      const o = options || {};
      const scale = o.scale === undefined ? this.scale : o.scale;
      const flip = o.flipX === undefined ? this.flipX : !!o.flipX;
      const rect = this.sheet.frameRect(this.frame());
      renderer.frame(
        this.sheet.image, rect.x, rect.y, rect.w, rect.h,
        x, y, rect.w * scale, rect.h * scale, flip);
    }
  }

  Shmel.Assets = Assets;
  Shmel.SpriteSheet = SpriteSheet;
  Shmel.Sprite = Sprite;
})();
