'use strict';

const fs = require('fs');
const path = require('path');

function buildFznPokedexScript(logoDataUrl) {
  const coreFile = path.join(__dirname, 'pokemon-analysis-core.js');
  const payloadFile = path.join(__dirname, 'fzn-pokedex.payload.js');
  const core = fs.readFileSync(coreFile, 'utf8');
  const payload = fs.readFileSync(payloadFile, 'utf8').replace(
    '__FZN_LOGO_JSON__',
    JSON.stringify(logoDataUrl || '')
  );

  return `${core}\n${payload}`;
}

module.exports = { buildFznPokedexScript };
