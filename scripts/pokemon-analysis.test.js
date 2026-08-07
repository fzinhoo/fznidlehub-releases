'use strict';

const assert = require('assert');
const {
  QUALITY_LABELS,
  qualityLabelFromValue,
  parsePokemonText,
  parseCaptureText,
  parseCaptureLogRowText,
  normalizeCaptureRow,
  captureSemanticKey
} = require('../src/extensions/pokemon-analysis-core');

assert.deepStrictEqual(QUALITY_LABELS, [
  'Fraco',
  'Comum',
  'Incomum',
  'Rara',
  'Épica',
  'Lendária',
  'Mítica',
  'Antiga',
  'Divina'
]);

for (const [quality, expected] of [
  [0.99, 'Fraco'],
  [1, 'Comum'],
  [1.1, 'Incomum'],
  [1.3, 'Rara'],
  [1.5, 'Épica'],
  [1.7, 'Lendária'],
  [2, 'Mítica'],
  [3, 'Antiga'],
  [4, 'Divina']
]) {
  assert.strictEqual(qualityLabelFromValue(quality), expected);
}

const portugueseTooltip = parsePokemonText(`Ancient Pinsir
Nv. 150
Qualidade ×1,24
Poder 396.977
HP 1.000
Atk 845
Def 732
SpA 410
SpD 690
Vel 501
IV 138/192`);

assert(portugueseTooltip, 'Tooltip em português deveria ser reconhecido.');
assert.strictEqual(portugueseTooltip.name, 'Ancient Pinsir');
assert.strictEqual(portugueseTooltip.level, 150);
assert.strictEqual(portugueseTooltip.quality, 1.24);
assert.strictEqual(portugueseTooltip.stats.specialDefense, 690);
assert.strictEqual(portugueseTooltip.officialIv, 138);

const englishMarketTooltip = parsePokemonText(`Pikachu
Lv. 72
Quality x1.55
Power 87,420
HP 420
Attack 399
Defense 301
Special Attack 455
Special Defense 344
Speed 510
IV: 155/192`);

assert(englishMarketTooltip, 'Tooltip do mercado em inglês deveria ser reconhecido.');
assert.strictEqual(englishMarketTooltip.level, 72);
assert.strictEqual(englishMarketTooltip.qualityLabel, 'Épica');
assert.strictEqual(englishMarketTooltip.stats.speed, 510);

const marketLines = parsePokemonText(`FLAREON Lv.352
Pokémon
Nível 352
IV 112/192
Raridade Rara ×1,37
Poder 4.705
Tipos FOGO
ATRIBUTOS
HP 508 Atq 679 Def 516
Atq. Esp. 701 Def. Esp. 516 Veloc. 517
PREÇO UNITÁRIO
10.000.000 dollars
Comprar Agora`);

assert(marketLines, 'O painel lateral do mercado no modo Linhas deveria ser reconhecido.');
assert.strictEqual(marketLines.name, 'FLAREON');
assert.strictEqual(marketLines.level, 352);
assert.strictEqual(marketLines.quality, 1.37);
assert.strictEqual(marketLines.officialIv, 112);
assert.strictEqual(marketLines.power, 4705);
assert.strictEqual(marketLines.stats.specialAttack, 701);
assert.strictEqual(marketLines.stats.speed, 517);
assert.strictEqual(marketLines.sourceKind, 'market');

const marketCard = parsePokemonText(`Golem Lv.350
Pokémon
Nv350 · IV 139/192
· Épica ×1,52
HP 552 Atq 890 Def 910
Atq. Esp. 494 Def. Esp. 514 Veloc. 485
10.000.000 dollars Comprar`);

assert(marketCard, 'Um Pokémon do mercado no modo Cards deveria ser reconhecido sem Poder.');
assert.strictEqual(marketCard.name, 'Golem');
assert.strictEqual(marketCard.level, 350);
assert.strictEqual(marketCard.quality, 1.52);
assert.strictEqual(marketCard.power, null);
assert.strictEqual(marketCard.stats.attack, 890);
assert.strictEqual(marketCard.stats.specialDefense, 514);

const portugueseCapture = parseCaptureText(
  'Você capturou um Ancient Pinsir Nv.150 • Incomum • IV 138/192 • Ultra Ball'
);
assert(portugueseCapture, 'Captura em português deveria ser reconhecida.');
assert.strictEqual(portugueseCapture.name, 'Ancient Pinsir');
assert.strictEqual(portugueseCapture.level, 150);
assert.strictEqual(portugueseCapture.qualityLabel, 'Incomum');
assert.strictEqual(portugueseCapture.iv, 138);
assert.strictEqual(portugueseCapture.ball, 'Ultra Ball');
assert.strictEqual(portugueseCapture.shiny, false);

const shinyCapture = parseCaptureText(
  'Caught Shiny Pikachu Lv. 35 | Quality x1.75 | IV 166/192 | using Master Ball ✨'
);
assert(shinyCapture, 'Captura shiny em inglês deveria ser reconhecida.');
assert.strictEqual(shinyCapture.name, 'Pikachu');
assert.strictEqual(shinyCapture.qualityLabel, 'Lendária');
assert.strictEqual(shinyCapture.shiny, true);
assert.strictEqual(shinyCapture.ball, 'Master Ball');

