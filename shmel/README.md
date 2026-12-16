# «Шмель» — браузерный игровой движок

Чистый JavaScript + Canvas 2D, без сборщиков и внешних библиотек.
Этап 1: каркас. Этап 2: касания пальцем и джойстик, спрайты и анимация, звук,
экранные кнопки и меню.

## Как запустить

Открыть `shmel/index.html` в браузере. Можно и через локальный сервер:

```
npx serve shmel
```

## Что где лежит

- `core.js` — игровой цикл (requestAnimationFrame, фиксированный шаг 1/60 с),
  список сцен, переключение сцен, пауза, счётчик FPS.
- `input.js` — клавиатура (зажата / только что нажата), мышь (позиция и клик)
  и касания пальцем в координатах игры. Мышь и каждый палец — указатели
  в `input.pointers` (`'mouse'`, `'touch<номер>'`) с полями `x`, `y`, `down`,
  `justDown` (нажат в этом кадре) и `justUp` (отпущен в этом кадре).
  Первый палец даёт `input.clicked = true` и обновляет `input.mouse.x/y`,
  как нажатие мыши; `input.clickSource` говорит, чем нажали: `'mouse'` или `'touch'`.
- `joystick.js` — виртуальный джойстик для Android. Первый палец в своей зоне
  (по умолчанию левая половина экрана) становится джойстиком: основание
  появляется под пальцем. `joystick.x` и `joystick.y` — наклон от -1 до 1.
- `render.js` — холст с подгонкой под окно, чёткие пиксели, прямоугольник,
  круг, картинка, кадр из таблицы с переворотом (`frame`), текст.
- `sprites.js` — загрузка картинок до старта сцены (`Assets`), таблица кадров
  (`SpriteSheet`) и анимация (`Sprite`).
- `save.js` — запись и чтение в localStorage под ключом `shmel:save:<слот>`.
  Формат: `{ v, rev, savedAt, data }`. Хранит версию формата и номер ревизии.
  Это только копия на устройстве; основной прогресс позже будет на сервере.
- `audio.js` — звук на Web Audio: загрузка коротких звуков, проигрывание
  и остановка, общая громкость, выключение, включение после первого действия.
- `ui.js` — экранные кнопки (`Button`) и меню (`Menu`) на холсте.
  Нажимаются мышью и пальцем.
- `index.html` — демо 640×360: главное меню («Играть», «Звук: вкл/выкл»),
  затем игра: пчела-спрайт летает по стрелкам, WASD или джойстику,
  поворачивается по горизонтали, машет крыльями; кнопка «Пауза» справа
  (слева — джойстик), меню паузы («Продолжить», «В меню»), клавиша P,
  счётчик кадров, кнопка проверки сохранения. Звук: щелчок по клику мыши,
  по кнопкам и при касании джойстика.
- `demo-bee.png` — таблица кадров пчелы для демо: 5 кадров 16×16 в ряд.
- `demo-beep.wav` — короткий звук для демо (0,12 с).

## Подключение в своей игре

```html
<script src="../shmel/core.js"></script>
<script src="../shmel/input.js"></script>
<script src="../shmel/render.js"></script>
<script src="../shmel/sprites.js"></script>
<script src="../shmel/save.js"></script>
<script src="../shmel/audio.js"></script>
<script src="../shmel/joystick.js"></script>
<script src="../shmel/ui.js"></script>
```

Все классы доступны через `window.Shmel`: `Game`, `Input`, `Renderer`,
`Assets`, `SpriteSheet`, `Sprite`, `Save`, `Audio`, `Joystick`, `Button`, `Menu`.

На странице с холстом нужен CSS `canvas { touch-action: none; }`, иначе
браузер на телефоне будет прокручивать страницу пальцем.

Сцена — объект с методами `enter(params, game)`, `onFrame(dt, game)`,
`update(dt, game)`, `render(renderer, game)`, `exit(game)`. Все методы
необязательны. `onFrame` вызывается каждый кадр, даже на паузе (в демо там
ловится клавиша P).

## Виртуальный джойстик

```js
const joystick = new Shmel.Joystick(input, {
  radius: 44,      // радиус основания в точках игры
  knobRadius: 20,  // радиус кружка под пальцем
  deadZone: 0.15,  // мелкое дрожание пальца не двигает игрока
  zone: 'left',    // 'left' | 'right' | 'any' — где ловить палец
  showIdle: true   // показывать основание-подсказку в углу
});

// каждый шаг логики, до чтения:
joystick.update();
player.x += joystick.x * speed * dt;
player.y += joystick.y * speed * dt;

// в конце render сцены:
joystick.render(renderer);
```

`zone: 'left'` оставляет правую половину экрана свободной для кнопок и кликов:
второй палец не мешает джойстику. `joystick.reset()` отпускает джойстик
(например, при переключении сцены).

## Картинки, спрайты и анимация

Загрузка картинок до старта сцены:

```js
Shmel.Assets.load({ bee: 'demo-bee.png', map: 'map.png' }).then(function (images) {
  // images.bee — готовая картинка; она же доступна как Shmel.Assets.get('bee')
  game.addScene('demo', demoScene);
  game.switchScene('demo');
  game.start();
}).catch(function (err) {
  // err.message — какой файл не загрузился
});
```

Таблица кадров — одна картинка, поделённая на клетки одного размера:

