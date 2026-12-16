// Блюпринты танкового демо «Шмель».
// Блюпринт — карточка объекта: картинка, размер, команда и список механик.
// Меняйте числа и картинки здесь — игра сразу изменится, код сцены трогать
// не нужно. Картинки загружаются в index.html под этими же именами.
(function () {
  'use strict';

  const Shmel = window.Shmel;

  // --- Танк игрока ---
  // Ездит на стрелках/WASD и джойстике, сам целится в ближайшего врага,
  // стреляет по пробелу, мыши или кнопке «Огонь».
  Shmel.Blueprints.define('playerTank', {
    title: 'Танк игрока',
    image: 'tankPlayer',     // картинка из Assets (tank-player.png)
    size: 24,                // сторона квадрата в пикселях мира
    team: 'player',          // своя команда: по ней отличаем своих и чужих
    rotate: true,            // поворачивать картинку по направлению obj.angle
    mechanics: [
      { type: 'player', speed: 130 },
      { type: 'shoot', bullet: 'shell', cooldown: 0.45, range: 320, damage: 25, auto: false },
      { type: 'health', max: 100 }
    ]
  });

  // --- Враг-танк ---
  // Ездит туда-сюда (патруль) и сам стреляет по игроку, когда тот близко.
  Shmel.Blueprints.define('enemyTank', {
    title: 'Враг-танк',
    image: 'tankEnemy',
    size: 24,
    team: 'enemy',
    rotate: true,
    mechanics: [
      { type: 'patrol', speed: 55, distance: 128, pause: 0.7 },
      { type: 'shoot', bullet: 'shell', cooldown: 1.4, range: 250, damage: 10, auto: true },
      { type: 'health', max: 50 }
    ]
  });

  // --- Снаряд ---
  // Летит по направлению выстрела, бьёт объекты чужой команды и стены.
  // Урон приходит из механики shoot (у игрока 25, у врага 10).
  Shmel.Blueprints.define('shell', {
    title: 'Снаряд',
    image: 'shell',
    size: 8,
    rotate: true,
    layer: 2,                // рисуется поверх танков
    mechanics: [
      { type: 'bullet', speed: 280, damage: 10, lifetime: 2 }
    ]
  });

  // --- Звезда (предмет) ---
  // Исчезает, когда игрок её касается: +10 очков и +15 здоровья.
  Shmel.Blueprints.define('star', {
    title: 'Звезда',
    image: 'star',
    size: 16,
    mechanics: [
      { type: 'pickup', score: 10, heal: 15 }
    ]
  });
})();
