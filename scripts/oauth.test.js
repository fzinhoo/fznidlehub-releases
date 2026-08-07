'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const {
  isSameGameOrigin,
  isGoogleAccountsUrl,
  isIdleWorldUrl,
  isPokeIdleGoogleAuthStartUrl,
  isAllowedPokeIdleOAuthNavigation
} = require('../src/main/navigation-policy');

const project = path.resolve(__dirname, '..');
const main = fs.readFileSync(
  path.join(project, 'src/main/main.js'),
  'utf8'
);
const pokeIdle = {
  id: 'pokeidleworld',
  origin: 'https://poke.idleworld.online'
};
const otherGame = {
  id: 'pokedream',
  origin: 'https://pokedream.com.br'
};

assert.ok(isSameGameOrigin(pokeIdle, 'https://poke.idleworld.online/login'));
assert.ok(!isSameGameOrigin(pokeIdle, 'http://poke.idleworld.online/login'));
assert.ok(!isSameGameOrigin(pokeIdle, 'https://evil.example/login'));
assert.ok(isGoogleAccountsUrl('https://accounts.google.com/o/oauth2/v2/auth'));
assert.ok(!isGoogleAccountsUrl('https://google.example/o/oauth2/v2/auth'));
assert.ok(isIdleWorldUrl('https://auth.idleworld.online/google/callback'));
assert.ok(isIdleWorldUrl('https://api.poke.idleworld.online/oauth/google'));
assert.ok(!isIdleWorldUrl('https://idleworld.online.evil.example/auth'));
assert.ok(
  isPokeIdleGoogleAuthStartUrl(
    pokeIdle,
    'https://poke.idleworld.online/auth/google'
  )
);
assert.ok(
  isPokeIdleGoogleAuthStartUrl(
    pokeIdle,
    'https://accounts.google.com/o/oauth2/v2/auth'
  )
);
assert.ok(
  isPokeIdleGoogleAuthStartUrl(
    pokeIdle,
    'https://auth.idleworld.online/oauth/start'
  )
);
assert.ok(
  !isPokeIdleGoogleAuthStartUrl(
    otherGame,
    'https://accounts.google.com/o/oauth2/v2/auth'
  )
);
assert.ok(
  isAllowedPokeIdleOAuthNavigation(
    pokeIdle,
    'https://poke.idleworld.online/auth/google/callback'
  )
);
assert.ok(
  isAllowedPokeIdleOAuthNavigation(
    pokeIdle,
    'https://accounts.google.com/signin/oauth'
  )
);
assert.ok(
  isAllowedPokeIdleOAuthNavigation(
    pokeIdle,
    'https://api.idleworld.online/auth/google/callback'
  )
);
assert.ok(
  !isAllowedPokeIdleOAuthNavigation(
    pokeIdle,
    'https://mail.google.com/'
  )
);

for (const required of [
  'configurePokeIdleOAuthWindow',
  'openPokeIdleOAuthWindow',
  'overrideBrowserWindowOptions',
  'partition: partitionName(slot.gameId, slot.accountIndex)',
  'isAllowedPokeIdleOAuthNavigation',
  'slot.oauthWindow.close()'
]) {
  assert.ok(main.includes(required), `fluxo OAuth não contém ${required}`);
}

for (const forbidden of [
  'window.WebSocket =',
  'window.fetch =',
  'Page.setWebLifecycleState'
]) {
  assert.ok(!main.includes(forbidden), `proteção 24H proíbe ${forbidden}`);
}

console.log('Verificação concluída: OAuth do PokeIdle isolado por conta.');
