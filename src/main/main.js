'use strict';

const {
  app,
  BrowserWindow,
  WebContentsView,
  ipcMain,
  safeStorage,
  session,
  shell,
  clipboard,
  Menu,
  Tray,
  nativeImage,
  dialog,
  net,
  powerSaveBlocker,
  powerMonitor
} = require('electron');
const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');
const { randomUUID } = require('crypto');
const { buildFznPokedexScript } = require('../extensions/fzn-pokedex');
const {
  buildVisualPerformanceScript
} = require('../extensions/visual-performance');
const {
  isSameGameOrigin,
  isGoogleAccountsUrl,
  isPokeIdleGoogleAuthStartUrl,
  isAllowedPokeIdleOAuthNavigation
} = require('./navigation-policy');
const {
  normalizeCustomGame,
  normalizeStoredCustomGames
} = require('./custom-games');
const { UpdateService } = require('./update-service');
const { LicenseService } = require('./license-service');
const {
  buildVerifiedMemoryHelperCommand,
  materializeMemoryHelper,
  removeMaterializedMemoryHelper
} = require('./memory-helper');

const APP_NAME = 'fzN Idle Hub';
const MAX_ACCOUNTS_PER_GAME = 10;
const DEFAULT_ACCOUNTS_PER_GAME = 1;
const SMOKE_TEST = process.argv.includes('--fzn-smoke-test');

const BUILT_IN_GAMES = Object.freeze({
  pokeidleworld: Object.freeze({
    id: 'pokeidleworld',
    name: 'Poke Idle World',
    shortName: 'PokeIdle',
    origin: 'https://poke.idleworld.online',
    entryUrl: 'https://poke.idleworld.online/login',
    accent: '#5b8cff',
    initials: 'PIW',
    iconFile: 'pokeidleworld.png',
    iconUrl: 'https://poke.idleworld.online/favicon.ico'
  }),
  baiakidle: Object.freeze({
    id: 'baiakidle',
    name: 'Baiak Idle',
    shortName: 'Baiak',
    origin: 'https://baiakidle.com',
    entryUrl: 'https://baiakidle.com/jogar/',
    accent: '#d79a47',
    initials: 'BI',
    iconFile: 'baiakidle.png',
    iconUrl: 'https://baiakidle.com/favicon.ico'
  }),
  dragonballidle: Object.freeze({
    id: 'dragonballidle',
    name: 'Dragonball Idle',
    shortName: 'Dragonball Idle',
    origin: 'https://dragonballidle.online',
    entryUrl: 'https://dragonballidle.online/play',
    accent: '#f08a24',
    initials: 'DBI',
    iconFile: 'dragonballidle.svg',
    iconUrl: 'https://dragonballidle.online/assets/favicon.svg'
  }),
  ultimatepokeidle: Object.freeze({
    id: 'ultimatepokeidle',
    name: 'Ultimate Poke Idle',
    shortName: 'Ultimate',
    origin: 'https://ultimatepokeidle.com',
    entryUrl: 'https://ultimatepokeidle.com/',
    accent: '#8b6cf6',
    initials: 'UPI',
    iconFile: 'ultimatepokeidle.png',
    iconUrl: 'https://ultimatepokeidle.com/favicon.ico'
  }),
  pokemoon: Object.freeze({
    id: 'pokemoon',
    name: 'Idle Poke Moon',
    shortName: 'PokeMoon',
    origin: 'https://idlepokemoon.com.br',
    entryUrl: 'https://idlepokemoon.com.br/',
    accent: '#ef6fa9',
    initials: 'PM',
    iconFile: 'pokemoon.png',
    iconUrl: 'https://idlepokemoon.com.br/favicon.ico'
  }),
  pokepixel: Object.freeze({
    id: 'pokepixel',
    name: 'PokePixel Idle',
    shortName: 'Pixel',
    origin: 'https://pokepixel.nietore.com',
    entryUrl: 'https://pokepixel.nietore.com/play/',
    accent: '#31b6a1',
    initials: 'PX',
    iconFile: 'pokepixel.png',
    iconUrl: 'https://pokepixel.nietore.com/favicon.ico'
  }),
  pokedream: Object.freeze({
    id: 'pokedream',
    name: 'PokeDream',
    shortName: 'PokeDream',
    origin: 'https://pokedream.com.br',
    entryUrl: 'https://pokedream.com.br/',
    accent: '#ee795b',
    initials: 'PD',
    iconFile: 'pokedream.svg',
    iconUrl: null
  }),
  pokehunt: Object.freeze({
    id: 'pokehunt',
    name: 'PokeHunt',
    shortName: 'PokeHunt',
    origin: 'https://pkhunt.online',
    entryUrl: 'https://pkhunt.online/play',
    accent: '#e6a526',
    initials: 'PH',
    iconFile: 'pokehunt.png',
    iconUrl: 'https://pkhunt.online/icon.png'
  }),
  stonegy: Object.freeze({
    id: 'stonegy',
    name: 'Stonegy Online',
    shortName: 'Stonegy',
    origin: 'https://stonegy-online.com',
    entryUrl: 'https://stonegy-online.com/',
    accent: '#8f9b65',
    initials: 'ST',
    iconFile: 'stonegy.png',
    iconUrl: 'https://stonegy-online.com/favicon.ico'
  })
});

function sortedGameIds(games) {
  return Object.freeze(
    Object.keys(games).sort((left, right) =>
      games[left].shortName.localeCompare(
        games[right].shortName,
        'pt-BR',
        { sensitivity: 'base', numeric: true }
      )
    )
  );
}

let GAMES = BUILT_IN_GAMES;
let GAME_IDS = sortedGameIds(GAMES);

function rebuildGameRegistry(customGames = []) {
  GAMES = Object.freeze({
    ...BUILT_IN_GAMES,
    ...Object.fromEntries(customGames.map((game) => [game.id, game]))
  });
  GAME_IDS = sortedGameIds(GAMES);
}

function normalizeVisibleGameIds(value) {
  const requested = Array.isArray(value) ? value : GAME_IDS;
  const requestedSet = new Set(
    requested.filter((gameId) => typeof gameId === 'string' && GAMES[gameId])
  );
  const normalized = GAME_IDS.filter((gameId) => requestedSet.has(gameId));
  return normalized.length > 0 ? normalized : [GAME_IDS[0]];
}

app.setName(APP_NAME);

app.commandLine.appendSwitch('disable-backgrounding-occluded-windows');
app.commandLine.appendSwitch(
  'disable-features',
  [
    'Translate',
    'MediaRouter',
    'BackForwardCache',
    'OptimizationHints',
    'AutofillServerCommunication',
    'InterestFeedContentSuggestions',
    'PasswordManagerOnboarding',
    'CalculateNativeWinOcclusion'
  ].join(',')
);
app.commandLine.appendSwitch('disable-component-update');
app.commandLine.appendSwitch('disable-domain-reliability');
app.commandLine.appendSwitch('disable-sync');
app.commandLine.appendSwitch('force-webrtc-ip-handling-policy', 'disable_non_proxied_udp');
app.commandLine.appendSwitch('disk-cache-size', String(96 * 1024 * 1024));
app.commandLine.appendSwitch('media-cache-size', String(16 * 1024 * 1024));

if (!app.requestSingleInstanceLock()) app.quit();

let windowRef = null;
let tray = null;
let quitting = false;
let activeGameId = 'pokeidleworld';
let selectedAccount = 0;
let layoutMode = 'focus';
let viewRects = [];
let runtimeSettings = null;
let hiddenFor24h = false;
let rendererPage = 'accounts';
let hubWindowFocused = true;
let schedulerTimer = null;
let nextMetricsAt = Number.POSITIVE_INFINITY;
let nextCacheAt = 0;
let nextCpuTargetAt = Number.POSITIVE_INFINITY;
let cacheMaintenancePromise = null;
let lastViewRectsSignature = '';
let processDiagnosticPromise = null;
let processDiagnosticInProgress = false;
let updateService = null;
let licenseService = null;
let licensedRuntimeStarted = false;
let licenseExpiryTimer = null;
let sleepBlockerId = null;

const CPU_TARGET_SAMPLE_MS = 10_000;
const PROCESS_DIAGNOSTIC_SAMPLE_MS = 5_000;
const cpuTargetState = {
  samples: [],
  average: 0,
  stage: 0,
  highStreak: 0,
  lowStreak: 0,
  updatedAt: 0
};

const cacheStats = {
  totalBytes: 0,
  byGame: {},
  updatedAt: 0,
  reclaimedBytes: 0
};

const slots = new Map();
const configuredPartitions = new Set();

function slotKey(gameId, accountIndex) {
  return `${gameId}:${accountIndex}`;
}

function createSlotState(gameId, accountIndex) {
  return {
    gameId,
    accountIndex,
    view: null,
    oauthWindow: null,
    enabled: accountIndex === 0,
    loaded: false,
    muted: true,
    visualEco: true,
    zoomLevel: 1,
    cssKey: null,
    performanceCssKey: null,
    performanceSignature: '',
    performanceRevision: 0,
    performanceApplyPromise: null,
    layoutVisible: null,
    layoutBounds: null,
    cacheTouched: false,
    inactiveSince: 0,
    lastCacheCleanupAt: 0,
    status: 'disabled',
    recoveryTimer: null,
    recoveryAttempts: 0,
    recoveryWindowStart: 0
  };
}

function ensureSlotsForAllGames() {
  for (const gameId of GAME_IDS) {
    const accountCount = runtimeSettings?.games?.[gameId]?.accountCount || DEFAULT_ACCOUNTS_PER_GAME;
    for (let index = 0; index < accountCount; index++) {
      const key = slotKey(gameId, index);
      if (!slots.has(key)) {
        slots.set(key, createSlotState(gameId, index));
      }
    }
    // Remove slots that exceed the account count
    for (let index = accountCount; index < MAX_ACCOUNTS_PER_GAME; index++) {
      const key = slotKey(gameId, index);
      if (slots.has(key)) {
        const slot = slots.get(key);
        if (slot.view) destroyView(gameId, index);
        slots.delete(key);
      }
    }
  }
}

ensureSlotsForAllGames();

function getSlot(gameId, accountIndex) {
  return slots.get(slotKey(gameId, accountIndex));
}

function userDataFile(name) {
  return path.join(app.getPath('userData'), name);
}

function requireValidLicense() {
  const status = licenseService?.getStatus();
  if (!status?.valid) {
    const error = new Error(status?.message || 'Uma licença válida é necessária para usar o Hub.');
    error.code = status?.errorCode || 'LICENSE_REQUIRED';
    throw error;
  }
  return status;
}

function atomicWriteJson(file, value) {
  const temporary = `${file}.tmp`;
  fs.writeFileSync(temporary, JSON.stringify(value, null, 2), 'utf8');
  fs.renameSync(temporary, file);
}

function gameDefaults() {
  return Object.fromEntries(
    GAME_IDS.map((gameId) => [
      gameId,
      {
        accountCount: DEFAULT_ACCOUNTS_PER_GAME,
        labels: ['Conta 1'],
        enabled: [true],
        muted: [true],
        visualEco: [true],
        zoomLevels: [1],
        selectedAccount: 0,
        keepAlive: false,
        performanceMode: 'safe',
        targetFps: 30
      }
    ])
  );
}

function defaultSettings() {
  return {
    activeGameId: 'pokeidleworld',
    gameCatalogVersion: 2,
    customGameVersion: 1,
    customGames: GAME_IDS.map((gameId) => GAMES[gameId]).filter(
      (game) => game.custom === true
    ),
    visibleGameIds: ['pokeidleworld'],
    layoutMode: 'focus',
    closeToTray: true,
    startHidden: false,
    background24h: true,
    backgroundCpuMode: 'compatibility',
    pauseToolsWhenHidden: true,
    autoEcoOnBlur: false,
    autoEcoFps: 20,
    cpuTargetVersion: 2,
    cpuTargetEnabled: false,
    cpuTargetPercent: 15,
    justPokedexEnabled: true,
    compactPerformanceCards: false,
    cachePolicy: 'balanced',
    games: gameDefaults()
  };
}

function normalizeGameSettings(gameId, value = {}) {
  const defaults = gameDefaults()[gameId];
  const accountCount = Math.max(1, Math.min(MAX_ACCOUNTS_PER_GAME, Number(value.accountCount) || DEFAULT_ACCOUNTS_PER_GAME));
  const defaultLabels = Array.from({ length: accountCount }, (_, i) => `Conta ${i + 1}`);
  const defaultEnabled = Array.from({ length: accountCount }, (_, i) => i === 0);
  const defaultMuted = Array.from({ length: accountCount }, () => true);
  const defaultVisualEco = Array.from({ length: accountCount }, () => true);
  const defaultZoomLevels = Array.from({ length: accountCount }, () => 1);

  return {
    accountCount,
    labels: defaultLabels.map((fallback, index) =>
      typeof value.labels?.[index] === 'string'
        ? value.labels[index].trim().slice(0, 60) || fallback
        : fallback
    ),
    enabled: defaultEnabled.map((fallback, index) =>
      typeof value.enabled?.[index] === 'boolean'
        ? value.enabled[index]
        : fallback
    ),
    muted: defaultMuted.map((fallback, index) =>
      typeof value.muted?.[index] === 'boolean'
        ? value.muted[index]
        : fallback
    ),
    visualEco: defaultVisualEco.map((fallback, index) =>
      typeof value.visualEco?.[index] === 'boolean'
        ? value.visualEco[index]
        : fallback
    ),
    zoomLevels: defaultZoomLevels.map((fallback, index) => {
      const zoom = Number(value.zoomLevels?.[index]);
      return Number.isFinite(zoom) && zoom >= 0.5 && zoom <= 2
        ? Math.round(zoom * 100) / 100
        : fallback;
    }),
    selectedAccount:
      Number.isInteger(value.selectedAccount) &&
      value.selectedAccount >= 0 &&
      value.selectedAccount < accountCount
        ? value.selectedAccount
        : 0,
    keepAlive: Boolean(value.keepAlive),
    performanceMode:
      GAMES[gameId]?.custom === true && value.performanceMode === 'experimental'
        ? 'safe'
        : ['normal', 'safe', 'experimental'].includes(value.performanceMode)
          ? value.performanceMode
          : 'safe',
    targetFps:
      Number.isFinite(Number(value.targetFps)) &&
      Number(value.targetFps) >= 2 &&
      Number(value.targetFps) <= 60
        ? Math.round(Number(value.targetFps))
        : 30
  };
}

