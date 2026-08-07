'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld(
  'fzn',
  Object.freeze({
    getState: () => ipcRenderer.invoke('app:get-state'),
    getLicenseStatus: () => ipcRenderer.invoke('license:get-status'),
    activateLicense: (license) => ipcRenderer.invoke('license:activate', license),
    importLicenseFile: () => ipcRenderer.invoke('license:import-file'),
    copyMachineCode: () => ipcRenderer.invoke('license:copy-machine-code'),
    sendViewLayout: (rects) => ipcRenderer.send('views:layout', rects),
    setCurrentPage: (page) => ipcRenderer.send('ui:page', page),

    switchGame: (gameId) => ipcRenderer.invoke('game:switch', gameId),
    setGameKeepAlive: (gameId, enabled) =>
      ipcRenderer.invoke('game:set-keep-alive', gameId, enabled),
    setVisibleGames: (gameIds) =>
      ipcRenderer.invoke('game:set-visible', gameIds),
    saveCustomGame: (game) =>
      ipcRenderer.invoke('game:custom-save', game),
    removeCustomGame: (gameId) =>
      ipcRenderer.invoke('game:custom-remove', gameId),
    setPerformanceMode: (gameId, mode, targetFps) =>
      ipcRenderer.invoke('game:set-performance-mode', gameId, mode, targetFps),
    setCpuTarget: (enabled, target) =>
      ipcRenderer.invoke('cpu-target:set', enabled, target),
    runPerformanceDiagnostic: () =>
      ipcRenderer.invoke('performance:diagnose'),
    setCpuPolicy: (
      pauseToolsWhenHidden,
      autoEcoOnBlur,
      autoEcoFps
    ) =>
      ipcRenderer.invoke(
        'cpu-policy:set',
        pauseToolsWhenHidden,
        autoEcoOnBlur,
        autoEcoFps
      ),
    setCachePolicy: (policy) =>
      ipcRenderer.invoke('cache:set-policy', policy),
    optimizeCache: () =>
      ipcRenderer.invoke('cache:optimize'),
    emptyWorkingSets: () =>
      ipcRenderer.invoke('memory:empty-working-sets'),
    emptyStandbyList: () =>
      ipcRenderer.invoke('memory:empty-standby-list'),
    setLayout: (mode) => ipcRenderer.invoke('layout:set', mode),

    selectAccount: (gameId, index) =>
      ipcRenderer.invoke('account:select', gameId, index),
    enableAccount: (gameId, index, enabled) =>
      ipcRenderer.invoke('account:enable', gameId, index, enabled),
    reloadAccount: (gameId, index) =>
      ipcRenderer.invoke('account:reload', gameId, index),
    renameAccount: (gameId, index, label) =>
      ipcRenderer.invoke('account:rename', gameId, index, label),
    zoomAccount: (gameId, index, action, value) =>
      ipcRenderer.invoke('account:zoom', gameId, index, action, value),
    homeAccount: (gameId, index) =>
      ipcRenderer.invoke('account:home', gameId, index),
    muteAccount: (gameId, index, muted) =>
      ipcRenderer.invoke('account:mute', gameId, index, muted),
    setVisualEco: (gameId, index, enabled) =>
      ipcRenderer.invoke('account:visual-eco', gameId, index, enabled),
    fillLogin: (gameId, index) =>
      ipcRenderer.invoke('account:fill-login', gameId, index),
    addAccount: (gameId) =>
      ipcRenderer.invoke('account:add', gameId),
    removeAccount: (gameId, index) =>
      ipcRenderer.invoke('account:remove', gameId, index),
    setProxy: (gameId, index, proxyConfig) =>
      ipcRenderer.invoke('account:set-proxy', gameId, index, proxyConfig),
    getProxy: (gameId, index) =>
      ipcRenderer.invoke('account:get-proxy', gameId, index),

    loadCredentials: (gameId) =>
      ipcRenderer.invoke('credentials:load', gameId),
    saveCredentials: (gameId, values) =>
      ipcRenderer.invoke('credentials:save', gameId, values),

    saveSettings: (values) =>
      ipcRenderer.invoke('settings:save', values),
    setJustPokedexEnabled: (enabled) =>
      ipcRenderer.invoke('extension:set-justpokedex', enabled),
    clearSession: (gameId, index) =>
      ipcRenderer.invoke('session:clear', gameId, index),

    openDataFolder: () => ipcRenderer.invoke('app:open-data'),
    showSecurityInfo: () => ipcRenderer.invoke('app:security-info'),

    getUpdateStatus: () => ipcRenderer.invoke('update:get-status'),
    checkForUpdates: () => ipcRenderer.invoke('update:check'),
    downloadUpdate: () => ipcRenderer.invoke('update:download'),
    installUpdate: () => ipcRenderer.invoke('update:install'),

    onUpdateStatus: (callback) => {
      if (typeof callback !== 'function') return () => {};
      const handler = (_event, value) => callback(value);
      ipcRenderer.on('update:status', handler);
      return () => ipcRenderer.removeListener('update:status', handler);
    },

    onPerformanceMetrics: (callback) => {
      if (typeof callback !== 'function') return () => {};
      const handler = (_event, value) => callback(value);
      ipcRenderer.on('performance:metrics', handler);
      return () => ipcRenderer.removeListener('performance:metrics', handler);
    },

    onAccountState: (callback) => {
      if (typeof callback !== 'function') return () => {};
      const handler = (_event, value) => callback(value);
      ipcRenderer.on('account:state', handler);
      return () => ipcRenderer.removeListener('account:state', handler);
    },

    onGameIcon: (callback) => {
      if (typeof callback !== 'function') return () => {};
      const handler = (_event, value) => callback(value);
      ipcRenderer.on('game:icon', handler);
      return () => ipcRenderer.removeListener('game:icon', handler);
    },

    onGameChanged: (callback) => {
      if (typeof callback !== 'function') return () => {};
      const handler = (_event, value) => callback(value);
      ipcRenderer.on('game:changed', handler);
      return () => ipcRenderer.removeListener('game:changed', handler);
    }
  })
);