```js
const sheet = new Shmel.SpriteSheet(images.bee, {
  frameW: 16, frameH: 16, // размер клетки; cols и rows считаются сами
  margin: 0, spacing: 0   // отступ от края и промежуток между клетками
});
sheet.count;            // всего кадров
sheet.frameRect(0);     // { x, y, w, h } кадра в пикселях картинки
```

Анимация — клипы из кадров таблицы:

```js
const bee = new Shmel.Sprite(sheet, {
  scale: 3,        // увеличение при рисовании
  flipX: false,    // отразить по горизонтали
  clips: {
    fly:  { frames: [0, 1, 2, 3], fps: 12, loop: true },
    hit:  { frames: [4], fps: 1, loop: false },  // без повтора: finished = true
    idle: { frames: [4] }                        // fps по умолчанию 8, loop = true
  },
  clip: 'idle'
});

bee.play('fly');          // включить клип (повторный вызов не сбрасывает кадр)
bee.update(dt);           // двигать анимацию, вызывать в update сцены
bee.draw(renderer, x, y); // нарисовать, x и y — левый верхний угол
bee.draw(renderer, x, y, { flipX: true }); // отражённый кадр на один вызов
bee.frame();              // номер кадра таблицы, который видно сейчас
bee.finished;             // true, если клип без повтора доиграл
bee.stop();               // остановить на текущем кадре
```

Если у клипа не указать `frames`, берутся все кадры таблицы подряд.

## Рисование кадра таблицы напрямую

`Renderer.frame(img, sx, sy, sw, sh, dx, dy, dw, dh, flipX)` рисует часть
картинки (`sx, sy, sw, sh`) в прямоугольник игры (`dx, dy, dw, dh`).
`flipX = true` отражает кадр по горизонтали. Сглаживание всегда выключено.

## Звук

Браузеры не дают запускать звук до первого действия игрока. Поэтому звук
готовится сразу, а включается сам после первого клика, касания или клавиши.

```js
const audio = new Shmel.Audio();
audio.init(); // подготовить звук; включится после первого действия игрока

// Загрузить короткие звуки заранее (до старта сцены):
audio.load({ beep: 'demo-beep.wav', hit: 'hit.wav' }).then(function (buffers) {
  // buffers.beep, buffers.hit — готовые звуки
});

// В игре:
audio.play('beep');                       // проиграть один раз
audio.play('hit', { volume: 0.5 });       // тише
audio.play('hit', { rate: 1.5 });         // быстрее и выше
audio.play('music', { loop: true });      // по кругу
const voice = audio.play('beep');         // ручка: voice.stop() — остановить один звук
audio.stop('music');                      // остановить все звуки с этим именем
audio.stopAll();                          // остановить всё
audio.isPlaying('music');                 // true или false

audio.setVolume(0.5);   // общая громкость от 0 до 1
audio.setMuted(true);   // выключить звук целиком
audio.setMuted(false);  // включить обратно
audio.isUnlocked();     // true, когда браузер уже разрешил звук
audio.destroy();        // остановить всё и освободить ресурсы
```

`play` вернёт `null`, если звук ещё не загружен или браузер пока не разрешил
звук (до первого действия игрока). Такой звук не встаёт в очередь и не
зазвучит неожиданно позже.

`audio.load` принимает и массив: `[{ name: 'beep', src: 'demo-beep.wav' }]`.
Если файл не загрузился или не читается как звук, обещание отклоняется
с текстом `Не удалось загрузить звук: <адрес>`.

## Кнопки и меню

Кнопка — прямоугольник с надписью в точках игры. Нажимается мышью и пальцем:
нажатие засчитывается, если оно началось на кнопке и отпущено на ней же.
Кнопки читают `input.pointers`, поэтому экранная кнопка и джойстик работают
одновременно: джойстик занимает левую половину, кнопки ставьте в правой.

```js
const pauseButton = new Shmel.Button({
  x: 524, y: 294, w: 100, h: 44,   // место и размер в точках игры
  text: 'Пауза',
  onClick: function (button) { game.pause(); }
});

// в update сцены (или в onFrame, если сцена на паузе):
pauseButton.update(input);

// в render сцены:
pauseButton.render(renderer);
```

У кнопки есть `setText('новая надпись')`, `isPressed()` (нажата сейчас),
`reset()` (снять нажатие без вызова `onClick`), свойства `visible` и `enabled`.
Выключенная кнопка (`enabled = false`) рисуется серой и не нажимается.
Цвета и шрифт задаются в настройках: `color`, `hoverColor`, `pressedColor`,
`borderColor`, `textColor`, `font`.

Меню — вертикальный список кнопок. Раскладку считает само (или принимает
готовые `Button`):

```js
const menu = new Shmel.Menu({
  x: 180, y: 190, w: 280, h: 46, gap: 14,
  backdrop: 'rgba(13, 16, 22, 0.72)', // затемнение экрана под меню (необязательно)
  items: [
    { text: 'Продолжить', onClick: function () { game.resume(); } },
    { text: 'В меню', onClick: function () { game.resume(); game.switchScene('menu'); } }
  ]
});

menu.update(input);   // возвращает нажатую кнопку или null
menu.render(renderer);
menu.buttons[0].setText('Новая надпись'); // доступ к кнопкам
menu.hide();  // скрыть и снять нажатия
menu.show();  // показать снова
```

Кнопки и меню удобно обновлять в `onFrame` сцены: он вызывается и на паузе,
когда `update` стоит. Именно так сделано меню паузы в демо.