function loadSettings() {
  let value = {};

  try {
    value = JSON.parse(
      fs.readFileSync(userDataFile('settings-v3.json'), 'utf8')
    );
  } catch {}

  const customGames = normalizeStoredCustomGames(
    value.customGames,
    BUILT_IN_GAMES
  );
  rebuildGameRegistry(customGames);
  ensureSlotsForAllGames();

  const defaults = defaultSettings();

  try {
    const requestedActiveGameId = GAMES[value.activeGameId]
      ? value.activeGameId
      : defaults.activeGameId;
    const requestedVisibleGameIds = Number(value.gameCatalogVersion) >= 2
      ? value.visibleGameIds
      : [
          requestedActiveGameId,
          ...GAME_IDS.filter((gameId) => value.games?.[gameId]?.keepAlive === true)
        ];
    const visibleGameIds = normalizeVisibleGameIds([
      ...(Array.isArray(requestedVisibleGameIds) ? requestedVisibleGameIds : []),
      requestedActiveGameId
    ]);

    const normalized = {
      ...defaults,
      ...value,
      activeGameId: requestedActiveGameId,
      gameCatalogVersion: 2,
      customGameVersion: 1,
      customGames,
      visibleGameIds,
      layoutMode: value.layoutMode === 'grid' ? 'grid' : 'focus',
      backgroundCpuMode: 'compatibility',
      cpuTargetVersion: 2,
      cpuTargetEnabled:
        Number(value.cpuTargetVersion) >= 2
          ? Boolean(value.cpuTargetEnabled)
          : false,
      cpuTargetPercent: Math.max(
        5,
        Math.min(50, Math.round(Number(value.cpuTargetPercent) || 15))
      ),
      compactPerformanceCards: Boolean(value.compactPerformanceCards),
      cachePolicy: ['compact', 'balanced', 'persistent'].includes(
        value.cachePolicy
      )
        ? value.cachePolicy
        : defaults.cachePolicy,
      games: Object.fromEntries(
        GAME_IDS.map((gameId) => [
          gameId,
          normalizeGameSettings(gameId, value.games?.[gameId])
        ])
      )
    };

    delete normalized.analyzerEnabled;
    delete normalized.analyzerIntervalSeconds;
    return normalized;
  } catch {
    return defaults;
  }
}

function saveSettings() {
  runtimeSettings.activeGameId = activeGameId;
  runtimeSettings.layoutMode = layoutMode;

  for (const gameId of GAME_IDS) {
    const gameSettings = runtimeSettings.games[gameId];
    const accountCount = gameSettings.accountCount || DEFAULT_ACCOUNTS_PER_GAME;
    gameSettings.selectedAccount =
      gameId === activeGameId
        ? selectedAccount
        : gameSettings.selectedAccount;

    for (let index = 0; index < accountCount; index++) {
      const slot = getSlot(gameId, index);
      if (slot) {
        gameSettings.enabled[index] = slot.enabled;
        gameSettings.muted[index] = slot.muted;
        gameSettings.visualEco[index] = slot.visualEco;
        gameSettings.zoomLevels[index] = slot.zoomLevel;
      }
    }
  }

  atomicWriteJson(userDataFile('settings-v3.json'), runtimeSettings);
  return runtimeSettings;
}

function secureStorageRequired() {
  if (!safeStorage.isEncryptionAvailable()) {
    throw new Error(
      'A criptografia do sistema não está disponível. As credenciais não serão salvas.'
    );
  }
}

function credentialsFile(gameId) {
  return userDataFile(`credentials-${gameId}.bin`);
}

function sanitizeCredentials(input, accountCount = DEFAULT_ACCOUNTS_PER_GAME) {
  if (!Array.isArray(input)) throw new Error('Formato de credenciais inválido.');

  const count = Math.max(1, Math.min(MAX_ACCOUNTS_PER_GAME, accountCount));
  return Array.from({ length: count }, (_, index) => {
    const value = input[index] && typeof input[index] === 'object'
      ? input[index]
      : {};

    return {
      slot: index,
      username:
        typeof value.username === 'string'
          ? value.username.trim().slice(0, 320)
          : '',
      password:
        typeof value.password === 'string'
          ? value.password.slice(0, 1024)
          : ''
    };
  });
}

function writeCredentialsFile(gameId, credentials) {
  const target = credentialsFile(gameId);
  const temporary = `${target}.tmp`;
  fs.writeFileSync(
    temporary,
    safeStorage.encryptString(JSON.stringify(credentials)),
    { flag: 'w' }
  );
  fs.renameSync(temporary, target);
}

function loadCredentialsInternal(gameId) {
  secureStorageRequired();
  const file = credentialsFile(gameId);
  const accountCount = runtimeSettings.games[gameId]?.accountCount || DEFAULT_ACCOUNTS_PER_GAME;

  if (!fs.existsSync(file)) return sanitizeCredentials([], accountCount);

  try {
    const parsed = JSON.parse(
      safeStorage.decryptString(fs.readFileSync(file))
    );
    const credentials = sanitizeCredentials(parsed, accountCount);

    if (
      parsed.some(
        (item) =>
          item &&
          typeof item === 'object' &&
          Object.hasOwn(item, 'label')
      )
    ) {
      try {
        writeCredentialsFile(gameId, credentials);
      } catch {}
    }

    return credentials;
  } catch {
    try {
      fs.copyFileSync(file, `${file}.unreadable-${Date.now()}.bak`);
    } catch {}
    throw new Error('As credenciais deste jogo não puderam ser descriptografadas.');
  }
}

function saveCredentialsInternal(gameId, input) {
  secureStorageRequired();

  const accountCount = runtimeSettings.games[gameId]?.accountCount || DEFAULT_ACCOUNTS_PER_GAME;
  const incoming = sanitizeCredentials(input, accountCount);
  let previous = sanitizeCredentials([], accountCount);

  try {
    previous = loadCredentialsInternal(gameId);
  } catch {}

  const merged = incoming.map((item, index) => ({
    ...item,
    username: item.username || previous[index]?.username || '',
    password: item.password || previous[index]?.password || ''
  }));

  writeCredentialsFile(gameId, merged);

  return merged.map(({ username, password, ...visible }) => ({
    ...visible,
    hasUsername: Boolean(username),
    hasPassword: Boolean(password)
  }));
}

function isAllowedGameUrl(gameId, rawUrl) {
  return isSameGameOrigin(GAMES[gameId], rawUrl);
}

function openExternalSafe(rawUrl) {
  try {
    const url = new URL(rawUrl);
    if (url.protocol === 'https:' || url.protocol === 'http:') {
      void shell.openExternal(url.toString());
    }
  } catch {}
}

function partitionName(gameId, accountIndex) {
  return `persist:fzn-${gameId}-account-${accountIndex + 1}`;
}

function configureSession(gameId, accountIndex) {
  const partition = partitionName(gameId, accountIndex);
  const ses = session.fromPartition(partition);

  if (configuredPartitions.has(partition)) return ses;
  configuredPartitions.add(partition);

  const proxyConfig = runtimeSettings.games[gameId]?.proxies?.[accountIndex];
  if (proxyConfig?.host) {
    const proxyRules = `${proxyConfig.host}:${proxyConfig.port}`;
    ses.setProxy({ proxyRules }, () => {});
  }

  ses.setPermissionRequestHandler((_contents, _permission, callback) => {
    callback(false);
  });
  ses.setPermissionCheckHandler(() => false);
  ses.on('will-download', (event) => event.preventDefault());

  return ses;
}

function pokeIdleOAuthWindowOptions(slot) {
  return {
    title: 'Entrar com Google — Poke Idle World',
    width: 520,
    height: 720,
    minWidth: 420,
    minHeight: 560,
    parent: windowRef,
    modal: false,
    show: false,
    autoHideMenuBar: true,
    backgroundColor: '#0b0e14',
    icon: path.join(__dirname, '..', '..', 'assets', 'icon.png'),
    webPreferences: {
      partition: partitionName(slot.gameId, slot.accountIndex),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      webSecurity: true,
      allowRunningInsecureContent: false,
      spellcheck: false,
      devTools: false,
      backgroundThrottling: false
    }
  };
}

function configurePokeIdleOAuthWindow(slot, authWindow) {
  if (!authWindow || authWindow.isDestroyed()) return;

  if (
    slot.oauthWindow &&
    slot.oauthWindow !== authWindow &&
    !slot.oauthWindow.isDestroyed()
  ) {
    slot.oauthWindow.close();
  }

  slot.oauthWindow = authWindow;
  const contents = authWindow.webContents;
  let visitedGoogle = isGoogleAccountsUrl(contents.getURL());
  let completionTimer = null;
  let parentRefreshed = false;

  const refreshParent = () => {
    if (parentRefreshed) return;
    parentRefreshed = true;

    const parentContents = slot.view?.webContents;
    if (
      parentContents &&
      !parentContents.isDestroyed() &&
      isAllowedGameUrl(slot.gameId, parentContents.getURL())
    ) {
      parentContents.reload();
    }
  };

  const finishWhenReturned = () => {
    if (
      !visitedGoogle ||
      !isAllowedGameUrl(slot.gameId, contents.getURL()) ||
      completionTimer
    ) return;

    completionTimer = setTimeout(() => {
      completionTimer = null;
      refreshParent();
      if (!authWindow.isDestroyed()) authWindow.close();
    }, 600);
  };

  const guard = (event, url) => {
    if (isAllowedPokeIdleOAuthNavigation(GAMES[slot.gameId], url)) {
      if (isGoogleAccountsUrl(url)) visitedGoogle = true;
      return;
    }

    event.preventDefault();
    openExternalSafe(url);
  };

  contents.setWindowOpenHandler(({ url }) => {
    if (isAllowedPokeIdleOAuthNavigation(GAMES[slot.gameId], url)) {
      void contents.loadURL(url);
    } else {
      openExternalSafe(url);
    }
    return { action: 'deny' };
  });

  contents.on('will-navigate', guard);
  contents.on('will-redirect', guard);
  contents.on('did-navigate', (_event, url) => {
    if (isGoogleAccountsUrl(url)) visitedGoogle = true;
    finishWhenReturned();
  });
  contents.on('did-finish-load', finishWhenReturned);

  authWindow.on('closed', () => {
    if (completionTimer) clearTimeout(completionTimer);
    if (slot.oauthWindow === authWindow) slot.oauthWindow = null;
    refreshParent();
  });

  authWindow.show();
}

function openPokeIdleOAuthWindow(slot, url) {
  if (slot.oauthWindow && !slot.oauthWindow.isDestroyed()) {
    slot.oauthWindow.show();
    slot.oauthWindow.focus();
    return;
  }

  const authWindow = new BrowserWindow(pokeIdleOAuthWindowOptions(slot));
  configurePokeIdleOAuthWindow(slot, authWindow);
  void authWindow.loadURL(url);
}

function guardNavigation(slot) {
  const contents = slot.view.webContents;

  contents.setWindowOpenHandler(({ url }) => {
    if (isPokeIdleGoogleAuthStartUrl(GAMES[slot.gameId], url)) {
      return {
        action: 'allow',
        overrideBrowserWindowOptions: pokeIdleOAuthWindowOptions(slot)
      };
    }

    if (isAllowedGameUrl(slot.gameId, url)) {
      void contents.loadURL(url);
    } else {
      openExternalSafe(url);
    }
    return { action: 'deny' };
  });

  contents.on('did-create-window', (authWindow, details) => {
    if (isPokeIdleGoogleAuthStartUrl(GAMES[slot.gameId], details.url)) {
      configurePokeIdleOAuthWindow(slot, authWindow);
      return;
    }

    authWindow.close();
  });

  const guard = (event, url) => {
    if (isAllowedGameUrl(slot.gameId, url)) return;

    event.preventDefault();
    if (isAllowedPokeIdleOAuthNavigation(GAMES[slot.gameId], url)) {
      openPokeIdleOAuthWindow(slot, url);
      return;
    }

    openExternalSafe(url);
  };

  contents.on('will-navigate', guard);
  contents.on('will-redirect', guard);
}

async function updateVisualEco(slot) {
  if (!slot.view || slot.view.webContents.isDestroyed()) return;

  if (!slot.visualEco) {
    if (slot.cssKey) {
      try {
        await slot.view.webContents.removeInsertedCSS(slot.cssKey);
      } catch {}
      slot.cssKey = null;
    }
    return;
  }

  if (slot.cssKey) return;

  const gameSpecificCss = slot.gameId === 'baiakidle'
    ? `
      :is(
        .card,
        .panel,
        .accordion-item,
        details,
        [class*="analyzer" i],
        [class*="accordion" i] > *
      ) {
        content-visibility: auto !important;
        contain-intrinsic-size: auto 180px !important;
      }
    `
    : '';

  slot.cssKey = await slot.view.webContents.insertCSS(`
    *, *::before, *::after {
      animation-duration: 0.001ms !important;
      animation-iteration-count: 1 !important;
      transition-duration: 0.001ms !important;
      scroll-behavior: auto !important;
    }

    [class*="chat" i], [id*="chat" i],
    [class*="chat" i] *, [id*="chat" i] * {
      animation-duration: revert !important;
      animation-iteration-count: revert !important;
      transition-duration: revert !important;
      caret-color: auto !important;
    }

    ${gameSpecificCss}
  `);
}

