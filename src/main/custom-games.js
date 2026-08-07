'use strict';

const net = require('net');

const CUSTOM_GAME_ID_PATTERN = /^custom-[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const DEFAULT_ACCENT = '#5b8cff';

function cleanText(value, maximumLength) {
  return typeof value === 'string'
    ? value.replace(/\s+/g, ' ').trim().slice(0, maximumLength)
    : '';
}

function isPrivateIpv4(hostname) {
  const octets = hostname.split('.').map(Number);
  const [first, second] = octets;

  return (
    first === 0 ||
    first === 10 ||
    first === 127 ||
    first >= 224 ||
    (first === 100 && second >= 64 && second <= 127) ||
    (first === 169 && second === 254) ||
    (first === 172 && second >= 16 && second <= 31) ||
    (first === 192 && second === 168)
  );
}

function isPrivateHostname(hostname) {
  const normalized = hostname.toLowerCase().replace(/^\[|\]$/g, '');

  if (
    normalized === 'localhost' ||
    normalized.endsWith('.localhost') ||
    normalized.endsWith('.local')
  ) return true;

  const addressType = net.isIP(normalized);
  if (addressType === 4) return isPrivateIpv4(normalized);
  if (addressType === 6) {
    return (
      normalized === '::' ||
      normalized === '::1' ||
      normalized.startsWith('::ffff:') ||
      normalized.startsWith('fc') ||
      normalized.startsWith('fd') ||
      normalized.startsWith('fe8') ||
      normalized.startsWith('fe9') ||
      normalized.startsWith('fea') ||
      normalized.startsWith('feb')
    );
  }

  return false;
}

function normalizeEntryUrl(rawUrl) {
  const input = cleanText(rawUrl, 2048);
  let parsed;

  try {
    parsed = new URL(input);
  } catch {
    throw new Error('Informe um endereço HTTPS válido para o jogo.');
  }

  if (parsed.protocol !== 'https:') {
    throw new Error('Por segurança, jogos personalizados precisam usar HTTPS.');
  }
  if (parsed.username || parsed.password) {
    throw new Error('O endereço do jogo não pode conter usuário ou senha.');
  }
  if (isPrivateHostname(parsed.hostname)) {
    throw new Error('Endereços locais ou de rede privada não são permitidos.');
  }

  parsed.hash = '';
  return parsed.toString();
}

function initialsFor(name) {
  const words = cleanText(name, 80).split(' ').filter(Boolean);
  const initials = words.slice(0, 3).map((word) => word[0]).join('');
  return (initials || 'JG').toLocaleUpperCase('pt-BR');
}

function normalizeAccent(value) {
  const accent = cleanText(value, 7);
  return /^#[0-9a-f]{6}$/i.test(accent) ? accent.toLowerCase() : DEFAULT_ACCENT;
}

function normalizeCustomGame(input, options = {}) {
  const value = input && typeof input === 'object' ? input : {};
  const name = cleanText(value.name, 80);
  const shortName = cleanText(value.shortName, 32) || name;
  const id = cleanText(options.id || value.id, 50).toLowerCase();

  if (!name) throw new Error('Informe o nome do jogo.');
  if (!shortName) throw new Error('Informe o nome exibido na lateral.');
  if (!CUSTOM_GAME_ID_PATTERN.test(id)) {
    throw new Error('Identificador de jogo personalizado inválido.');
  }

  const entryUrl = normalizeEntryUrl(value.entryUrl);
  const parsed = new URL(entryUrl);
  const existingGames = options.existingGames || {};

  for (const game of Object.values(existingGames)) {
    if (game?.id !== id && game?.origin === parsed.origin) {
      throw new Error('Este endereço já pertence a um jogo cadastrado.');
    }
  }

  return Object.freeze({
    id,
    name,
    shortName,
    origin: parsed.origin,
    entryUrl,
    accent: normalizeAccent(value.accent),
    initials: initialsFor(shortName),
    iconFile: null,
    iconUrl: new URL('/favicon.ico', parsed.origin).toString(),
    custom: true
  });
}

function normalizeStoredCustomGames(value, builtInGames = {}) {
  const stored = Array.isArray(value) ? value.slice(0, 100) : [];
  const games = [];
  const registry = { ...builtInGames };

  for (const item of stored) {
    try {
      if (typeof item?.id === 'string' && registry[item.id]) continue;
      const normalized = normalizeCustomGame(item, {
        id: item?.id,
        existingGames: registry
      });
      games.push(normalized);
      registry[normalized.id] = normalized;
    } catch {}
  }

  return games;
}

module.exports = {
  CUSTOM_GAME_ID_PATTERN,
  isPrivateHostname,
  normalizeEntryUrl,
  normalizeCustomGame,
  normalizeStoredCustomGames
};
