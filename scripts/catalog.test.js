'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');

const project = path.resolve(__dirname, '..');
const main = fs.readFileSync(
  path.join(project, 'src/main/main.js'),
  'utf8'
);
const renderer = fs.readFileSync(
  path.join(project, 'src/renderer/renderer.js'),
  'utf8'
);
const html = fs.readFileSync(
  path.join(project, 'src/renderer/index.html'),
  'utf8'
);
const styles = fs.readFileSync(
  path.join(project, 'src/renderer/styles.css'),
  'utf8'
);

const games = [
  ['baiakidle', 'Baiak', 'baiakidle.png'],
  ['dragonballidle', 'Dragonball Idle', 'dragonballidle.svg'],
  ['pokepixel', 'Pixel', 'pokepixel.png'],
  ['pokedream', 'PokeDream', 'pokedream.svg'],
  ['pokehunt', 'PokeHunt', 'pokehunt.png'],
  ['pokeidleworld', 'PokeIdle', 'pokeidleworld.png'],
  ['pokemoon', 'PokeMoon', 'pokemoon.png'],
  ['stonegy', 'Stonegy', 'stonegy.png'],
  ['ultimatepokeidle', 'Ultimate', 'ultimatepokeidle.png']
];

const collator = new Intl.Collator('pt-BR', {
  sensitivity: 'base',
  numeric: true
});
const sortedIds = [...games]
  .sort((left, right) => collator.compare(left[1], right[1]))
  .map(([gameId]) => gameId);

assert.deepStrictEqual(
  sortedIds,
  games.map(([gameId]) => gameId),
  'a lista esperada de jogos deve permanecer em ordem alfabética'
);

for (const [gameId, shortName, iconFile] of games) {
  assert.ok(main.includes(`id: '${gameId}'`), `jogo ausente: ${gameId}`);
  assert.ok(
    main.includes(`shortName: '${shortName}'`),
    `nome curto ausente: ${shortName}`
  );
  assert.ok(
    fs.existsSync(path.join(project, 'assets/games', iconFile)),
    `ícone local ausente: ${iconFile}`
  );
}

const catalogHandlerStart = main.indexOf("ipcMain.handle('game:set-visible'");
const catalogHandlerEnd = main.indexOf(
  "ipcMain.handle('memory:empty-working-sets'",
  catalogHandlerStart
);
assert.ok(catalogHandlerStart >= 0 && catalogHandlerEnd > catalogHandlerStart);

const catalogHandler = main.slice(catalogHandlerStart, catalogHandlerEnd);
for (const forbidden of ['createView(', 'destroyView(', 'syncRunningGames(']) {
  assert.ok(
    !catalogHandler.includes(forbidden),
    `alterar o catálogo não pode chamar ${forbidden}`
  );
}

assert.ok(main.includes('gameCatalogVersion: 2'));
assert.ok(main.includes("value.games?.[gameId]?.keepAlive === true"));
assert.ok(html.includes('id="gameCatalogPanel"'));
assert.ok(html.includes('id="gameCatalogDone"'));
assert.ok(!html.includes('gameCatalogPopover'));
assert.ok(styles.includes('.game-catalog-panel'));
assert.ok(!styles.includes('.game-catalog-popover'));
assert.ok(renderer.includes("menu.hidden = open"));
assert.ok(renderer.includes("$('.shell').classList.toggle('catalog-open', open)"));

console.log('Verificação concluída: catálogo lateral, alfabético e sem ativação de jogos.');