function visibleSlotState(slot) {
  return {
    gameId: slot.gameId,
    accountIndex: slot.accountIndex,
    enabled: slot.enabled,
    loaded: slot.loaded,
    muted: slot.muted,
    visualEco: slot.visualEco,
    zoomLevel: slot.zoomLevel,
    status: slot.status,
    url: slot.view?.webContents.getURL() || ''
  };
}

function sendSlotState(slot, extra = {}) {
  if (!windowRef || windowRef.isDestroyed()) return;
  windowRef.webContents.send('account:state', {
    ...visibleSlotState(slot),
    ...extra
  });
}




function fznLogoDataUrl() {
  try {
    const icon = fs.readFileSync(
      path.join(__dirname, '..', '..', 'assets', 'icon.png')
    );
    return `data:image/png;base64,${icon.toString('base64')}`;
  } catch {
    return '';
  }
}

async function installFznPokedex(slot) {
  if (
    slot.gameId !== 'pokeidleworld' ||
    runtimeSettings.justPokedexEnabled === false ||
    !slot.view ||
    slot.view.webContents.isDestroyed()
  ) return;

  try {
    const alreadyLoaded = await slot.view.webContents.executeJavaScript(
      'Boolean(window.__FZN_POKEDEX_V8__)',
      true
    );
    if (alreadyLoaded) return;

    const source = buildFznPokedexScript(fznLogoDataUrl());
    await slot.view.webContents.executeJavaScript(
      `${source}\n//# sourceURL=fzn-pokedex.js`,
      true
    );
    sendSlotState(slot, { justPokedex: 'ready' });
  } catch (error) {
    sendSlotState(slot, {
      justPokedex: 'error',
      justPokedexError: error?.message || String(error)
    });
  }
}

async function installPokeIdleEntryTweaks(slot) {
  if (
    slot.gameId !== 'pokeidleworld' ||
    !slot.view ||
    slot.view.webContents.isDestroyed()
  ) return;

  try {
    await slot.view.webContents.executeJavaScript(`
      (() => {
        const key = '__FZN_PIW_ENTRY_TWEAKS_V1__';
        const previous = window[key];
        const now = Date.now();

        if (previous && previous.expiresAt > now && !previous.closed) {
          return { installed: true, reused: true };
        }

        try { previous?.observer?.disconnect(); } catch {}
        try { clearTimeout(previous?.timeout); } catch {}
        try { clearTimeout(previous?.scanTimer); } catch {}

        const normalize = (value) => String(value || '')
          .normalize('NFD')
          .replace(/[\\u0300-\\u036f]/g, '')
          .replace(/\\s+/g, ' ')
          .trim()
          .toLowerCase();

        const state = {
          observer: null,
          timeout: 0,
          scanTimer: 0,
          expiresAt: now + 30_000,
          closed: false
        };
        window[key] = state;

        const finish = () => {
          state.closed = true;
          try { state.observer?.disconnect(); } catch {}
          try { clearTimeout(state.timeout); } catch {}
          try { clearTimeout(state.scanTimer); } catch {}
        };

        const isDiamondOffer = (element) => {
          if (!(element instanceof HTMLElement)) return false;

          const text = normalize(element.innerText || element.textContent);
          const media = Array.from(element.querySelectorAll('img'))
            .map((image) => normalize(
              (image.alt || '') + ' ' + (image.getAttribute('src') || '')
            ))
            .join(' ');
          const content = text + ' ' + media;

          const mentionsDiamonds = /\\b(diamond|diamonds|diamante|diamantes)\\b/
            .test(content);
          const isCommercial = /\\b(buy|purchase|recharge|top ?up|offer|sale|promo|promotion|package|pack|shop|store|comprar|compre|compra|oferta|promocao|pacote|recarga|recarregue|loja|pix)\\b|r\\$/
            .test(content);

          return mentionsDiamonds && isCommercial;
        };

        const closeOffer = (element) => {
          const buttons = Array.from(element.querySelectorAll(
            'button, [role="button"]'
          ));
          const closeButton = buttons.find((button) => {
            const label = normalize(
              (button.getAttribute('aria-label') || '') + ' ' +
              (button.getAttribute('title') || '') + ' ' +
              (button.textContent || '')
            );
            return /^(x|×|close|fechar)$/.test(label) ||
              /\\b(close|fechar)\\b/.test(label);
          });

          if (closeButton) closeButton.click();
          else element.remove();

          finish();
          return true;
        };

        const scan = () => {
          const candidates = document.querySelectorAll([
            '[role="dialog"]',
            'dialog',
            '[class*="modal" i]',
            '[class*="popup" i]',
            '[class*="overlay" i]'
          ].join(','));

          for (const candidate of candidates) {
            if (isDiamondOffer(candidate)) return closeOffer(candidate);
          }

          return false;
        };

        if (!scan() && document.documentElement) {
          state.observer = new MutationObserver(() => {
            if (state.scanTimer) return;
            state.scanTimer = setTimeout(() => {
              state.scanTimer = 0;
              scan();
            }, 250);
          });
          state.observer.observe(document.documentElement, {
            childList: true,
            subtree: true
          });
          state.timeout = setTimeout(finish, 30_000);
        }

        return { installed: true, reused: false };
      })();
    `, true);
  } catch {}
}

async function resumePokeIdleChat(slot, focusView = false) {
  if (
    slot.gameId !== 'pokeidleworld' ||
    !slot.view ||
    slot.view.webContents.isDestroyed()
  ) return;

  try {
    if (focusView) slot.view.webContents.focus();
    await slot.view.webContents.executeJavaScript(`
      (() => {
        for (const element of document.querySelectorAll(
          '[data-fzn-hidden="1"][class*="chat" i], ' +
          '[data-fzn-hidden="1"][id*="chat" i]'
        )) {
          element.style.removeProperty('display');
          element.removeAttribute('data-fzn-hidden');
        }

        window.dispatchEvent(new Event('focus'));
        window.dispatchEvent(new Event('resize'));
        document.dispatchEvent(new Event('visibilitychange'));
        return true;
      })();
    `, true);
  } catch {}
}

async function forceViewRepaint(slot) {
  if (!slot?.view || slot.view.webContents.isDestroyed()) return;
  try {
    await slot.view.webContents.executeJavaScript(`
      (() => {
        for (const style of document.querySelectorAll(
          '[data-fzn-paint-suppression="1"]'
        )) style.remove();
        document.documentElement.style.removeProperty('visibility');
        document.body.style.removeProperty('visibility');
        window.dispatchEvent(new Event('focus'));
        window.dispatchEvent(new Event('resize'));
        document.dispatchEvent(new Event('visibilitychange'));
        return true;
      })();
    `, true);
  } catch {}

  // Re-apply performance profile with correct suppressPaint setting
  void applyPerformanceProfile(slot);
}

function reloadPokeIdleViews() {
  const accountCount = runtimeSettings.games.pokeidleworld?.accountCount || DEFAULT_ACCOUNTS_PER_GAME;
  for (let index = 0; index < accountCount; index++) {
    const slot = getSlot('pokeidleworld', index);
    if (slot?.view && !slot.view.webContents.isDestroyed()) {
      slot.view.webContents.reload();
    }
  }
}

function gameShouldRun(gameId) {
  return (
    gameId === activeGameId ||
    Boolean(runtimeSettings.games[gameId].keepAlive)
  );
}

function syncRunningGames() {
  requireValidLicense();
  for (const gameId of GAME_IDS) {
    const shouldRun = gameShouldRun(gameId);
    const accountCount = runtimeSettings.games[gameId]?.accountCount || DEFAULT_ACCOUNTS_PER_GAME;

    for (let index = 0; index < accountCount; index++) {
      const slot = getSlot(gameId, index);

      if (shouldRun && slot.enabled) {
        createView(gameId, index);
      } else if (!shouldRun && slot.view) {
        destroyView(gameId, index);
      }
    }
  }

  applyViewLayout();
}



function supportsFrameLimiter(gameId) {
  return GAMES[gameId]?.custom !== true;
}

function cpuTargetFpsCap(slot) {
  if (
    runtimeSettings.cpuTargetEnabled === false ||
    cpuTargetState.stage < 1 ||
    !supportsFrameLimiter(slot.gameId)
  ) return null;

  const foreground = !hiddenFor24h && slot.layoutVisible === true;
  if (foreground) return null;

  const caps = {
    1: 15,
    2: 10,
    3: 5
  };
  return caps[Math.min(3, cpuTargetState.stage)];
}

function effectivePerformanceProfile(slot) {
  const settings = runtimeSettings.games[slot.gameId];
  let mode = settings.performanceMode || 'safe';

  // Fixed FPS limits per mode
  const modeFps = {
    normal: null,    // Sem limite
    safe: 45,        // 45 FPS
    experimental: 30 // 30 FPS
  };

  let targetFps = modeFps[mode] ?? 45;
  let limiterAlreadyActive = mode === 'experimental' || mode === 'safe';

  if (mode === 'experimental' && !supportsFrameLimiter(slot.gameId)) {
    mode = 'safe';
    targetFps = 45;
    limiterAlreadyActive = true;
  }

  if (
    runtimeSettings.autoEcoOnBlur === true &&
    !hubWindowFocused &&
    !hiddenFor24h &&
    supportsFrameLimiter(slot.gameId)
  ) {
    mode = 'experimental';
    limiterAlreadyActive = true;
    targetFps = 30;
  }

  const cpuTargetCap = cpuTargetFpsCap(slot);
  if (cpuTargetCap !== null) {
    mode = 'experimental';
    targetFps = limiterAlreadyActive
      ? Math.min(targetFps, cpuTargetCap)
      : cpuTargetCap;
  }

  return {
    mode,
    targetFps,
    cpuTargetCap,
    cpuTargetStage: cpuTargetState.stage
  };
}

function applyNativeImagePolicy(slot, mode = null) {
  if (!slot?.view || slot.view.webContents.isDestroyed()) return;

  const effectiveMode = mode || effectivePerformanceProfile(slot).mode;
  try {
    slot.view.webContents.setImageAnimationPolicy(
      effectiveMode === 'normal' ? 'animate' : 'noAnimation'
    );
  } catch {}
}

async function clearPerformanceInjection(slot) {
  if (!slot?.view || slot.view.webContents.isDestroyed()) return;

  if (slot.performanceCssKey) {
    try {
      await slot.view.webContents.removeInsertedCSS(slot.performanceCssKey);
    } catch {}
    slot.performanceCssKey = null;
  }

  try {
    await slot.view.webContents.executeJavaScript(`
      (() => {
        const state = window.__FZN_PERFORMANCE__;
        if (typeof state?.restore === 'function') state.restore();
        else if (state) {
          if (state.restoreRequestAnimationFrame) {
            window.requestAnimationFrame = state.restoreRequestAnimationFrame;
          }

          if (state.restoreCancelAnimationFrame) {
            window.cancelAnimationFrame = state.restoreCancelAnimationFrame;
          }
        }

        for (const element of document.querySelectorAll('[data-fzn-hidden="1"]')) {
          element.style.removeProperty('display');
          element.removeAttribute('data-fzn-hidden');
        }

        for (const style of document.querySelectorAll(
          '[data-fzn-paint-suppression="1"]'
        )) style.remove();

        document.documentElement.style.removeProperty('visibility');
        document.body.style.removeProperty('visibility');

        delete window.__FZN_PERFORMANCE__;
        return true;
      })();
    `, true);
  } catch {}

  slot.performanceSignature = '';
}

function adapterSelectors(gameId) {
  const generic = [
    '.particles',
    '.particle',
    '.ranking',
    '.leaderboard',
    '.minimap',
    '.mini-map',
    '.effects',
    '.effect-layer',
    '.background-animation',
    '.animated-background'
  ];

  const specific = {
    baiakidle: [
      '.map-effects',
      '.floating-damage',
      '.animated',
      '.combat-log'
    ],
    pokeidleworld: [
      '.capture-animation',
      '.battle-effects',
      '.sparkles'
    ],
    pokemoon: [
      '.particles-container',
      '.animated-bg'
    ],
    ultimatepokeidle: [
      '.fx-layer',
      '.particle-container'
    ],
    pokepixel: [
      '.pixel-particles',
      '.weather-effects'
    ],
    pokedream: [
      '.dream-effects',
      '.background-effects'
    ]
  };

  return [...generic, ...(specific[gameId] || [])];
}

