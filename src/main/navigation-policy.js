'use strict';

const GOOGLE_ACCOUNTS_ORIGIN = 'https://accounts.google.com';
const IDLEWORLD_ROOT_DOMAIN = 'idleworld.online';

function parseHttpsUrl(rawUrl) {
  try {
    const url = new URL(rawUrl);
    return url.protocol === 'https:' ? url : null;
  } catch {
    return null;
  }
}

function isSameGameOrigin(game, rawUrl) {
  const url = parseHttpsUrl(rawUrl);
  return Boolean(game?.origin && url?.origin === game.origin);
}

function isGoogleAccountsUrl(rawUrl) {
  return parseHttpsUrl(rawUrl)?.origin === GOOGLE_ACCOUNTS_ORIGIN;
}

function isIdleWorldUrl(rawUrl) {
  const hostname = parseHttpsUrl(rawUrl)?.hostname;
  return Boolean(
    hostname && (
      hostname === IDLEWORLD_ROOT_DOMAIN ||
      hostname.endsWith(`.${IDLEWORLD_ROOT_DOMAIN}`)
    )
  );
}

function isPokeIdleGoogleAuthStartUrl(game, rawUrl) {
  if (game?.id !== 'pokeidleworld') return false;
  if (isGoogleAccountsUrl(rawUrl)) return true;

  const url = parseHttpsUrl(rawUrl);
  if (!url || !isIdleWorldUrl(rawUrl)) return false;

  const authTarget = `${url.hostname}${url.pathname}${url.search}`.toLowerCase();
  return ['google', 'oauth', 'auth', 'login', 'callback'].some((term) =>
    authTarget.includes(term)
  );
}

function isAllowedPokeIdleOAuthNavigation(game, rawUrl) {
  return game?.id === 'pokeidleworld' && (
    isIdleWorldUrl(rawUrl) || isGoogleAccountsUrl(rawUrl)
  );
}

module.exports = {
  GOOGLE_ACCOUNTS_ORIGIN,
  IDLEWORLD_ROOT_DOMAIN,
  isSameGameOrigin,
  isGoogleAccountsUrl,
  isIdleWorldUrl,
  isPokeIdleGoogleAuthStartUrl,
  isAllowedPokeIdleOAuthNavigation
};
