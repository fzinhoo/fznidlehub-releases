'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const {
  CUSTOM_GAME_ID_PATTERN,
  isPrivateHostname,
  normalizeEntryUrl,
  normalizeCustomGame,
  normalizeStoredCustomGames
} = require('../src/main/custom-games');

const project = path.resolve(__dirname, '..');
const main = fs.readFileSync(path.join(project, 'src/main/main.js'), 'utf8');
const preload = fs.readFileSync(
  path.join(project, 'src/preload/shell-preload.js'),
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

const customId = 'custom-123e4567-e89b-42d3-a456-426614174000';
assert.ok(CUSTOM_GAME_ID_PATTERN.test(customId));

const custom = normalizeCustomGame({
  id: customId,
  name: '  Meu   Idle  ',
  shortName: '',
  entryUrl: 'https://game.example/play#account',
  accent: '#ABCDEF'
});

assert.strictEqual(custom.name, 'Meu Idle');
assert.strictEqual(custom.shortName, 'Meu Idle');
assert.strictEqual(custom.entryUrl, 'https://game.example/play');
assert.strictEqual(custom.origin, 'https://game.example');
assert.strictEqual(custom.accent, '#abcdef');
assert.strictEqual(custom.initials, 'MI');
assert.strictEqual(custom.custom, true);
assert.strictEqual(custom.iconFile, null);

assert.strictEqual(normalizeEntryUrl('https://example.com'), 'https://example.com/');
assert.throws(() => normalizeEntryUrl('http://example.com'), /HTTPS/);
assert.throws(() => normalizeEntryUrl('file:///tmp/game.html'), /HTTPS/);
assert.throws(() => normalizeEntryUrl('https://user:pass@example.com'), /usuário/);
assert.throws(() => normalizeEntryUrl('https://localhost/play'), /locais/);
assert.throws(() => normalizeEntryUrl('https://127.0.0.1/play'), /locais/);
assert.throws(() => normalizeEntryUrl('https://10.0.0.4/play'), /locais/);
assert.throws(() => normalizeEntryUrl('https://192.168.1.8/play'), /locais/);
assert.strictEqual(isPrivateHostname('idle.example'), false);

assert.throws(
  () => normalizeCustomGame(custom, {
    id: customId,
    existingGames: {
      builtIn: { id: 'builtIn', origin: 'https://game.example' }
    }
  }),
  /já pertence/
);

const restored = normalizeStoredCustomGames(
  [custom, { ...custom, name: 'Duplicado' }, { ...custom, id: 'not-safe' }],
  {}
);
assert.deepStrictEqual(restored.map((game) => game.id), [customId]);

for (const required of [
  'game:custom-save',
  'game:custom-remove',
  'customGameVersion: 1',
  'normalizeStoredCustomGames',
  'ensureSlotsForAllGames',
  'Abra outro jogo antes de remover este.',
  'Desative o modo 24H deste jogo antes de removê-lo.'
]) {
  assert.ok(main.includes(required), `integração principal ausente: ${required}`);
}

const saveStart = main.indexOf('function saveCustomGame(');
const saveEnd = main.indexOf('function removeCustomGame(', saveStart);
const saveImplementation = main.slice(saveStart, saveEnd);
for (const forbidden of ['createView(', 'destroyView(', 'syncRunningGames(']) {
  assert.ok(
    !saveImplementation.includes(forbidden),
    `cadastrar um jogo não pode chamar ${forbidden}`
  );
}

for (const required of ['saveCustomGame', 'removeCustomGame']) {
  assert.ok(preload.includes(required), `API do preload ausente: ${required}`);
}

for (const required of [
  'customGameForm',
  'customGameName',
  'customGameUrl',
  'customGameAccent',
  'gameCatalogAdd'
]) {
  assert.ok(html.includes(required), `campo da interface ausente: ${required}`);
}

assert.ok(renderer.includes('item.custom === true'));
assert.ok(renderer.includes('state.games[gameId]?.custom === true'));
assert.ok(renderer.includes('sem abrir nenhuma sessão'));

console.log(
  'Verificação concluída: jogos personalizados seguros, isolados e sob demanda.'
);