async function applyPerformanceProfileNow(slot, revision) {
  if (!slot?.view || slot.view.webContents.isDestroyed()) return;

  const {
    mode,
    targetFps,
    cpuTargetCap,
    cpuTargetStage
  } = effectivePerformanceProfile(slot);
  const signature = [
    mode,
    targetFps,
    cpuTargetCap ?? 'manual',
    cpuTargetStage,
    slot.layoutVisible ? 'foreground' : 'background',
    slot.view.webContents.getURL()
  ].join(':');
  if (slot.performanceSignature === signature) return;

  applyNativeImagePolicy(slot, mode);

  await clearPerformanceInjection(slot);
  if (
    revision !== slot.performanceRevision ||
    !slot.view ||
    slot.view.webContents.isDestroyed()
  ) return;

  slot.performanceSignature = signature;

  if (mode === 'normal') return;

  try {
    slot.performanceCssKey = await slot.view.webContents.insertCSS(`
      *, *::before, *::after {
        animation-duration: 0.001ms !important;
        animation-iteration-count: 1 !important;
        transition-duration: 0.001ms !important;
        scroll-behavior: auto !important;
        caret-color: transparent !important;
      }

      video {
        visibility: hidden !important;
      }

      [class*="chat" i], [id*="chat" i],
      [class*="chat" i] *, [id*="chat" i] * {
        animation-duration: revert !important;
        animation-iteration-count: revert !important;
        transition-duration: revert !important;
        caret-color: auto !important;
      }
    `);
  } catch {
    slot.performanceSignature = '';
    return;
  }

  if (
    revision !== slot.performanceRevision ||
    !slot.view ||
    slot.view.webContents.isDestroyed()
  ) {
    await clearPerformanceInjection(slot);
    return;
  }

  const experimental =
    mode === 'experimental' &&
    supportsFrameLimiter(slot.gameId);

  try {
    const source = buildVisualPerformanceScript({
      targetFps,
      experimental,
      suppressPaint: slot.layoutVisible !== true,
      pauseDecorativeMedia: true,
      selectors: adapterSelectors(slot.gameId)
    });
    await slot.view.webContents.executeJavaScript(
      `${source}\n//# sourceURL=fzn-visual-performance.js`,
      true
    );
  } catch {}
}

function applyPerformanceProfile(slot) {
  if (!slot?.view || slot.view.webContents.isDestroyed()) {
    return Promise.resolve();
  }

  const revision = ++slot.performanceRevision;
  const previous = slot.performanceApplyPromise || Promise.resolve();
  const next = previous
    .catch(() => {})
    .then(() => {
      if (revision !== slot.performanceRevision) return undefined;
      return applyPerformanceProfileNow(slot, revision);
    });

  const tracked = next.finally(() => {
    if (slot.performanceApplyPromise === tracked) {
      slot.performanceApplyPromise = null;
    }
  });
  slot.performanceApplyPromise = tracked;
  return tracked;
}

async function reapplyPerformanceForGame(gameId) {
  const jobs = [];
  const accountCount = runtimeSettings.games[gameId]?.accountCount || DEFAULT_ACCOUNTS_PER_GAME;

  for (let index = 0; index < accountCount; index++) {
    const slot = getSlot(gameId, index);
    if (slot?.view) {
      jobs.push(applyPerformanceProfile(slot));
    }
  }

  await Promise.allSettled(jobs);
}

async function reapplyPerformanceForAllSlots() {
  await Promise.allSettled(
    Array.from(slots.values())
      .filter((slot) => slot.view)
      .map((slot) => applyPerformanceProfile(slot))
  );
}


function resetCpuTargetState() {
  cpuTargetState.samples = [];
  cpuTargetState.average = 0;
  cpuTargetState.stage = 0;
  cpuTargetState.highStreak = 0;
  cpuTargetState.lowStreak = 0;
  cpuTargetState.updatedAt = Date.now();
}

function updateCpuTargetState(cpu) {
  if (runtimeSettings.cpuTargetEnabled === false) return false;

  const value = Math.max(0, Number(cpu) || 0);
  const target = Math.max(
    5,
    Math.min(50, Number(runtimeSettings.cpuTargetPercent) || 15)
  );

  cpuTargetState.samples.push(value);
  if (cpuTargetState.samples.length > 6) cpuTargetState.samples.shift();
  cpuTargetState.average =
    cpuTargetState.samples.reduce((total, item) => total + item, 0) /
    cpuTargetState.samples.length;
  cpuTargetState.updatedAt = Date.now();

  if (value > target + 2) {
    cpuTargetState.highStreak += 1;
    cpuTargetState.lowStreak = 0;
  } else if (value < target - 4) {
    cpuTargetState.lowStreak += 1;
    cpuTargetState.highStreak = 0;
  } else {
    cpuTargetState.highStreak = 0;
    cpuTargetState.lowStreak = 0;
  }

  let changed = false;
  if (cpuTargetState.highStreak >= 3 && cpuTargetState.stage < 3) {
    cpuTargetState.stage += 1;
    cpuTargetState.highStreak = 0;
    changed = true;
  } else if (cpuTargetState.lowStreak >= 6 && cpuTargetState.stage > 0) {
    cpuTargetState.stage -= 1;
    cpuTargetState.lowStreak = 0;
    changed = true;
  }

  return changed;
}


function shouldPauseAuxiliaryTools() {
  return (
    hiddenFor24h &&
    runtimeSettings.pauseToolsWhenHidden !== false
  );
}

function applyBackgroundCpuPolicy() {
  for (const slot of slots.values()) {
    if (!slot.view || slot.view.webContents.isDestroyed()) continue;

    // A caça 24H depende de timers em velocidade total. A Engine de CPU atua
    // exclusivamente em requestAnimationFrame e nunca suspende o renderizador.
    slot.view.webContents.setBackgroundThrottling(false);
  }
}

function collectProcessMetrics() {
  const metrics = app.getAppMetrics();
  let cpu = 0;
  let memoryBytes = 0;

  for (const metric of metrics) {
    cpu += Number(metric.cpu?.percentCPUUsage) || 0;
    memoryBytes += (Number(metric.memory?.workingSetSize) || 0) * 1024;
  }

  return {
    cpu,
    memoryBytes,
    processCount: metrics.length,
    cacheBytes: cacheStats.totalBytes,
    cacheUpdatedAt: cacheStats.updatedAt,
    cacheReclaimedBytes: cacheStats.reclaimedBytes,
    cpuTargetEnabled: runtimeSettings.cpuTargetEnabled !== false,
    cpuTargetPercent: Number(runtimeSettings.cpuTargetPercent) || 15,
    cpuTargetAverage: cpuTargetState.average,
    cpuTargetStage: cpuTargetState.stage,
    cpuTargetUpdatedAt: cpuTargetState.updatedAt,
    timestamp: Date.now()
  };
}

function diagnosticOwnersByPid() {
  const owners = new Map();

  for (const slot of slots.values()) {
    if (!slot.view || slot.view.webContents.isDestroyed()) continue;

    let pid = 0;
    try {
      pid = Number(slot.view.webContents.getOSProcessId()) || 0;
    } catch {}
    if (pid <= 0) continue;

    const settings = runtimeSettings.games[slot.gameId];
    const items = owners.get(pid) || [];
    items.push({
      gameId: slot.gameId,
      gameName: GAMES[slot.gameId].shortName,
      accountIndex: slot.accountIndex,
      accountLabel:
        settings?.labels?.[slot.accountIndex] ||
        `Conta ${slot.accountIndex + 1}`,
      visible: slot.layoutVisible === true,
      status: slot.status
    });
    owners.set(pid, items);
  }

  return owners;
}

function processDiagnosticLabel(metric, owners) {
  if (owners.length > 0) {
    return owners
      .map((owner) => `${owner.gameName} · ${owner.accountLabel}`)
      .join(' + ');
  }

  if (metric.type === 'Browser') return 'Hub · processo principal';
  if (metric.type === 'GPU') return 'GPU · composição e gráficos';
  if (metric.name || metric.serviceName) {
    return metric.name || metric.serviceName;
  }
  return `Electron · ${metric.type || 'processo'}`;
}

function buildProcessDiagnostic(metrics) {
  const ownersByPid = diagnosticOwnersByPid();
  const processes = metrics.map((metric) => {
    const pid = Number(metric.pid) || 0;
    const owners = ownersByPid.get(pid) || [];

    return {
      pid,
      type: metric.type || 'Unknown',
      label: processDiagnosticLabel(metric, owners),
      cpu: Number(metric.cpu?.percentCPUUsage) || 0,
      memoryBytes: (Number(metric.memory?.workingSetSize) || 0) * 1024,
      privateBytes: (Number(metric.memory?.privateBytes) || 0) * 1024,
      owners
    };
  }).sort((left, right) =>
    right.cpu - left.cpu || right.memoryBytes - left.memoryBytes
  );

  return {
    sampleDurationMs: PROCESS_DIAGNOSTIC_SAMPLE_MS,
    totalCpu: processes.reduce((total, item) => total + item.cpu, 0),
    totalMemoryBytes: processes.reduce(
      (total, item) => total + item.memoryBytes,
      0
    ),
    processCount: processes.length,
    activeViewCount: Array.from(slots.values()).filter(
      (slot) => slot.view && !slot.view.webContents.isDestroyed()
    ).length,
    foregroundViewCount: Array.from(slots.values()).filter(
      (slot) =>
        slot.view &&
        !slot.view.webContents.isDestroyed() &&
        slot.layoutVisible === true
    ).length,
    activeGameId,
    measurementContext: Array.from(slots.values()).some(
      (slot) => slot.view && slot.layoutVisible === true
    )
      ? 'game-visible'
      : 'background',
    processes,
    timestamp: Date.now()
  };
}

function runProcessDiagnostic() {
  if (processDiagnosticPromise) return processDiagnosticPromise;

  processDiagnosticPromise = (async () => {
    processDiagnosticInProgress = true;

    // O primeiro chamado abre a janela de medição; a documentação do Electron
    // informa que ele retorna CPU zero e que a próxima leitura cobre o intervalo.
    app.getAppMetrics();
    await new Promise((resolve) => {
      setTimeout(resolve, PROCESS_DIAGNOSTIC_SAMPLE_MS);
    });

    return buildProcessDiagnostic(app.getAppMetrics());
  })().finally(() => {
    processDiagnosticInProgress = false;
    processDiagnosticPromise = null;
    nextMetricsAt = rendererPage === 'performance'
      ? Date.now() + 1_000
      : Number.POSITIVE_INFINITY;
    scheduleRuntimeWork();
  });

  return processDiagnosticPromise;
}

function emitMetrics(snapshot = null) {
  if (
    !windowRef ||
    windowRef.isDestroyed() ||
    shouldPauseAuxiliaryTools() ||
    rendererPage !== 'performance' ||
    (!snapshot && processDiagnosticInProgress)
  ) return;

  windowRef.webContents.send(
    'performance:metrics',
    snapshot || collectProcessMetrics()
  );
}

function runProcess(file, args, options = {}) {
  return new Promise((resolve, reject) => {
    execFile(
      file,
      args,
      {
        windowsHide: true,
        timeout: 60_000,
        maxBuffer: 1024 * 1024,
        ...options
      },
      (error, stdout, stderr) => {
        if (error) {
          const message = String(stderr || stdout || error.message).trim();
          reject(new Error(message || 'A ferramenta de memória falhou.'));
          return;
        }

        resolve(String(stdout || '').trim());
      }
    );
  });
}

function parseMemoryHelperResult(output) {
  const lines = String(output || '')
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  if (!lines.length) {
    throw new Error('A ferramenta de memória não retornou um resultado.');
  }

  let result;
  try {
    result = JSON.parse(lines.at(-1).replace(/^\uFEFF/, ''));
  } catch {
    throw new Error('A ferramenta de memória retornou uma resposta inválida.');
  }

  if (!result?.ok) {
    throw new Error(result?.message || 'A ferramenta de memória falhou.');
  }

  return result;
}

function powerShellEncodedCommand(source) {
  return Buffer.from(source, 'utf16le').toString('base64');
}

function windowsMemoryHelperSourcePath() {
  return path.join(__dirname, '..', 'windows', 'memory-tools.ps1');
}

function createWindowsMemoryHelper() {
  return materializeMemoryHelper({
    sourcePath: windowsMemoryHelperSourcePath(),
    temporaryDirectory: app.getPath('temp')
  });
}

function hubProcessIds() {
  const ids = new Set([process.pid]);

  for (const metric of app.getAppMetrics()) {
    const pid = Number(metric.pid);
    if (Number.isInteger(pid) && pid > 0) ids.add(pid);
  }

  return [...ids];
}

async function runWorkingSetCleanup() {
  let helper = null;
  try {
    helper = await createWindowsMemoryHelper();
    const output = await runProcess(
      'powershell.exe',
      [
        '-NoProfile',
        '-NonInteractive',
        '-ExecutionPolicy',
        'Bypass',
        '-File',
        helper.path,
        '-Action',
        'WorkingSets',
        '-ProcessIds',
        hubProcessIds().join(',')
      ]
    );

    return parseMemoryHelperResult(output);
  } catch (error) {
    try {
      return parseMemoryHelperResult(error.message);
    } catch {
      throw new Error(
        error?.message || 'Não foi possível reduzir os Working Sets do Hub.'
      );
    }
  } finally {
    await removeMaterializedMemoryHelper(helper);
  }
}

async function runElevatedStandbyCleanup() {
  const resultFile = path.join(
    app.getPath('temp'),
    `fzn-memory-${randomUUID()}.json`
  );
  let helper = null;
  let launchError = null;

  try {
    helper = await createWindowsMemoryHelper();
    const innerCommand = buildVerifiedMemoryHelperCommand({
      helperPath: helper.path,
      sha256: helper.sha256,
      action: 'StandbyList',
      resultFile
    });
    const innerEncoded = powerShellEncodedCommand(innerCommand);
    const outerCommand = [
      "$arguments = '-NoProfile -NonInteractive -EncodedCommand " +
        innerEncoded + "';",
      "$process = Start-Process -FilePath 'powershell.exe' " +
        '-ArgumentList $arguments -WindowStyle Hidden ' +
        '-Verb RunAs -Wait -PassThru;',
      'exit $process.ExitCode'
    ].join(' ');

    try {
      await runProcess(
        'powershell.exe',
        [
          '-NoProfile',
          '-NonInteractive',
          '-EncodedCommand',
          powerShellEncodedCommand(outerCommand)
        ],
        { timeout: 120_000 }
      );
    } catch (error) {
      launchError = error;
    }

    if (fs.existsSync(resultFile)) {
      return parseMemoryHelperResult(fs.readFileSync(resultFile, 'utf8'));
    }

    if (launchError) {
      throw new Error(
        'A operação foi cancelada ou não recebeu permissão de administrador.'
      );
    }

    throw new Error('A ferramenta de memória não retornou um resultado.');
  } finally {
    try {
      fs.rmSync(resultFile, { force: true });
    } catch {}
    await removeMaterializedMemoryHelper(helper);
  }
}

