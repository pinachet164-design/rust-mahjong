// Звук «Шмель»: Web Audio API.
// Короткие звуки загружаются заранее (Audio.load) и хранятся в памяти
// как готовые буферы. Проигрывание — через источник и усилитель (GainNode).
// Браузеры не дают запускать звук до первого действия игрока, поэтому
// Audio.init() создаёт контекст и ждёт первый клик, касание или клавишу,
// после чего сам снимает блокировку.
(function () {
  'use strict';

  const Shmel = window.Shmel || (window.Shmel = {});

  // События, после которых браузер разрешает звук. На телефоне это конец
  // касания (touchend): начало касания (touchstart) Chrome действием не считает.
  const UNLOCK_EVENTS = ['pointerdown', 'touchend', 'mousedown', 'keydown', 'click'];
  // Частота для разбора звуков до включения звуковой системы.
  // Готовый буфер потом сам подстраивается под частоту устройства.
  const DECODE_RATE = 44100;

  class Audio {
    constructor() {
      this.ctx = null;                         // AudioContext, создаётся в init()
      this.master = null;                      // общий усилитель (громкость и выключение)
      this.muted = false;                      // звук выключен целиком
      this.volume = 1;                         // общая громкость от 0 до 1
      this.buffers = Object.create(null);      // имя -> AudioBuffer (загруженный звук)
      this._voices = [];                       // сейчас играющие звуки
      this._unlockHandler = (e) => {
        // pointerdown от пальца действием не считаем — ждём touchend,
        // иначе Chrome пишет предупреждение в консоль (звук ещё не разрешён).
        if (e && e.type === 'pointerdown' && e.pointerType === 'touch') return;
        this._unlock();
      };
      this._listening = false;                 // ждём первое действие игрока
    }

    // Подготовить звук. Можно вызывать сразу при загрузке страницы:
    // звуковая система и звук включатся сами после первого клика,
    // касания или нажатия клавиши.
    init() {
      if (this.ctx || this._listening) return this;
      const Ctor = window.AudioContext || window.webkitAudioContext;
      if (!Ctor) return this; // браузер не умеет Web Audio — звук просто молчит
      // Сам AudioContext создаём только после первого действия игрока,
      // иначе браузер пишет предупреждение в консоль. Пока ждём действие.
      for (let i = 0; i < UNLOCK_EVENTS.length; i++) {
        window.addEventListener(UNLOCK_EVENTS[i], this._unlockHandler, true);
      }
      this._listening = true;
      return this;
    }

    // Создать AudioContext и общий усилитель (вызывается после действия игрока).
    _ensureContext() {
      if (this.ctx) return this.ctx;
      const Ctor = window.AudioContext || window.webkitAudioContext;
      if (!Ctor) return null;
      try {
        this.ctx = new Ctor();
        this.master = this.ctx.createGain();
        this.master.connect(this.ctx.destination);
        this._applyGain();
      } catch (err) {
        this.ctx = null;
        this.master = null;
      }
      return this.ctx;
    }

    // Звук сейчас разрешён браузером и играет в реальном времени.
    isUnlocked() {
      return !!(this.ctx && this.ctx.state === 'running');
    }

    // Попытка снять блокировку звука. Вызывается на первое действие игрока.
    _unlock() {
      const ctx = this._ensureContext();
      if (!ctx) return;
      if (ctx.state === 'running') {
        this._removeUnlockListeners();
        return;
      }
      const self = this;
      try {
        const p = ctx.resume();
        if (p && p.then) {
          p.then(function () {
            if (ctx.state === 'running') self._removeUnlockListeners();
          }, function () { /* попробуем при следующем действии */ });
        }
      } catch (err) { /* попробуем при следующем действии */ }
    }

    _removeUnlockListeners() {
      if (!this._listening) return;
      for (let i = 0; i < UNLOCK_EVENTS.length; i++) {
        window.removeEventListener(UNLOCK_EVENTS[i], this._unlockHandler, true);
      }
      this._listening = false;
    }

    // Загрузить короткие звуки заранее (до старта сцены).
    // list — объект { имя: адрес } или массив [{ name, src }].
    // Promise вернёт объект { имя: AudioBuffer }; буферы же кладутся в buffers.
    load(list) {
      const self = this;
      if (!window.AudioContext && !window.webkitAudioContext) {
        return Promise.reject(new Error('Звук недоступен: браузер не поддерживает Web Audio'));
      }
      if (!this.ctx) this.init();
      const entries = [];
      if (Array.isArray(list)) {
        for (let i = 0; i < list.length; i++) entries.push([list[i].name, list[i].src]);
      } else {
        for (const name in list) entries.push([name, list[name]]);
      }
      return Promise.all(entries.map(function (e) {
        const name = e[0];
        const src = e[1];
        return fetch(src).then(function (res) {
          if (!res.ok) throw new Error('bad status');
          return res.arrayBuffer();
        }).then(function (data) {
          return self._decode(data);
        }).then(function (buffer) {
          self.buffers[name] = buffer;
          return buffer;
        }).catch(function () {
          throw new Error('Не удалось загрузить звук: ' + src);
        });
      })).then(function (buffers) {
        const out = {};
        for (let i = 0; i < entries.length; i++) out[entries[i][0]] = buffers[i];
        return out;
      });
    }

    // Разобрать звук в готовый буфер. Если звуковая система уже есть — в ней,
    // иначе во временном OfflineAudioContext (он не требует действия игрока
    // и не вызывает предупреждений браузера).
    _decode(data) {
      if (this.ctx) return this.ctx.decodeAudioData(data);
      const Offline = window.OfflineAudioContext || window.webkitOfflineAudioContext;
      if (!Offline) return Promise.reject(new Error('Нет декодера звука'));
      const off = new Offline(1, 1, DECODE_RATE);
      return off.decodeAudioData(data);
    }

    // Проиграть звук по имени. options (необязательные):
    //   volume — громкость этого звука от 0 до 1 (1);
    //   rate   — скорость и высота: 1 — как записано, 2 — вдвое быстрее (1);
    //   loop   — повторять по кругу (false).
    // Пока звук заблокирован браузером или звук не загружен, возвращает null.
    // Иначе возвращает ручку { name, stop() } для остановки одного звука.
    play(name, options) {
      const ctx = this.ctx;
      const buffer = this.buffers[name];
      if (!ctx || !buffer || ctx.state !== 'running') return null;

      const o = options || {};
      const volume = o.volume === undefined ? 1 : Math.max(0, Math.min(1, Number(o.volume) || 0));
      const rate = o.rate === undefined ? 1 : Math.max(0.1, Math.min(4, Number(o.rate) || 1));

      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.loop = !!o.loop;
      source.playbackRate.value = rate;

      const gain = ctx.createGain();
      gain.gain.value = volume;
      source.connect(gain);
      gain.connect(this.master);

      const self = this;
      const voice = { name: name, source: source, gain: gain };
      source.onended = function () { self._removeVoice(voice); };
      this._voices.push(voice);
      try {
        source.start(0);
      } catch (err) {
        this._removeVoice(voice);
        return null;
      }
      return {
        name: name,
        stop: function () { self._stopVoice(voice); }
      };
    }

    // Остановить все звуки с этим именем.
    stop(name) {
      for (let i = this._voices.length - 1; i >= 0; i--) {
        if (this._voices[i].name === name) this._stopVoice(this._voices[i]);
      }
    }

    // Остановить все звуки.
    stopAll() {
      for (let i = this._voices.length - 1; i >= 0; i--) {
        this._stopVoice(this._voices[i]);
      }
    }

    // Звук с таким именем сейчас играет.
    isPlaying(name) {
      for (let i = 0; i < this._voices.length; i++) {
        if (this._voices[i].name === name) return true;
      }
      return false;
    }

    _stopVoice(voice) {
      if (this._voices.indexOf(voice) < 0) return;
      try { voice.source.stop(); } catch (err) { /* уже остановлен */ }
      try { voice.source.disconnect(); } catch (err) { /* уже отключён */ }
      this._removeVoice(voice);
    }

    _removeVoice(voice) {
      const i = this._voices.indexOf(voice);
      if (i >= 0) this._voices.splice(i, 1);
    }

    // Включить или выключить звук целиком.
    setMuted(muted) {
      this.muted = !!muted;
      this._applyGain();
    }

    // Общая громкость от 0 до 1.
    setVolume(volume) {
      this.volume = Math.max(0, Math.min(1, Number(volume) || 0));
      this._applyGain();
    }

    _applyGain() {
      if (this.master) this.master.gain.value = this.muted ? 0 : this.volume;
    }

    // Остановить звук и освободить ресурсы (например, при уходе со страницы).
    destroy() {
      this.stopAll();
      this._removeUnlockListeners();
      if (this.ctx && this.ctx.close) {
        try { this.ctx.close(); } catch (err) { /* уже закрыт */ }
      }
      this.ctx = null;
      this.master = null;
    }
  }

  Shmel.Audio = Audio;
})();
