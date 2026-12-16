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
})();