function windowsMemoryToolsAvailable() {
  return process.platform === 'win32' && fs.existsSync(windowsMemoryHelperSourcePath());
}

function cachePolicyRules() {
  const policy = runtimeSettings.cachePolicy || 'balanced';

  if (policy === 'compact') {
    return {
      inactiveMs: 10 * 60 * 1000,
      minimumBytes: 8 * 1024 * 1024
    };
  }

  if (policy === 'persistent') {
    return {
      inactiveMs: Number.POSITIVE_INFINITY,
      minimumBytes: Number.POSITIVE_INFINITY
    };
  }

  return {
    inactiveMs: 30 * 60 * 1000,
    minimumBytes: 32 * 1024 * 1024
  };
}

function refreshCacheStats({ forceClear = false } = {}) {
  if (cacheMaintenancePromise) {
    return forceClear
      ? cacheMaintenancePromise.then(() =>
          refreshCacheStats({ forceClear: true })
        )
      : cacheMaintenancePromise;
  }

  cacheMaintenancePromise = (async () => {
    const now = Date.now();
    const rules = cachePolicyRules();
    const byGame = Object.fromEntries(
      GAME_IDS.map((gameId) => [gameId, 0])
    );
    let totalBytes = 0;
    let reclaimedBytes = 0;
    let clearedSessions = 0;

    for (const slot of slots.values()) {
      if (!slot.cacheTouched) continue;

      const ses = session.fromPartition(
        partitionName(slot.gameId, slot.accountIndex)
      );
      let size = 0;

      try {
        size = await ses.getCacheSize();
      } catch {
        continue;
      }

      const inactiveLongEnough =
        !slot.view &&
        slot.inactiveSince > 0 &&
        now - slot.inactiveSince >= rules.inactiveMs;
      const notCleanedSinceInactive =
        slot.lastCacheCleanupAt < slot.inactiveSince;
      const shouldClear =
        forceClear ||
        (
          inactiveLongEnough &&
          notCleanedSinceInactive &&
          size >= rules.minimumBytes
        );

      if (shouldClear && size > 0) {
        try {
          await ses.clearCache();
          const remaining = await ses.getCacheSize();
          reclaimedBytes += Math.max(0, size - remaining);
          size = remaining;
          slot.lastCacheCleanupAt = now;
          clearedSessions += 1;
        } catch {}
      }

      byGame[slot.gameId] += size;
      totalBytes += size;
    }

    cacheStats.totalBytes = totalBytes;
    cacheStats.byGame = byGame;
    cacheStats.updatedAt = now;
    cacheStats.reclaimedBytes += reclaimedBytes;

    return {
      cacheBytes: totalBytes,
      reclaimedBytes,
      clearedSessions,
      updatedAt: now
    };
  })().finally(() => {
    cacheMaintenancePromise = null;
  });

  return cacheMaintenancePromise;
}

function scheduleRuntimeWork() {
  if (schedulerTimer) clearTimeout(schedulerTimer);

  const next = Math.min(
    ...[nextMetricsAt, nextCacheAt, nextCpuTargetAt].filter(Number.isFinite)
  );
  const delay = Math.max(250, Math.min(60_000, next - Date.now()));
  schedulerTimer = setTimeout(runRuntimeWork, delay);
}

function runRuntimeWork() {
  const now = Date.now();
  let metricsEmitted = false;

  if (processDiagnosticInProgress) {
    if (now >= nextCpuTargetAt) {
      nextCpuTargetAt = now + CPU_TARGET_SAMPLE_MS;
    }
    if (rendererPage === 'performance' && now >= nextMetricsAt) {
      nextMetricsAt = now + PROCESS_DIAGNOSTIC_SAMPLE_MS;
    }
  }

  if (
    runtimeSettings.cpuTargetEnabled !== false &&
    now >= nextCpuTargetAt &&
    !processDiagnosticInProgress
  ) {
    nextCpuTargetAt = now + CPU_TARGET_SAMPLE_MS;
    const metrics = collectProcessMetrics();
    const stageChanged = updateCpuTargetState(metrics.cpu);

    if (stageChanged) void reapplyPerformanceForAllSlots();
    if (rendererPage === 'performance' && !shouldPauseAuxiliaryTools()) {
      emitMetrics({
        ...metrics,
        cpuTargetAverage: cpuTargetState.average,
        cpuTargetStage: cpuTargetState.stage,
        cpuTargetUpdatedAt: cpuTargetState.updatedAt
      });
      metricsEmitted = true;
    }
  } else if (runtimeSettings.cpuTargetEnabled === false) {
    nextCpuTargetAt = Number.POSITIVE_INFINITY;
  }

  if (
    rendererPage === 'performance' &&
    now >= nextMetricsAt &&
    !processDiagnosticInProgress
  ) {
    nextMetricsAt = now + 5_000;
    if (!metricsEmitted) emitMetrics();
  } else if (rendererPage !== 'performance') {
    nextMetricsAt = Number.POSITIVE_INFINITY;
  }

  if (now >= nextCacheAt && !shouldPauseAuxiliaryTools()) {
    nextCacheAt = now + 5 * 60_000;
    void refreshCacheStats().then(() => {
      if (rendererPage === 'performance') emitMetrics();
    });
  } else if (now >= nextCacheAt) {
    nextCacheAt = now + 5 * 60_000;
  }

  scheduleRuntimeWork();
}

function startRuntimeScheduler() {
  nextMetricsAt = rendererPage === 'performance'
    ? Date.now()
    : Number.POSITIVE_INFINITY;
  nextCacheAt = Date.now() + 30_000;
  nextCpuTargetAt = runtimeSettings.cpuTargetEnabled !== false
    ? Date.now() + CPU_TARGET_SAMPLE_MS
    : Number.POSITIVE_INFINITY;
  scheduleRuntimeWork();
}

const CRASH_RECOVERY_MAX_ATTEMPTS = 6;
const CRASH_RECOVERY_WINDOW_MS = 10 * 60 * 1000;
const CRASH_RECOVERY_BASE_DELAY_MS = 4_000;
const CRASH_RECOVERY_MAX_DELAY_MS = 60_000;

function cancelSlotRecovery(slot) {
  if (slot.recoveryTimer) {
    clearTimeout(slot.recoveryTimer);
    slot.recoveryTimer = null;
  }
}

function resetSlotRecovery(slot) {
  cancelSlotRecovery(slot);
  slot.recoveryAttempts = 0;
  slot.recoveryWindowStart = 0;
}

function recoverSlot(gameId, accountIndex) {
  const slot = getSlot(gameId, accountIndex);
  if (!slot || quitting) return;
  if (!slot.enabled || !gameShouldRun(gameId)) return;

  if (slot.view && !slot.view.webContents.isDestroyed()) {
    try {
      slot.view.webContents.reload();
      return;
    } catch {}
  }

  if (slot.view) destroyView(gameId, accountIndex);
  createView(gameId, accountIndex);
}

function scheduleSlotRecovery(slot) {
  if (quitting) return;
  if (!slot.enabled || !gameShouldRun(slot.gameId)) return;

  const now = Date.now();
  if (
    !slot.recoveryWindowStart ||
    now - slot.recoveryWindowStart > CRASH_RECOVERY_WINDOW_MS
  ) {
    slot.recoveryAttempts = 0;
    slot.recoveryWindowStart = now;
  }

  slot.recoveryAttempts += 1;
  // Antes: acima de CRASH_RECOVERY_MAX_ATTEMPTS falhas em 10 min, a conta
  // ficava "morta" pelo resto da caça 24H sem nenhuma nova tentativa e sem
  // aviso — exatamente o tipo de interrupção silenciosa que não pode
  // acontecer. Agora só limitamos o CONTADOR (para o backoff não crescer
  // indefinidamente); as tentativas continuam para sempre, no intervalo
  // máximo, até a conta voltar a carregar.
  if (slot.recoveryAttempts > CRASH_RECOVERY_MAX_ATTEMPTS) {
    slot.recoveryAttempts = CRASH_RECOVERY_MAX_ATTEMPTS;
  }

  cancelSlotRecovery(slot);
  const delay = Math.min(
    CRASH_RECOVERY_MAX_DELAY_MS,
    CRASH_RECOVERY_BASE_DELAY_MS * (2 ** (slot.recoveryAttempts - 1))
  );

  const gameId = slot.gameId;
  const accountIndex = slot.accountIndex;
  slot.recoveryTimer = setTimeout(() => {
    slot.recoveryTimer = null;
    recoverSlot(gameId, accountIndex);
  }, delay);
  slot.recoveryTimer.unref?.();
}

function createView(gameId, accountIndex) {
  requireValidLicense();
  const slot = getSlot(gameId, accountIndex);
  if (slot.view) return slot.view;

  configureSession(gameId, accountIndex);

  const view = new WebContentsView({
    webPreferences: {
      partition: partitionName(gameId, accountIndex),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      webSecurity: true,
      allowRunningInsecureContent: false,
      spellcheck: false,
      devTools: false,
      backgroundThrottling: false,
      autoplayPolicy: 'user-gesture-required'
    }
  });

  slot.view = view;
  slot.status = 'loading';
  slot.cacheTouched = true;
  slot.inactiveSince = 0;
  windowRef.contentView.addChildView(view);
  guardNavigation(slot);
  view.webContents.setAudioMuted(slot.muted);
  view.webContents.setZoomFactor(slot.zoomLevel);
  view.webContents.setBackgroundThrottling(false);
  applyNativeImagePolicy(slot);

  view.webContents.on('did-start-loading', () => {
    slot.status = 'loading';
    slot.performanceRevision += 1;
    slot.performanceSignature = '';
    applyNativeImagePolicy(slot);
    sendSlotState(slot);
  });

  view.webContents.on('page-favicon-updated', (_event, favicons) => {
    const favicon = Array.isArray(favicons)
      ? favicons.find((value) =>
          typeof value === 'string' &&
          (value.startsWith('https://') || value.startsWith('data:image/'))
        )
      : '';

    if (!favicon) return;

    runtimeSettings.gameIcons = runtimeSettings.gameIcons || {};
    if (runtimeSettings.gameIcons[slot.gameId] === favicon) return;

    runtimeSettings.gameIcons[slot.gameId] = favicon;
    saveSettings();

    if (windowRef && !windowRef.isDestroyed()) {
      windowRef.webContents.send('game:icon', {
        gameId: slot.gameId,
        iconUrl: favicon
      });
    }
  });

  view.webContents.on('did-finish-load', async () => {
    resetSlotRecovery(slot);
    slot.loaded = true;
    slot.status = 'ready';
    await updateVisualEco(slot);
    await applyPerformanceProfile(slot);
    await installPokeIdleEntryTweaks(slot);
    await installFznPokedex(slot);
    sendSlotState(slot);
  });

  view.webContents.on('did-navigate-in-page', () => {
    void installPokeIdleEntryTweaks(slot);
  });

  view.webContents.on(
    'did-fail-load',
    (_event, code, description, url, isMainFrame) => {
      if (!isMainFrame || code === -3) return;
      slot.status = 'error';
      sendSlotState(slot, {
        error: `${description} (${code})`,
        url
      });
      scheduleSlotRecovery(slot);
    }
  );

  view.webContents.on('render-process-gone', (_event, details) => {
    slot.loaded = false;
    slot.status = 'crashed';
    sendSlotState(slot, { error: details.reason });
    scheduleSlotRecovery(slot);
  });

  void view.webContents.loadURL(GAMES[gameId].entryUrl);
  applyViewLayout();
  return view;
}

function destroyView(gameId, accountIndex) {
  const slot = getSlot(gameId, accountIndex);

  resetSlotRecovery(slot);

  if (slot.oauthWindow && !slot.oauthWindow.isDestroyed()) {
    slot.oauthWindow.close();
  }
  slot.oauthWindow = null;

  if (!slot.view) return;

  slot.performanceRevision += 1;
  void clearPerformanceInjection(slot);

  try {
    windowRef.contentView.removeChildView(slot.view);
    slot.view.webContents.close();
  } catch {}

  slot.view = null;
  slot.loaded = false;
  slot.status = 'disabled';
  slot.cssKey = null;
  slot.performanceCssKey = null;
  slot.performanceSignature = '';
  slot.layoutVisible = null;
  slot.layoutBounds = null;
  slot.inactiveSince = Date.now();
  sendSlotState(slot);
}

function sameBounds(left, right) {
  return Boolean(
    left &&
    right &&
    left.x === right.x &&
    left.y === right.y &&
    left.width === right.width &&
    left.height === right.height
  );
}

function applyViewLayout() {
  if (!windowRef || windowRef.isDestroyed()) return;

  for (const slot of slots.values()) {
    if (!slot.view || slot.view.webContents.isDestroyed()) continue;

    const isActiveGame = slot.gameId === activeGameId;
    const rect = isActiveGame ? viewRects[slot.accountIndex] : null;

    const shouldDisplay =
      !hiddenFor24h &&
      isActiveGame &&
      slot.enabled &&
      rect &&
      rect.width > 2 &&
      rect.height > 2 &&
      (layoutMode === 'grid' || slot.accountIndex === selectedAccount);

    if (slot.layoutVisible !== Boolean(shouldDisplay)) {
      slot.view.setVisible(Boolean(shouldDisplay));
      const becomingVisible = !slot.layoutVisible && shouldDisplay;
      slot.layoutVisible = Boolean(shouldDisplay);

      void applyPerformanceProfile(slot);

      if (becomingVisible) {
        void resumePokeIdleChat(
          slot,
          slot.accountIndex === selectedAccount
        );
        void forceViewRepaint(slot);
      }
    }

    if (shouldDisplay) {
      const bounds = {
        x: Math.max(0, Math.round(rect.x)),
        y: Math.max(0, Math.round(rect.y)),
        width: Math.max(1, Math.round(rect.width)),
        height: Math.max(1, Math.round(rect.height))
      };

      if (!sameBounds(slot.layoutBounds, bounds)) {
        slot.view.setBounds(bounds);
        slot.layoutBounds = bounds;
      }
    }
  }
}

