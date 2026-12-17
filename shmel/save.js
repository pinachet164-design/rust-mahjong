// Сохранение «Шмель»: запись и чтение в localStorage под своим ключом.
// Это только копия (кэш) на устройстве. Позже основной прогресс будет жить
// на сервере, поэтому в формате есть версия формата и номер ревизии:
// по ревизии потом можно понять, какая копия новее — на устройстве или на сервере.
(function () {
  'use strict';

  const Shmel = window.Shmel || (window.Shmel = {});

  // Версия формата сохранения. Меняется, если меняется структура записи.
  const FORMAT_VERSION = 1;
  // Префикс ключей в localStorage, чтобы не пересекаться с другими страницами.
  const KEY_PREFIX = 'shmel:save:';

  const Save = {
    FORMAT_VERSION: FORMAT_VERSION,

    // Полный ключ для слота.
    key(slot) {
      return KEY_PREFIX + (slot || 'default');
    },

    // Записать данные в слот.
    // slot    — имя слота (например, 'demo');
    // data    — любые данные, которые сохраняются через JSON;
    // rev     — номер ревизии (целое число, больше — новее).
    // Возвращает true при успехе.
    write(slot, data, rev) {
      const record = {
        v: FORMAT_VERSION,
        rev: Number(rev) || 0,
        savedAt: Date.now(),
        data: data
      };
      try {
        localStorage.setItem(this.key(slot), JSON.stringify(record));
        return true;
      } catch (err) {
        // Хранилище недоступно или переполнено — молча сообщаем об ошибке.
        return false;
      }
    },

    // Прочитать слот. Возвращает { v, rev, savedAt, data } или null,
    // если записи нет, она повреждена или формат незнаком.
    read(slot) {
      let raw;
      try {
        raw = localStorage.getItem(this.key(slot));
      } catch (err) {
        return null;
      }
      if (!raw) return null;

      let record;
      try {
        record = JSON.parse(raw);
      } catch (err) {
        return null;
      }
      if (!record || typeof record !== 'object') return null;
      if (record.v !== FORMAT_VERSION) return null;
      if (typeof record.rev !== 'number' || !isFinite(record.rev)) return null;
      return record;
    },

    // Удалить слот.
    remove(slot) {
      try {
        localStorage.removeItem(this.key(slot));
        return true;
      } catch (err) {
        return false;
      }
    },

    // Сравнить две записи (или просто номера ревизий) по свежести.
    // Возвращает 1, если a новее; -1, если новее b; 0, если равны.
    compareRev(a, b) {
      const ra = typeof a === 'number' ? a : (a ? a.rev : 0) || 0;
      const rb = typeof b === 'number' ? b : (b ? b.rev : 0) || 0;
      if (ra > rb) return 1;
      if (ra < rb) return -1;
      return 0;
    }
  };

  Shmel.Save = Save;

  // Прогресс игры: уровни характеристик (модулей и навыков), очки прокачки
  // и итоги запусков. Хранится в слоте progress:<id игры>.
  // Данные: { levels: { id: уровень }, points, bestScore, wins, losses }.
  const Progress = {
    defaults() {
      return { levels: {}, points: 0, bestScore: 0, wins: 0, losses: 0 };
    },

    // Полный ключ слота прогресса игры.
    slot(projectKey) {
      return 'progress:' + (projectKey || 'game');
    },

    // Прочитать прогресс игры. Нет записи или она повреждена — значения по умолчанию.
    load(projectKey) {
      const out = this.defaults();
      const rec = Save.read(this.slot(projectKey));
      if (!rec || !rec.data || typeof rec.data !== 'object') return out;
      const d = rec.data;
      if (d.levels && typeof d.levels === 'object' && !Array.isArray(d.levels)) {
        for (const id in d.levels) {
          const v = Math.floor(Number(d.levels[id]));
          if (isFinite(v) && v >= 1) out.levels[id] = v;
        }
      }
      const points = Math.floor(Number(d.points));
      if (isFinite(points) && points > 0) out.points = points;
      const best = Number(d.bestScore);
      if (isFinite(best) && best > 0) out.bestScore = best;
      const wins = Math.floor(Number(d.wins));
      if (isFinite(wins) && wins > 0) out.wins = wins;
      const losses = Math.floor(Number(d.losses));
      if (isFinite(losses) && losses > 0) out.losses = losses;
      return out;
    },

    // Записать прогресс игры. Каждая запись увеличивает номер ревизии.
    save(projectKey, progress) {
      const slot = this.slot(projectKey);
      const old = Save.read(slot);
      const rev = (old ? old.rev : 0) + 1;
      return Save.write(slot, progress || this.defaults(), rev);
    },

    // Уровень характеристики из прогресса (не меньше min и не больше max).
    getLevel(progress, statId, start, max) {
      let level = start === undefined ? 1 : start;
      if (progress && progress.levels && progress.levels[statId] !== undefined) {
        const v = Math.floor(Number(progress.levels[statId]));
        if (isFinite(v)) level = v;
      }
      if (max > 0) level = Math.min(max, level);
      return Math.max(1, level);
    },

    // Записать уровень характеристики в прогресс.
    setLevel(progress, statId, level) {
      if (!progress || !statId) return;
      if (!progress.levels || typeof progress.levels !== 'object') progress.levels = {};
      const v = Math.floor(Number(level));
      if (!isFinite(v) || v < 1) return;
      progress.levels[statId] = v;
    },

    // Прибавить очки прокачки (отрицательное число не прибавляем).
    addPoints(progress, amount) {
      if (!progress) return 0;
      const add = Math.floor(Number(amount) || 0);
      if (add > 0) progress.points = Math.max(0, Math.floor(Number(progress.points) || 0)) + add;
      return Math.max(0, Math.floor(Number(progress.points) || 0));
    },

    // Списать очки, если их хватает. Возвращает true при успехе.
    spendPoints(progress, amount) {
      if (!progress) return false;
      const cost = Math.max(0, Math.floor(Number(amount) || 0));
      const have = Math.max(0, Math.floor(Number(progress.points) || 0));
      if (have < cost) return false;
      progress.points = have - cost;
      return true;
    },

    // Удалить прогресс игры.
    reset(projectKey) {
      return Save.remove(this.slot(projectKey));
    }
  };

  Shmel.Progress = Progress;
})();