const passiveCapture = parseCaptureText(
  'Eevee foi capturado! Nível 28, Rara, IV 120/192, Great Ball'
);
assert(passiveCapture, 'Captura na voz passiva deveria ser reconhecida.');
assert.strictEqual(passiveCapture.name, 'Eevee');
assert.strictEqual(passiveCapture.qualityLabel, 'Rara');

assert.strictEqual(
  parseCaptureText('Fernando escreveu no chat: alguém capturou hoje?'),
  null,
  'Conversa comum do chat não pode virar captura.'
);

const nativeCaptureRow = parseCaptureLogRowText(
  'Geodude Lv.1 Comum · IV 65/192 Ultra Ball 03/08, 00:07',
  new Date(2026, 7, 3, 0, 10).getTime()
);
assert(nativeCaptureRow, 'Uma linha do Log de Capturas nativo deveria ser reconhecida.');
assert.strictEqual(nativeCaptureRow.name, 'Geodude');
assert.strictEqual(nativeCaptureRow.level, 1);
assert.strictEqual(nativeCaptureRow.qualityLabel, 'Comum');
assert.strictEqual(nativeCaptureRow.iv, 65);
assert.strictEqual(nativeCaptureRow.ivMax, 192);
assert.strictEqual(nativeCaptureRow.ball, 'Ultra Ball');
assert.strictEqual(
  nativeCaptureRow.capturedAt,
  new Date(2026, 7, 3, 0, 7).getTime()
);

const secondNativeCaptureRow = parseCaptureLogRowText(
  `Geodude\nLv.1\nIncomum · IV 93/192\nUltra Ball\n03/08, 00:07`,
  new Date(2026, 7, 3, 0, 10).getTime()
);
assert(secondNativeCaptureRow, 'O formato em múltiplas linhas também deveria funcionar.');
assert.strictEqual(secondNativeCaptureRow.qualityLabel, 'Incomum');
assert.strictEqual(secondNativeCaptureRow.iv, 93);

assert.strictEqual(
  parseCaptureLogRowText('Total: 2 Shiny: 0 Normais: 2'),
  null,
  'O resumo do modal não pode virar uma captura.'
);

const apiCapture = normalizeCaptureRow({
  id: 'capture-101',
  at: '2026-08-02T23:08:00.000Z',
  speciesId: 127,
  pokemonName: 'Ancient Pinsir',
  level: 150,
  rarity: 'Incomum',
  iv: 138,
  ivMax: 192,
  ballName: 'Ultra Ball',
  shiny: false
});

assert(apiCapture, 'Uma linha da API de capturas deveria ser normalizada.');
assert.strictEqual(apiCapture.sourceId, 'capture-log:capture-101');
assert.strictEqual(apiCapture.name, 'Ancient Pinsir');
assert.strictEqual(apiCapture.qualityLabel, 'Incomum');
assert.strictEqual(apiCapture.iv, 138);
assert.strictEqual(apiCapture.ball, 'Ultra Ball');

const nestedApiCapture = normalizeCaptureRow({
  captureId: 'capture-102',
  capturedAt: '2026-08-02T23:08:31.000Z',
  pokemon: {
    name: 'Ancient Pinsir',
    speciesId: 127,
    lvl: 150,
    iv: { total: 138 },
    quality: 1.2
  },
  pokeball: { name: 'Ultra Ball' }
});

assert(nestedApiCapture, 'O formato aninhado da API também deveria ser normalizado.');
assert.strictEqual(nestedApiCapture.iv, 138);
assert.strictEqual(nestedApiCapture.qualityLabel, 'Incomum');
assert.strictEqual(nestedApiCapture.ball, 'Ultra Ball');
assert.notStrictEqual(apiCapture.sourceId, nestedApiCapture.sourceId);
assert.strictEqual(
  captureSemanticKey(apiCapture),
  captureSemanticKey({ ...apiCapture }),
  'A mesma captura precisa gerar a mesma chave semântica.'
);

const sparseApiCapture = normalizeCaptureRow({
  at: 1785712111,
  speciesId: 136,
  level: 352,
  iv: '112/192',
  quality: { value: 1.37, label: 'Rara' },
  ball: 4
});

assert(sparseApiCapture, 'Uma linha enxuta da API deveria usar os catálogos do jogo.');
assert.strictEqual(sparseApiCapture.name, 'Pokémon #136');
assert.strictEqual(sparseApiCapture.iv, 112);
assert.strictEqual(sparseApiCapture.ivMax, 192);
assert.strictEqual(sparseApiCapture.quality, 1.37);
assert.strictEqual(sparseApiCapture.qualityLabel, 'Rara');
assert.strictEqual(sparseApiCapture.ball, '');
assert.strictEqual(sparseApiCapture.ballId, 4);
assert.strictEqual(sparseApiCapture.capturedAt, 1785712111000);
assert.strictEqual(sparseApiCapture.sourceId, '');

console.log('Análise Pokémon: parsers e faixas de qualidade aprovados.');