function hideWindowFor24h() {
  if (!windowRef || windowRef.isDestroyed()) return;

  hiddenFor24h = true;
  windowRef.hide();
  applyBackgroundCpuPolicy();
  applyViewLayout();
  nextMetricsAt = Number.POSITIVE_INFINITY;
  scheduleRuntimeWork();
}

function restoreWindowFrom24h() {
  if (!windowRef || windowRef.isDestroyed()) return;

  if (!licensedRuntimeStarted) {
    windowRef.show();
    windowRef.focus();
    return;
  }

  hiddenFor24h = false;
  applyBackgroundCpuPolicy();
  windowRef.show();
  windowRef.focus();
  applyViewLayout();

  // Give renderer time to wake up from background throttling
  setTimeout(() => {
    for (const slot of slots.values()) {
      if (slot.view && !slot.view.webContents.isDestroyed() && slot.layoutVisible === true) {
        void forceViewRepaint(slot);
      }
    }
  }, 300);

  nextMetricsAt = rendererPage === 'performance'
    ? Date.now()
    : Number.POSITIVE_INFINITY;
  scheduleRuntimeWork();
}

async function fillLogin(gameId, accountIndex) {
  const slot = getSlot(gameId, accountIndex);
  if (!slot?.view) throw new Error('A conta ainda não foi aberta.');

  if (!isAllowedGameUrl(gameId, slot.view.webContents.getURL())) {
    throw new Error('A página atual não pertence ao domínio configurado para este jogo.');
  }

  const credentials = loadCredentialsInternal(gameId)[accountIndex];

  if (!credentials?.username || !credentials?.password) {
    throw new Error('Cadastre usuário e senha para esta conta.');
  }

  const payload = JSON.stringify({
    username: credentials.username,
    password: credentials.password
  });

  const result = await slot.view.webContents.executeJavaScript(`
    (() => {
      const credentials = ${payload};

      const username =
        document.querySelector('input[autocomplete="username"]') ||
        document.querySelector('input[type="email"]') ||
        document.querySelector('input[name*="email" i]') ||
        document.querySelector('input[name*="user" i]') ||
        document.querySelector('input[name*="login" i]');

      const password =
        document.querySelector('input[autocomplete="current-password"]') ||
        document.querySelector('input[type="password"]');

      if (!username || !password) {
        return {
          ok: false,
          reason: 'Os campos de login não foram encontrados neste jogo.'
        };
      }

      const setValue = (element, value) => {
        const descriptor = Object.getOwnPropertyDescriptor(
          Object.getPrototypeOf(element),
          'value'
        );

        if (descriptor?.set) descriptor.set.call(element, value);
        else element.value = value;

        element.dispatchEvent(new Event('input', { bubbles: true }));
        element.dispatchEvent(new Event('change', { bubbles: true }));
      };

      setValue(username, credentials.username);
      setValue(password, credentials.password);
      password.focus();

      return { ok: true };
    })();
  `, true);

  if (!result?.ok) throw new Error(result?.reason || 'Falha ao preencher o login.');
  return true;
}

function createTray() {
  const icon = nativeImage.createFromPath(
    path.join(__dirname, '..', '..', 'assets', 'icon.png')
  );

  tray = new Tray(icon.resize({ width: 16, height: 16 }));
  tray.setToolTip(APP_NAME);

  const rebuild = () => {
    const visibleGameIds = normalizeVisibleGameIds(
      runtimeSettings.visibleGameIds
    );
    const gameItems = visibleGameIds.map((gameId) => ({
      label: GAMES[gameId].name,
      type: 'radio',
      checked: activeGameId === gameId,
      click: () => switchGame(gameId)
    }));

    tray.setContextMenu(
      Menu.buildFromTemplate([
        {
          label: 'Mostrar Hub',
          click: restoreWindowFrom24h
        },
        ...gameItems,
        { type: 'separator' },
        {
          label: 'Sair',
          click: () => {
            quitting = true;
            app.quit();
          }
        }
      ])
    );
  };

  tray.rebuildMenu = rebuild;
  rebuild();

  tray.on('click', () => {
    if (hiddenFor24h) restoreWindowFrom24h();
    else hideWindowFor24h();
  });
}

function switchGame(gameId) {
  if (!GAMES[gameId]) throw new Error('Jogo inválido.');

  runtimeSettings.games[activeGameId].selectedAccount = selectedAccount;
  activeGameId = gameId;
  selectedAccount = runtimeSettings.games[gameId].selectedAccount;

  const accountCount = runtimeSettings.games[gameId]?.accountCount || DEFAULT_ACCOUNTS_PER_GAME;
  const fallback = Array.from({ length: accountCount }, (_, index) =>
    getSlot(gameId, index)
  ).find((slot) => slot.enabled);

  if (!getSlot(gameId, selectedAccount).enabled) {
    selectedAccount = fallback?.accountIndex ?? 0;
  }

  saveSettings();
  syncRunningGames();
  tray?.rebuildMenu?.();

  windowRef.webContents.send('game:changed', {
    gameId,
    selectedAccount,
    game: GAMES[gameId]
  });

  return {
    gameId,
    selectedAccount,
    game: GAMES[gameId],
    accounts: Array.from({ length: accountCount }, (_, index) =>
      visibleSlotState(getSlot(gameId, index))
    )
  };
}

function gameRegistryPayload() {
  return {
    games: GAMES,
    settings: runtimeSettings,
    gameIcons: runtimeSettings.gameIcons || {}
  };
}

function saveCustomGame(rawValue) {
  const value = rawValue && typeof rawValue === 'object' ? rawValue : {};
  const requestedId = typeof value.id === 'string' ? value.id : '';
  const existing = requestedId ? GAMES[requestedId] : null;

  if (requestedId && existing?.custom !== true) {
    throw new Error('Somente jogos adicionados pelo usuário podem ser editados.');
  }
  if (
    existing &&
    typeof value.entryUrl === 'string' &&
    value.entryUrl.trim() !== existing.entryUrl
  ) {
    throw new Error(
      'O endereço não pode ser alterado. Remova o jogo e adicione-o novamente.'
    );
  }

  const id = existing?.id || `custom-${randomUUID()}`;
  const gamesWithoutCurrent = Object.fromEntries(
    Object.entries(GAMES).filter(([gameId]) => gameId !== id)
  );
  const normalized = normalizeCustomGame(
    {
      ...value,
      entryUrl: existing?.entryUrl || value.entryUrl
    },
    { id, existingGames: gamesWithoutCurrent }
  );

  const customGames = Array.isArray(runtimeSettings.customGames)
    ? [...runtimeSettings.customGames]
    : [];
  const existingIndex = customGames.findIndex((game) => game.id === id);

  if (existingIndex < 0 && customGames.length >= 100) {
    throw new Error('O limite de 100 jogos personalizados foi atingido.');
  }

  if (existingIndex >= 0) customGames[existingIndex] = normalized;
  else customGames.push(normalized);

  runtimeSettings.customGames = customGames;
  runtimeSettings.customGameVersion = 1;
  rebuildGameRegistry(customGames);
  ensureSlotsForAllGames();

  if (!runtimeSettings.games[id]) {
    runtimeSettings.games[id] = normalizeGameSettings(id);
  }
  if (!existing) {
    runtimeSettings.visibleGameIds = normalizeVisibleGameIds([
      ...(runtimeSettings.visibleGameIds || []),
      id
    ]);
  }

  saveSettings();
  tray?.rebuildMenu?.();
  return {
    ...gameRegistryPayload(),
    game: normalized,
    created: !existing
  };
}

function removeCustomGame(gameId) {
  const game = GAMES[gameId];
  if (game?.custom !== true) {
    throw new Error('Os jogos incluídos no Hub não podem ser removidos.');
  }
  if (gameId === activeGameId) {
    throw new Error('Abra outro jogo antes de remover este.');
  }
  if (runtimeSettings.games[gameId]?.keepAlive === true) {
    throw new Error('Desative o modo 24H deste jogo antes de removê-lo.');
  }

  const accountCount = runtimeSettings.games[gameId]?.accountCount || DEFAULT_ACCOUNTS_PER_GAME;
  const gameSlots = Array.from({ length: accountCount }, (_, index) =>
    getSlot(gameId, index)
  );
  if (gameSlots.some((slot) => slot?.view || slot?.oauthWindow)) {
    throw new Error('Este jogo ainda possui uma sessão ativa. Tente novamente.');
  }

  runtimeSettings.customGames = runtimeSettings.customGames.filter(
    (item) => item.id !== gameId
  );
  runtimeSettings.visibleGameIds = runtimeSettings.visibleGameIds.filter(
    (item) => item !== gameId
  );
  delete runtimeSettings.games[gameId];
  if (runtimeSettings.gameIcons) delete runtimeSettings.gameIcons[gameId];

  for (let index = 0; index < accountCount; index++) {
    slots.delete(slotKey(gameId, index));
  }

  rebuildGameRegistry(runtimeSettings.customGames);
  runtimeSettings.visibleGameIds = normalizeVisibleGameIds(
    runtimeSettings.visibleGameIds
  );
  saveSettings();
  tray?.rebuildMenu?.();
  return gameRegistryPayload();
}

function registerIpc() {
  ipcMain.handle('app:get-state', () => {
    const accountCount = runtimeSettings.games[activeGameId]?.accountCount || DEFAULT_ACCOUNTS_PER_GAME;
    return {
      appName: APP_NAME,
      version: app.getVersion(),
      games: GAMES,
      gameIcons: runtimeSettings.gameIcons || {},
      activeGameId,
      selectedAccount,
      layoutMode,
      settings: runtimeSettings,
      encryptionAvailable: safeStorage.isEncryptionAvailable(),
      memoryToolsAvailable: windowsMemoryToolsAvailable(),
      license: licenseService.getStatus(),
      update: updateService?.getStatus() || null,
      accounts: Array.from({ length: accountCount }, (_, index) =>
        visibleSlotState(getSlot(activeGameId, index))
      )
    };
  });

  ipcMain.handle('license:get-status', () => licenseService.getStatus());

  ipcMain.handle('license:copy-machine-code', () => {
    const status = licenseService.getStatus();
    clipboard.writeText(status.machineCode);
    return status.machineCode;
  });

  ipcMain.handle('license:activate', (_event, rawToken) => {
    const status = licenseService.activate(rawToken);
    startLicensedRuntime();
    return status;
  });

  ipcMain.handle('license:import-file', async () => {
    const selection = await dialog.showOpenDialog(windowRef, {
      title: 'Selecionar licença do fzN Idle Hub',
      properties: ['openFile'],
      filters: [
        { name: 'Licença fzN', extensions: ['fznlicense'] },
        { name: 'Arquivo de texto', extensions: ['txt'] }
      ]
    });
    if (selection.canceled || selection.filePaths.length !== 1) {
      return { cancelled: true, status: licenseService.getStatus() };
    }

    const licensePath = selection.filePaths[0];
    const stat = await fs.promises.stat(licensePath);
    if (!stat.isFile() || stat.size <= 0 || stat.size > 32 * 1024) {
      throw new Error('O arquivo de licença é inválido ou excede o limite permitido.');
    }
    const status = licenseService.activate(
      await fs.promises.readFile(licensePath, 'utf8')
    );
    startLicensedRuntime();
    return { cancelled: false, status };
  });

  ipcMain.on('views:layout', (_event, rects) => {
    if (!Array.isArray(rects)) return;

    const accountCount = runtimeSettings.games[activeGameId]?.accountCount || DEFAULT_ACCOUNTS_PER_GAME;
    const nextRects = rects.slice(0, accountCount).map((rect) => ({
      x: Number(rect?.x) || 0,
      y: Number(rect?.y) || 0,
      width: Number(rect?.width) || 0,
      height: Number(rect?.height) || 0
    }));
    const signature = JSON.stringify(nextRects);
    if (signature === lastViewRectsSignature) return;

    lastViewRectsSignature = signature;
    viewRects = nextRects;
    applyViewLayout();
  });

  ipcMain.handle('game:switch', (_event, gameId) => switchGame(gameId));

  ipcMain.handle('game:set-keep-alive', (_event, gameId, enabled) => {
    if (!GAMES[gameId]) throw new Error('Jogo inválido.');

    runtimeSettings.games[gameId].keepAlive = Boolean(enabled);
    saveSettings();
    syncRunningGames();

    return runtimeSettings.games[gameId].keepAlive;
  });

  ipcMain.handle('game:set-visible', (_event, rawGameIds) => {
    const requested = Array.isArray(rawGameIds)
      ? rawGameIds.filter((gameId) => typeof gameId === 'string' && GAMES[gameId])
      : [];

    if (requested.length === 0) {
      throw new Error('Mantenha pelo menos um jogo visível.');
    }

    const visibleGameIds = normalizeVisibleGameIds(requested);
    if (!visibleGameIds.includes(activeGameId)) {
      throw new Error('Abra outro jogo antes de ocultar o jogo atual.');
    }

    runtimeSettings.visibleGameIds = visibleGameIds;
    runtimeSettings.gameCatalogVersion = 2;
    saveSettings();
    tray?.rebuildMenu?.();
    return [...visibleGameIds];
  });

  ipcMain.handle('game:custom-save', (_event, value) => {
    return saveCustomGame(value);
  });

  ipcMain.handle('game:custom-remove', (_event, gameId) => {
    return removeCustomGame(gameId);
  });

  ipcMain.handle('memory:empty-working-sets', async () => {
    if (!windowsMemoryToolsAvailable()) {
      throw new Error('Esta ação está disponível somente no Windows.');
    }

    const confirmation = await dialog.showMessageBox(windowRef, {
      type: 'warning',
      title: 'Empty Working Sets',
      message: 'Reduzir agora os Working Sets do fzN Idle Hub?',
      detail:
        'A ação afeta somente os processos do Hub. A memória pode voltar a ' +
        'crescer conforme páginas necessárias forem carregadas novamente, ' +
        'podendo causar lentidão breve.',
      buttons: ['Cancelar', 'Continuar'],
      defaultId: 0,
      cancelId: 0,
      noLink: true
    });

    if (confirmation.response !== 1) return { cancelled: true };

    const result = await runWorkingSetCleanup();
    nextMetricsAt = rendererPage === 'performance'
      ? Date.now() + 1_000
      : Number.POSITIVE_INFINITY;
    scheduleRuntimeWork();
    return result;
  });

  ipcMain.handle('memory:empty-standby-list', async () => {
    if (!windowsMemoryToolsAvailable()) {
      throw new Error('Esta ação está disponível somente no Windows.');
    }

    const confirmation = await dialog.showMessageBox(windowRef, {
      type: 'warning',
      title: 'Empty Standby List',
      message: 'Esvaziar agora a Standby List do Windows?',
      detail:
        'Esta ação limpa cache de memória do sistema inteiro, solicitará ' +
        'permissão de administrador e pode causar lentidão temporária. ' +
        'Use apenas manualmente para diagnóstico.',
      buttons: ['Cancelar', 'Continuar e solicitar UAC'],
      defaultId: 0,
      cancelId: 0,
      noLink: true
    });

    if (confirmation.response !== 1) return { cancelled: true };

    const result = await runElevatedStandbyCleanup();
    nextMetricsAt = rendererPage === 'performance'
      ? Date.now() + 1_000
      : Number.POSITIVE_INFINITY;
    scheduleRuntimeWork();
    return result;
  });

  ipcMain.handle('performance:diagnose', () => {
    return runProcessDiagnostic();
  });

  ipcMain.handle('game:set-performance-mode', async (_event, gameId, mode) => {
    if (!GAMES[gameId]) throw new Error('Jogo inválido.');
    if (!['normal', 'safe', 'experimental'].includes(mode)) {
      throw new Error('Modo de desempenho inválido.');
    }

    const effectiveMode =
      !supportsFrameLimiter(gameId) && mode === 'experimental'
        ? 'safe'
        : mode;

    runtimeSettings.games[gameId].performanceMode = effectiveMode;
    // targetFps é fixo por modo: normal=null, safe=45, experimental=30
    saveSettings();
    await reapplyPerformanceForGame(gameId);

    return {
      mode: runtimeSettings.games[gameId].performanceMode,
      targetFps: effectiveMode === 'normal' ? null : (effectiveMode === 'safe' ? 45 : 30)
    };
  });

  ipcMain.handle('cpu-target:set', async (_event, enabled, rawTarget) => {
    const target = Math.max(
      5,
      Math.min(50, Math.round(Number(rawTarget) || 15))
    );

    runtimeSettings.cpuTargetEnabled = Boolean(enabled);
    runtimeSettings.cpuTargetVersion = 2;
    runtimeSettings.cpuTargetPercent = target;
    resetCpuTargetState();
    nextCpuTargetAt = runtimeSettings.cpuTargetEnabled
      ? Date.now() + 1_000
      : Number.POSITIVE_INFINITY;

    saveSettings();
    scheduleRuntimeWork();
    await reapplyPerformanceForAllSlots();

    return {
      enabled: runtimeSettings.cpuTargetEnabled,
      target: runtimeSettings.cpuTargetPercent,
      stage: cpuTargetState.stage
    };
  });

  ipcMain.handle('cache:set-policy', (_event, policy) => {
    if (!['compact', 'balanced', 'persistent'].includes(policy)) {
      throw new Error('Política de cache inválida.');
    }

    runtimeSettings.cachePolicy = policy;
    saveSettings();
    nextCacheAt = Date.now();
    scheduleRuntimeWork();
    return runtimeSettings.cachePolicy;
  });

  ipcMain.handle('cache:optimize', async () => {
    const result = await refreshCacheStats({ forceClear: true });
    nextCacheAt = Date.now() + 5 * 60_000;
    if (rendererPage === 'performance') emitMetrics();
    scheduleRuntimeWork();
    return result;
  });

  ipcMain.on('ui:page', (_event, page) => {
    rendererPage = typeof page === 'string' ? page : 'accounts';
    nextMetricsAt = rendererPage === 'performance'
      ? Date.now()
      : Number.POSITIVE_INFINITY;
    if (rendererPage === 'performance' && cacheStats.updatedAt === 0) {
      nextCacheAt = Date.now();
    }
    scheduleRuntimeWork();
  });

  ipcMain.handle(
    'cpu-policy:set',
    (_event, pauseToolsWhenHidden, autoEcoOnBlur, autoEcoFps) => {
      runtimeSettings.backgroundCpuMode = 'compatibility';
      runtimeSettings.pauseToolsWhenHidden =
        pauseToolsWhenHidden !== false;
      runtimeSettings.autoEcoOnBlur = Boolean(autoEcoOnBlur);
      runtimeSettings.autoEcoFps = Math.max(
        5,
        Math.min(30, Number(autoEcoFps) || 20)
      );

      saveSettings();
      applyBackgroundCpuPolicy();
      void Promise.allSettled(
        Array.from(slots.values())
          .filter((slot) => slot.view)
          .map((slot) => applyPerformanceProfile(slot))
      );

      return {
        pauseToolsWhenHidden: runtimeSettings.pauseToolsWhenHidden,
        autoEcoOnBlur: runtimeSettings.autoEcoOnBlur,
        autoEcoFps: runtimeSettings.autoEcoFps
      };
    }
  );

  ipcMain.handle('layout:set', (_event, mode) => {
    layoutMode = mode === 'grid' ? 'grid' : 'focus';
    saveSettings();
    applyViewLayout();
    return layoutMode;
  });

  ipcMain.handle('account:select', (_event, gameId, rawIndex) => {
    const index = Number(rawIndex);
    const slot = getSlot(gameId, index);

    if (!slot || !slot.enabled) throw new Error('Conta inválida ou desativada.');

    if (gameId !== activeGameId) switchGame(gameId);

    selectedAccount = index;
    runtimeSettings.games[gameId].selectedAccount = index;
    saveSettings();
    createView(gameId, index);
    applyViewLayout();
    return selectedAccount;
  });

  ipcMain.handle('account:enable', (_event, gameId, rawIndex, enabled) => {
    const index = Number(rawIndex);
    const slot = getSlot(gameId, index);
    if (!slot) throw new Error('Conta inválida.');

    slot.enabled = Boolean(enabled);

    if (slot.enabled && gameShouldRun(gameId)) createView(gameId, index);
    else if (!slot.enabled) {
      destroyView(gameId, index);

      if (gameId === activeGameId && selectedAccount === index) {
        const accountCount = runtimeSettings.games[gameId]?.accountCount || DEFAULT_ACCOUNTS_PER_GAME;
        const fallback = Array.from({ length: accountCount }, (_, slotIndex) =>
          getSlot(gameId, slotIndex)
        ).find((item) => item.enabled);
        selectedAccount = fallback?.accountIndex ?? 0;
      }
    }

    saveSettings();
    applyViewLayout();
    return slot.enabled;
  });

  ipcMain.handle('account:rename', (_event, gameId, rawIndex, rawLabel) => {
    const index = Number(rawIndex);
    const accountCount = runtimeSettings.games[gameId]?.accountCount || DEFAULT_ACCOUNTS_PER_GAME;
    if (!GAMES[gameId] || !Number.isInteger(index) || index < 0 || index >= accountCount) {
      throw new Error('Conta inválida.');
    }

    const label =
      typeof rawLabel === 'string'
        ? rawLabel.trim().slice(0, 60)
        : '';

    runtimeSettings.games[gameId].labels[index] =
      label || `Conta ${index + 1}`;

    saveSettings();

    return runtimeSettings.games[gameId].labels[index];
  });

  ipcMain.handle('account:zoom', (_event, gameId, rawIndex, action, rawValue) => {
    const index = Number(rawIndex);
    const slot = getSlot(gameId, index);

    if (!slot) throw new Error('Conta inválida.');

    let zoom = Number(slot.zoomLevel) || 1;

    if (action === 'in') zoom += 0.1;
    else if (action === 'out') zoom -= 0.1;
    else if (action === 'reset') zoom = 1;
    else if (action === 'set') zoom = Number(rawValue);

    zoom = Math.max(0.5, Math.min(2, Math.round(zoom * 10) / 10));
    slot.zoomLevel = zoom;

    if (slot.view && !slot.view.webContents.isDestroyed()) {
      slot.view.webContents.setZoomFactor(zoom);
    }

    saveSettings();
    sendSlotState(slot);

    return zoom;
  });

  ipcMain.handle('account:reload', async (_event, gameId, rawIndex) => {
    const index = Number(rawIndex);
    const slot = getSlot(gameId, index);
    if (!slot?.view) throw new Error('Conta não aberta.');

    const ses = session.fromPartition(partitionName(gameId, index));
    await ses.clearStorageData();
    await ses.clearCache();

    slot.view.webContents.reload();
    return true;
  });

  ipcMain.handle('account:home', (_event, gameId, rawIndex) => {
    const index = Number(rawIndex);
    const slot = getSlot(gameId, index);
    if (!slot?.enabled) throw new Error('Conta desativada.');

    const view = slot.view || createView(gameId, index);
    void view.webContents.loadURL(GAMES[gameId].entryUrl);
    return true;
  });

  ipcMain.handle('account:mute', (_event, gameId, rawIndex, muted) => {
    const slot = getSlot(gameId, Number(rawIndex));
    if (!slot) throw new Error('Conta inválida.');

    slot.muted = Boolean(muted);
    slot.view?.webContents.setAudioMuted(slot.muted);
    saveSettings();
    sendSlotState(slot);
    return slot.muted;
  });

  ipcMain.handle('account:visual-eco', async (_event, gameId, rawIndex, enabled) => {
    const slot = getSlot(gameId, Number(rawIndex));
    if (!slot) throw new Error('Conta inválida.');

    slot.visualEco = Boolean(enabled);
    await updateVisualEco(slot);
    saveSettings();
    sendSlotState(slot);
    return slot.visualEco;
  });

  ipcMain.handle('account:fill-login', (_event, gameId, rawIndex) => {
    return fillLogin(gameId, Number(rawIndex));
  });

  ipcMain.handle('credentials:load', (_event, gameId) => {
    if (!GAMES[gameId]) throw new Error('Jogo inválido.');

    return loadCredentialsInternal(gameId).map(({ username, password, ...item }) => ({
      ...item,
      hasUsername: Boolean(username),
      hasPassword: Boolean(password)
    }));
  });

  ipcMain.handle('credentials:save', (_event, gameId, values) => {
    if (!GAMES[gameId]) throw new Error('Jogo inválido.');
    return saveCredentialsInternal(gameId, values);
  });

  ipcMain.handle('account:add', (_event, gameId) => {
    if (!GAMES[gameId]) throw new Error('Jogo inválido.');
    const gameSettings = runtimeSettings.games[gameId];
    const currentCount = gameSettings.accountCount || DEFAULT_ACCOUNTS_PER_GAME;
    if (currentCount >= MAX_ACCOUNTS_PER_GAME) {
      throw new Error(`Limite de ${MAX_ACCOUNTS_PER_GAME} contas por jogo atingido.`);
    }
    const newCount = currentCount + 1;
    gameSettings.accountCount = newCount;
    gameSettings.labels.push(`Conta ${newCount}`);
    gameSettings.enabled.push(false);
    gameSettings.muted.push(true);
    gameSettings.visualEco.push(true);
    gameSettings.zoomLevels.push(1);
    ensureSlotsForAllGames();

    // Ensure credentials file has empty entry for new account
    try {
      const creds = loadCredentialsInternal(gameId);
      if (creds.length < newCount) {
        creds.push({ slot: newCount - 1, username: '', password: '' });
        writeCredentialsFile(gameId, creds);
      }
    } catch {}

    saveSettings();
    return {
      accountCount: newCount,
      accountIndex: newCount - 1,
      accounts: Array.from({ length: newCount }, (_, index) =>
        visibleSlotState(getSlot(gameId, index))
      )
    };
  });

  ipcMain.handle('account:remove', (_event, gameId, rawIndex) => {
    if (!GAMES[gameId]) throw new Error('Jogo inválido.');
    const index = Number(rawIndex);
    const gameSettings = runtimeSettings.games[gameId];
    const currentCount = gameSettings.accountCount || DEFAULT_ACCOUNTS_PER_GAME;
    if (currentCount <= 1) {
      throw new Error('Cada jogo deve ter pelo menos 1 conta.');
    }
    if (index < 0 || index >= currentCount) {
      throw new Error('Conta inválida.');
    }
    const slot = getSlot(gameId, index);
    if (slot?.view) {
      destroyView(gameId, index);
    }
    if (slot?.oauthWindow && !slot.oauthWindow.isDestroyed()) {
      slot.oauthWindow.close();
    }
    gameSettings.labels.splice(index, 1);
    gameSettings.enabled.splice(index, 1);
    gameSettings.muted.splice(index, 1);
    gameSettings.visualEco.splice(index, 1);
    gameSettings.zoomLevels.splice(index, 1);
    gameSettings.accountCount = currentCount - 1;
    if (gameSettings.selectedAccount >= gameSettings.accountCount) {
      gameSettings.selectedAccount = gameSettings.accountCount - 1;
    }
    if (gameId === activeGameId && selectedAccount >= gameSettings.accountCount) {
      selectedAccount = gameSettings.accountCount - 1;
    }
    slots.delete(slotKey(gameId, index));
    for (let i = index + 1; i < currentCount; i++) {
      const oldKey = slotKey(gameId, i);
      const newKey = slotKey(gameId, i - 1);
      const s = slots.get(oldKey);
      if (s) {
        slots.delete(oldKey);
        s.accountIndex = i - 1;
        slots.set(newKey, s);
      }
    }

    // Also shift/remove credentials for this game
    try {
      const creds = loadCredentialsInternal(gameId);
      creds.splice(index, 1);
      writeCredentialsFile(gameId, creds);
    } catch {}

    if (gameSettings.proxies) {
      const newProxies = {};
      for (const [idx, proxy] of Object.entries(gameSettings.proxies)) {
        const idxNum = Number(idx);
        if (idxNum < index) {
          newProxies[idxNum] = proxy;
        } else if (idxNum > index) {
          newProxies[idxNum - 1] = proxy;
        }
      }
      gameSettings.proxies = newProxies;
    }

    ensureSlotsForAllGames();
    saveSettings();
    return {
      accountCount: gameSettings.accountCount,
      accounts: Array.from({ length: gameSettings.accountCount }, (_, i) =>
        visibleSlotState(getSlot(gameId, i))
      )
    };
  });

  ipcMain.handle('account:set-proxy', (_event, gameId, rawIndex, proxyConfig) => {
    if (!GAMES[gameId]) throw new Error('Jogo inválido.');
    const index = Number(rawIndex);
    const slot = getSlot(gameId, index);
    if (!slot) throw new Error('Conta inválida.');
    const gameSettings = runtimeSettings.games[gameId];
    if (!gameSettings.proxies) gameSettings.proxies = {};
    if (proxyConfig && typeof proxyConfig === 'object' && proxyConfig.host) {
      gameSettings.proxies[index] = {
        host: String(proxyConfig.host).trim(),
        port: Number(proxyConfig.port) || 8080,
        username: proxyConfig.username ? String(proxyConfig.username).trim() : '',
        password: proxyConfig.password ? String(proxyConfig.password) : ''
      };
    } else {
      delete gameSettings.proxies[index];
    }
    saveSettings();
    return gameSettings.proxies[index] || null;
  });

  ipcMain.handle('account:get-proxy', (_event, gameId, rawIndex) => {
    if (!GAMES[gameId]) throw new Error('Jogo inválido.');
    const index = Number(rawIndex);
    const gameSettings = runtimeSettings.games[gameId];
    return gameSettings.proxies?.[index] || null;
  });

  ipcMain.handle('extension:set-justpokedex', (_event, enabled) => {
    runtimeSettings.justPokedexEnabled = Boolean(enabled);
    saveSettings();
    reloadPokeIdleViews();
    return runtimeSettings.justPokedexEnabled;
  });

  ipcMain.handle('settings:save', (_event, values) => {
    runtimeSettings = {
      ...runtimeSettings,
      ...values,
      games: runtimeSettings.games
    };
    return saveSettings();
  });

  ipcMain.handle('session:clear', async (_event, gameId, rawIndex) => {
    const index = Number(rawIndex);
    if (!getSlot(gameId, index)) throw new Error('Conta inválida.');

    const ses = session.fromPartition(partitionName(gameId, index));
    await ses.clearStorageData();
    await ses.clearCache();

    const slot = getSlot(gameId, index);
    if (slot.view) void slot.view.webContents.loadURL(GAMES[gameId].entryUrl);
    return true;
  });

  ipcMain.handle('app:open-data', () => shell.openPath(app.getPath('userData')));

  ipcMain.handle('app:security-info', async () => {
    await dialog.showMessageBox(windowRef, {
      type: 'info',
      title: 'Segurança do fzN Idle Hub',
      message: 'Sessões multi-jogos isoladas',
      detail:
        'Cada jogo e cada conta usam uma partição própria. Credenciais são ' +
        'criptografadas pelo sistema. Navegação interna é limitada ao domínio ' +
        'configurado para o jogo selecionado.',
      buttons: ['OK']
    });
    return true;
  });

  ipcMain.handle('update:get-status', () => updateService.getStatus());

  ipcMain.handle('update:check', () => updateService.check(true));

  ipcMain.handle('update:download', () => updateService.download());

  ipcMain.handle('update:install', async () => {
    requireValidLicense();
    const status = updateService.getStatus();
    if (!status.downloaded || status.status !== 'ready') {
      throw new Error('Baixe e valide a atualização antes de instalar.');
    }

    const confirmation = await dialog.showMessageBox(windowRef, {
      type: 'question',
      title: 'Instalar atualização',
      message: `Instalar o fzN Idle Hub ${status.availableVersion} e reiniciar?`,
      detail:
        'O Hub será fechado somente após esta confirmação. As caçadas serão ' +
        'interrompidas durante a substituição e retomadas quando o aplicativo ' +
        'for iniciado novamente.',
      buttons: ['Cancelar', 'Instalar e reiniciar'],
      defaultId: 0,
      cancelId: 0,
      noLink: true
    });
    if (confirmation.response !== 1) return { cancelled: true };

    await updateService.installAndRestart();
    quitting = true;
    setImmediate(() => app.quit());
    return { cancelled: false, started: true };
  });
}

function scheduleLicenseExpiration() {
  if (licenseExpiryTimer) clearTimeout(licenseExpiryTimer);
  licenseExpiryTimer = null;

  const status = licenseService.getStatus();
  if (!status.valid || !status.expiresAt) return;
  const remaining = Date.parse(status.expiresAt) - Date.now();
  const delay = Math.max(1_000, Math.min(remaining, 24 * 60 * 60 * 1000));

  licenseExpiryTimer = setTimeout(async () => {
    licenseExpiryTimer = null;
    const current = licenseService.getStatus();
    if (current.valid) {
      scheduleLicenseExpiration();
      return;
    }

    if (windowRef && !windowRef.isDestroyed()) {
      await dialog.showMessageBox(windowRef, {
        type: 'warning',
        title: 'Licença necessária',
        message: current.message,
        detail: 'O Hub será reiniciado na tela de ativação.',
        buttons: ['OK'],
        noLink: true
      });
    }
    quitting = true;
    app.relaunch();
    app.quit();
  }, delay);
  licenseExpiryTimer.unref?.();
}

function startSleepProtection() {
  // backgroundThrottling:false (ver createView) só evita o Chromium suspender
  // o RENDERIZADOR quando a janela está oculta/minimizada. Isso não impede o
  // Windows de colocar a MÁQUINA INTEIRA para dormir (suspensão por
  // inatividade, fechar a tampa do notebook, etc.), o que pausa timers, rede
  // e a caça 24H de todas as contas ao mesmo tempo. 'prevent-app-suspension'
  // mantém o sistema acordado (a tela ainda pode apagar, sem custo extra de
  // energia relevante) mas garante que a caça continue processando.
  if (sleepBlockerId !== null && powerSaveBlocker.isStarted(sleepBlockerId)) return;
  sleepBlockerId = powerSaveBlocker.start('prevent-app-suspension');
}

function stopSleepProtection() {
  if (sleepBlockerId !== null && powerSaveBlocker.isStarted(sleepBlockerId)) {
    powerSaveBlocker.stop(sleepBlockerId);
  }
  sleepBlockerId = null;
}

function recoverAllEnabledSlotsAfterResume() {
  for (const slot of slots.values()) {
    if (!slot.enabled || !gameShouldRun(slot.gameId)) continue;
    resetSlotRecovery(slot);
    if (slot.view && !slot.view.webContents.isDestroyed()) {
      try {
        slot.view.webContents.reload();
        continue;
      } catch {}
    }
    if (slot.view) destroyView(slot.gameId, slot.accountIndex);
    createView(slot.gameId, slot.accountIndex);
  }
}

function startLicensedRuntime() {
  if (!licenseService.isValid()) return false;
  if (licensedRuntimeStarted) {
    scheduleLicenseExpiration();
    return true;
  }
  licensedRuntimeStarted = true;

  hiddenFor24h = Boolean(runtimeSettings.startHidden);
  syncRunningGames();

  const accountCount = runtimeSettings.games[activeGameId]?.accountCount || DEFAULT_ACCOUNTS_PER_GAME;
  if (!getSlot(activeGameId, selectedAccount).enabled) {
    const fallback = Array.from({ length: accountCount }, (_, index) =>
      getSlot(activeGameId, index)
    ).find((slot) => slot.enabled);
    selectedAccount = fallback?.accountIndex ?? 0;
  }

  applyBackgroundCpuPolicy();
  applyViewLayout();
  startRuntimeScheduler();
  updateService.start();
  createTray();
  scheduleLicenseExpiration();
  startSleepProtection();

  if (hiddenFor24h) windowRef.hide();
  else windowRef.show();
  return true;
}

function createWindow() {
  runtimeSettings = loadSettings();
  ensureSlotsForAllGames();
  activeGameId = runtimeSettings.activeGameId;
  layoutMode = runtimeSettings.layoutMode;
  selectedAccount = runtimeSettings.games[activeGameId].selectedAccount;

  for (const gameId of GAME_IDS) {
    const gameSettings = runtimeSettings.games[gameId];
    const accountCount = gameSettings.accountCount || DEFAULT_ACCOUNTS_PER_GAME;

    for (let index = 0; index < accountCount; index++) {
      const slot = getSlot(gameId, index);
      slot.enabled = gameSettings.enabled[index];
      slot.muted = gameSettings.muted[index];
      slot.visualEco = gameSettings.visualEco[index];
      slot.zoomLevel = gameSettings.zoomLevels[index];
      slot.status = slot.enabled ? 'waiting' : 'disabled';
    }
  }

  windowRef = new BrowserWindow({
    title: APP_NAME,
    width: 1480,
    height: 920,
    minWidth: 1080,
    minHeight: 700,
    show: false,
    autoHideMenuBar: true,
    backgroundColor: '#0b0e14',
    icon: path.join(__dirname, '..', '..', 'assets', 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, '..', 'preload', 'shell-preload.js'),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      webSecurity: true,
      spellcheck: false,
      devTools: false,
      backgroundThrottling: true
    }
  });

  Menu.setApplicationMenu(null);

  windowRef.webContents.setWindowOpenHandler(({ url }) => {
    openExternalSafe(url);
    return { action: 'deny' };
  });

  void windowRef.loadFile(
    path.join(__dirname, '..', 'renderer', 'index.html')
  );

  windowRef.on('focus', () => {
    hubWindowFocused = true;
    if (runtimeSettings.autoEcoOnBlur === true) {
      void Promise.allSettled(
        Array.from(slots.values())
          .filter((slot) => slot.view)
          .map((slot) => applyPerformanceProfile(slot))
      );
    }
  });

  windowRef.on('blur', () => {
    hubWindowFocused = false;
    if (runtimeSettings.autoEcoOnBlur === true) {
      void Promise.allSettled(
        Array.from(slots.values())
          .filter((slot) => slot.view)
          .map((slot) => applyPerformanceProfile(slot))
      );
    }
  });

  windowRef.on('resize', applyViewLayout);

  windowRef.on('minimize', (event) => {
    if (!licensedRuntimeStarted || !runtimeSettings.background24h) return;
    event.preventDefault();
    hideWindowFor24h();
  });

  windowRef.on('close', (event) => {
    if (!quitting && licensedRuntimeStarted && runtimeSettings.closeToTray) {
      event.preventDefault();

      hideWindowFor24h();
    }
  });

  windowRef.webContents.once('did-finish-load', () => {
    if (SMOKE_TEST) {
      setTimeout(() => app.exit(0), 250);
      return;
    }

    if (!startLicensedRuntime()) windowRef.show();
  });
}

app.whenReady().then(() => {
  licenseService = new LicenseService({
    app,
    publicKeyPath: path.join(__dirname, 'license-public.pem')
  });
  licenseService.initialize();
  updateService = new UpdateService({
    app,
    net,
    currentVersion: app.getVersion(),
    publicKeyPath: path.join(__dirname, 'update-public.pem'),
    helperSourcePath: path.join(__dirname, '..', 'windows', 'apply-update.ps1'),
    onStatus: (status) => {
      if (windowRef && !windowRef.isDestroyed()) {
        windowRef.webContents.send('update:status', status);
      }
    }
  });
  registerIpc();
  createWindow();
});

app.on('second-instance', restoreWindowFrom24h);

app.on('before-quit', () => {
  quitting = true;
  if (schedulerTimer) clearTimeout(schedulerTimer);
  updateService?.stop();
  if (licenseExpiryTimer) clearTimeout(licenseExpiryTimer);
  stopSleepProtection();
});

// Segunda camada de proteção: se o sistema ainda assim suspender (ex.: bateria
// crítica, política do Windows que ignora o power save blocker, hibernação
// manual), reconecta todas as contas habilitadas assim que a máquina acordar,
// em vez de deixar a caça parada até o usuário notar e reiniciar o Hub.
powerMonitor.on('resume', () => {
  if (!licensedRuntimeStarted || quitting) return;
  recoverAllEnabledSlotsAfterResume();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
