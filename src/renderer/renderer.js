'use strict';

const state = {
  app: null,
  games: {},
  activeGameId: 'pokeidleworld',
  selectedAccount: 0,
  layoutMode: 'focus',
  page: 'accounts',
  accounts: [],
  credentials: [],
  processDiagnostic: null,
  update: null,
  license: null,
  metrics: {
    cpu: 0,
    memoryBytes: 0,
    processCount: 0,
    cacheBytes: 0,
    cpuTargetEnabled: false,
    cpuTargetPercent: 15,
    cpuTargetAverage: 0,
    cpuTargetStage: 0
  }
};

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const GAME_COLLATOR = new Intl.Collator('pt-BR', {
  sensitivity: 'base',
  numeric: true
});
const FRAME_LIMITER_BLOCKED_GAMES = new Set([
  'baiakidle',
  'dragonballidle',
  'pokehunt',
  'stonegy'
]);

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#039;'
  })[character]);
}

function game() {
  return state.games[state.activeGameId];
}

function gameSettings() {
  return state.app.settings.games[state.activeGameId];
}

function sortedGames() {
  return Object.values(state.games).sort((left, right) =>
    GAME_COLLATOR.compare(left.shortName, right.shortName)
  );
}

function frameLimiterBlocked(gameId) {
  return (
    FRAME_LIMITER_BLOCKED_GAMES.has(gameId) ||
    state.games[gameId]?.custom === true
  );
}

function visibleGameIds() {
  const configured = Array.isArray(state.app.settings.visibleGameIds)
    ? state.app.settings.visibleGameIds
    : Object.keys(state.games);
  return new Set(configured.filter((gameId) => state.games[gameId]));
}

function createGameIcon(item) {
  const icon = document.createElement('span');
  icon.className = 'game-icon';

  const discoveredIcon = state.app.gameIcons?.[item.id] || item.iconUrl;
  const initialIcon = item.iconFile
    ? `../../assets/games/${item.iconFile}`
    : discoveredIcon;

  if (!initialIcon) {
    icon.textContent = item.initials;
    return icon;
  }

  const iconImage = document.createElement('img');
  iconImage.alt = '';
  iconImage.loading = 'lazy';
  iconImage.src = initialIcon;
  iconImage.addEventListener('error', () => {
    if (
      item.iconFile &&
      discoveredIcon &&
      iconImage.dataset.remoteFallback !== '1'
    ) {
      iconImage.dataset.remoteFallback = '1';
      iconImage.src = discoveredIcon;
      return;
    }

    iconImage.remove();
    icon.textContent = item.initials;
  });

  icon.appendChild(iconImage);
  return icon;
}

function labelFor(index) {
  return gameSettings().labels[index] || `Conta ${index + 1}`;
}

function showToast(message) {
  const element = $('#toast');
  element.textContent = message;
  element.classList.add('show');
  clearTimeout(showToast.timer);
  showToast.timer = setTimeout(() => element.classList.remove('show'), 2600);
}

function friendlyError(error, fallback = 'A operação falhou.') {
  const message = String(error?.message || fallback);
  return message
    .replace(/^Error invoking remote method '[^']+':\s*/i, '')
    .replace(/^Error:\s*/i, '')
    .trim() || fallback;
}

function formatLicenseDate(value) {
  if (!value) return 'Vitalícia';
  try {
    return new Intl.DateTimeFormat('pt-BR', {
      dateStyle: 'medium',
      timeStyle: 'short'
    }).format(new Date(value));
  } catch {
    return value;
  }
}

function renderLicenseStatus(value = state.license) {
  if (!value) return;
  state.license = value;

  const gate = $('#licenseGate');
  const hub = $('#hubShell');
  const message = $('#licenseGateMessage');
  $('#licenseMachineCode').textContent = value.machineCode || 'Indisponível';

  if (!value.valid) {
    gate.hidden = false;
    hub.hidden = true;
    message.textContent = value.message || 'Ative uma licença para usar o Hub.';
    message.classList.toggle('error', value.status !== 'missing');
    return;
  }

  gate.hidden = true;
  hub.hidden = false;
  message.classList.remove('error');
  $('#licenseSettingsMessage').textContent = value.message;
  $('#licenseCustomer').textContent = value.customer || '—';
  $('#licenseExpiration').textContent = formatLicenseDate(value.expiresAt);
  $('#licenseBinding').textContent = value.boundToMachine
    ? 'Vinculada a este computador'
    : 'Transferível';
}

function bindLicenseEvents() {
  const copy = async () => {
    try {
      await window.fzn.copyMachineCode();
      if (!state.license?.valid) {
        $('#licenseGateMessage').textContent = 'Código da máquina copiado.';
        $('#licenseGateMessage').classList.remove('error');
      }
      showToast('Código da máquina copiado.');
    } catch (error) {
      showToast(friendlyError(error, 'Não foi possível copiar o código.'));
    }
  };

  $('#copyMachineCode').addEventListener('click', copy);

  $('#activateLicense').addEventListener('click', async () => {
    const button = $('#activateLicense');
    button.disabled = true;
    try {
      const status = await window.fzn.activateLicense($('#licenseToken').value);
      renderLicenseStatus(status);
      window.location.reload();
    } catch (error) {
      const message = friendlyError(error, 'A licença não pôde ser ativada.');
      $('#licenseGateMessage').textContent = message;
      $('#licenseGateMessage').classList.add('error');
      showToast(message);
    } finally {
      button.disabled = false;
    }
  });

  const importLicense = async () => {
    try {
      const result = await window.fzn.importLicenseFile();
      if (result.cancelled) return;
      renderLicenseStatus(result.status);
      window.location.reload();
    } catch (error) {
      const message = friendlyError(error, 'O arquivo de licença não pôde ser importado.');
      $('#licenseGateMessage').textContent = message;
      $('#licenseGateMessage').classList.add('error');
      showToast(message);
    }
  };

  $('#importLicense').addEventListener('click', importLicense);
  $('#replaceLicenseFile').addEventListener('click', importLicense);
}

function applyGameTheme() {
  const current = game();
  document.documentElement.style.setProperty('--accent', current.accent);
  document.documentElement.style.setProperty(
    '--accent-soft',
    `color-mix(in srgb, ${current.accent} 14%, transparent)`
  );

  $('#title').textContent = current.name;
  $('#subtitle').textContent = 'Gerencie até quatro contas independentes.';
  $('#gameInitials').textContent = current.initials;
  $('#credentialsTitle').textContent = `Acessos — ${current.name}`;
  if ($('#performanceGameName')) {
    $('#performanceGameName').textContent = current.name;
  }
  $('#sessionDescription').textContent =
    `Cookies, cache e login de ${current.name}.`;

  $('#keepAliveGame').checked =
    Boolean(state.app.settings.games[state.activeGameId].keepAlive);

  $$('.game-button').forEach((button) => {
    button.classList.toggle(
      'active',
      button.dataset.gameId === state.activeGameId
    );
  });
}

function renderGameMenu() {
  const menu = $('#gameMenu');
  menu.replaceChildren();
  const visibleIds = visibleGameIds();

  sortedGames().filter((item) => visibleIds.has(item.id)).forEach((item) => {
    const button = document.createElement('button');
    button.className = 'game-button';
    button.dataset.gameId = item.id;
    button.classList.toggle(
      'background-active',
      Boolean(state.app.settings.games[item.id].keepAlive)
    );

    const icon = createGameIcon(item);

    const label = document.createElement('span');
    label.textContent = item.shortName;

    button.append(icon, label);

    button.addEventListener('click', async () => {
      try {
        const result = await window.fzn.switchGame(item.id);
        state.activeGameId = result.gameId;
        state.selectedAccount = result.selectedAccount;
        state.accounts = result.accounts;
        state.credentials = await window.fzn.loadCredentials(item.id);

        applyGameTheme();
        renderGameCatalog();
        renderTabs();
        renderCredentials();
        renderClearButtons();
        updateViewArea();
        updateFooter();
        sendViewLayout();
      } catch (error) {
        showToast(error.message);
      }
    });

    menu.appendChild(button);
  });
}

function setGameCatalogOpen(open) {
  const panel = $('#gameCatalogPanel');
  const menu = $('#gameMenu');
  const trigger = $('#gameCatalogButton');
  panel.hidden = !open;
  menu.hidden = open;
  $('.shell').classList.toggle('catalog-open', open);
  trigger.setAttribute('aria-expanded', String(open));
  trigger.textContent = open ? '×' : '☰';
  trigger.setAttribute(
    'aria-label',
    open ? 'Fechar jogos disponíveis' : 'Escolher jogos visíveis'
  );
  if (open) {
    showGameCatalogList();
    renderGameCatalog();
  } else {
    showGameCatalogList();
  }
}

function applyGameRegistryResult(result) {
  state.games = result.games;
  state.app.games = result.games;
  state.app.settings = result.settings;
  state.app.gameIcons = result.gameIcons || {};
  renderGameMenu();
  renderGameCatalog();
  applyGameTheme();
}

function showGameCatalogList() {
  const list = $('#gameCatalogList');
  const form = $('#customGameForm');
  if (!list || !form) return;
  list.hidden = false;
  form.hidden = true;
  $('#customGameFormMessage').textContent = '';
}

function showCustomGameEditor(item = null) {
  $('#gameCatalogList').hidden = true;
  $('#customGameForm').hidden = false;
  $('#customGameFormTitle').textContent = item ? 'Editar jogo' : 'Adicionar jogo';
  $('#customGameId').value = item?.id || '';
  $('#customGameName').value = item?.name || '';
  $('#customGameShortName').value = item?.shortName || '';
  $('#customGameUrl').value = item?.entryUrl || '';
  $('#customGameUrl').disabled = Boolean(item);
  $('#customGameUrlHint').textContent = item
    ? 'Para trocar o endereço, remova o jogo e adicione-o novamente.'
    : 'Use o endereço inicial do jogo. Somente HTTPS é aceito.';
  $('#customGameAccent').value = item?.accent || '#5b8cff';
  $('#customGameFormMessage').textContent = '';
  $('#customGameName').focus();
}

function renderGameCatalog() {
  const target = $('#gameCatalogOptions');
  if (!target) return;

  target.replaceChildren();
  const currentVisibleIds = visibleGameIds();

  for (const item of sortedGames()) {
    const option = document.createElement('div');
    option.className = 'game-catalog-option';

    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.checked = currentVisibleIds.has(item.id);
    checkbox.disabled = item.id === state.activeGameId;
    checkbox.title = checkbox.disabled
      ? 'Abra outro jogo antes de ocultar este.'
      : '';

    const details = document.createElement('span');
    details.className = 'game-catalog-details';

    const label = document.createElement('span');
    label.className = 'game-catalog-name';
    label.textContent = item.shortName;

    const status = document.createElement('small');
    status.className = 'game-catalog-status';
    status.textContent = state.app.settings.games[item.id].keepAlive
      ? '24H ativo'
      : item.custom === true
        ? 'Personalizado'
        : 'Disponível';

    details.append(label, status);

    const controls = document.createElement('span');
    controls.className = 'game-catalog-controls';

    if (item.custom === true) {
      const editButton = document.createElement('button');
      editButton.type = 'button';
      editButton.className = 'game-catalog-action';
      editButton.textContent = '✎';
      editButton.title = `Editar ${item.shortName}`;
      editButton.setAttribute('aria-label', `Editar ${item.shortName}`);
      editButton.addEventListener('click', () => showCustomGameEditor(item));

      const removeButton = document.createElement('button');
      removeButton.type = 'button';
      removeButton.className = 'game-catalog-action danger';
      removeButton.textContent = '×';
      removeButton.disabled =
        item.id === state.activeGameId ||
        state.app.settings.games[item.id].keepAlive === true;
      removeButton.title = removeButton.disabled
        ? 'Abra outro jogo e desative o modo 24H antes de remover.'
        : `Remover ${item.shortName}`;
      removeButton.setAttribute('aria-label', `Remover ${item.shortName}`);
      removeButton.addEventListener('click', async () => {
        if (!window.confirm(
          `Remover ${item.shortName} do Hub? Os dados de sessão não serão apagados.`
        )) return;

        try {
          const result = await window.fzn.removeCustomGame(item.id);
          applyGameRegistryResult(result);
          showToast(`${item.shortName} foi removido do catálogo.`);
        } catch (error) {
          showToast(error.message);
        }
      });

      controls.append(editButton, removeButton);
    }

    controls.appendChild(checkbox);

    checkbox.addEventListener('change', async () => {
      const nextVisibleIds = visibleGameIds();
      if (checkbox.checked) nextVisibleIds.add(item.id);
      else nextVisibleIds.delete(item.id);

      if (nextVisibleIds.size === 0) {
        checkbox.checked = true;
        showToast('Mantenha pelo menos um jogo visível.');
        return;
      }

      try {
        const savedIds = await window.fzn.setVisibleGames(
          [...nextVisibleIds]
        );
        state.app.settings.visibleGameIds = savedIds;
        renderGameMenu();
        renderGameCatalog();
        applyGameTheme();
      } catch (error) {
        checkbox.checked = !checkbox.checked;
        showToast(error.message);
      }
    });

    option.append(createGameIcon(item), details, controls);
    target.appendChild(option);
  }
}

function setPage(page) {
  state.page = page;
  window.fzn.setCurrentPage(page);

  $$('.nav-button').forEach((button) => {
    button.classList.toggle('active', button.dataset.page === page);
  });

  $$('.page').forEach((section) => {
    section.classList.toggle('active', section.id === `${page}Page`);
  });

  $('#runVisibleDiagnostic').hidden = page !== 'accounts';

  if (page === 'performance') {
    renderPerformanceSettings();
    if (state.processDiagnostic) {
      renderProcessDiagnostic(state.processDiagnostic);
    }
  }

  requestAnimationFrame(sendViewLayout);
}

let inlineRename = null;

async function selectAccount(index) {
  try {
    const account = state.accounts[index];

    if (!account.enabled) {
      account.enabled = await window.fzn.enableAccount(
        state.activeGameId,
        index,
        true
      );
    }

    state.selectedAccount = await window.fzn.selectAccount(
      state.activeGameId,
      index
    );

    renderTabs();
    updateViewArea();
    updateFooter();
    sendViewLayout();
  } catch (error) {
    showToast(error.message);
  }
}

function createAccountSelectButton(index, label) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'account-select-button';
  button.setAttribute('aria-label', `Abrir ${label}`);

  const text = document.createElement('span');
  text.className = 'account-tab-label';
  text.textContent = label;
  button.appendChild(text);

  button.addEventListener('click', () => {
    void selectAccount(index);
  });

  return button;
}

function restoreInlineRename(editor, label) {
  if (!editor.input.isConnected) return;

  const selectButton = createAccountSelectButton(editor.index, label);
  editor.input.replaceWith(selectButton);
  editor.tab.classList.remove('renaming');
  editor.editButton.hidden = false;
}

function updateAccountLabelDisplays(gameId, index, label) {
  if (state.activeGameId !== gameId) return;

  const tabLabel = $(
    `.account-tab[data-index="${index}"] .account-tab-label`
  );
  if (tabLabel) {
    tabLabel.textContent = label;
    tabLabel.closest('button')?.setAttribute('aria-label', `Abrir ${label}`);
  }

  const editButton = $(
    `.account-tab[data-index="${index}"] .account-rename-button`
  );
  if (editButton) {
    editButton.title = `Renomear ${label}`;
    editButton.setAttribute('aria-label', `Renomear ${label}`);
  }

  const credentialLabel = $(
    `.credential-card[data-index="${index}"] .credential-account-label`
  );
  if (credentialLabel) credentialLabel.textContent = label;

  const clearButton = $(
    `#clearButtons button[data-index="${index}"]`
  );
  if (clearButton) clearButton.textContent = `Limpar sessão — ${label}`;

  if (state.selectedAccount === index) updateFooter();
}

function cancelInlineRename() {
  const editor = inlineRename;
  if (!editor || editor.finished) return;

  editor.finished = true;
  inlineRename = null;
  restoreInlineRename(editor, editor.originalLabel);
}

async function saveInlineRename() {
  const editor = inlineRename;
  if (!editor || editor.finished) return;

  editor.finished = true;
  inlineRename = null;

  const requestedLabel = editor.input.value.trim().slice(0, 60);
  const optimisticLabel = requestedLabel || `Conta ${editor.index + 1}`;
  restoreInlineRename(editor, optimisticLabel);

  try {
    const label = await window.fzn.renameAccount(
      editor.gameId,
      editor.index,
      requestedLabel
    );

    state.app.settings.games[editor.gameId].labels[editor.index] = label;
    updateAccountLabelDisplays(editor.gameId, editor.index, label);
    showToast('Nome da conta atualizado.');
  } catch (error) {
    updateAccountLabelDisplays(
      editor.gameId,
      editor.index,
      editor.originalLabel
    );
    showToast(error.message);
  }
}

function startInlineRename(index) {
  if (
    inlineRename &&
    !inlineRename.finished &&
    inlineRename.index === index &&
    inlineRename.gameId === state.activeGameId
  ) {
    inlineRename.input.focus();
    inlineRename.input.select();
    return;
  }

  const tab = $(`.account-tab[data-index="${index}"]`);
  if (!tab) return;

  const selectButton = $('.account-select-button', tab);
  const editButton = $('.account-rename-button', tab);
  if (!selectButton || !editButton) return;

  const originalLabel = labelFor(index);
  const input = document.createElement('input');
  input.className = 'account-rename-input';
  input.type = 'text';
  input.maxLength = 60;
  input.autocomplete = 'off';
  input.value = originalLabel;
  input.setAttribute(
    'aria-label',
    `Novo nome da conta ${index + 1}`
  );

  inlineRename = {
    gameId: state.activeGameId,
    index,
    originalLabel,
    input,
    tab,
    editButton,
    finished: false
  };

  tab.classList.add('renaming');
  editButton.hidden = true;
  selectButton.replaceWith(input);

  input.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      void saveInlineRename();
    } else if (event.key === 'Escape') {
      event.preventDefault();
      cancelInlineRename();
    }
  });

  input.addEventListener('blur', () => {
    void saveInlineRename();
  });

  input.focus();
  input.select();
}

function renderTabs() {
  const target = $('#accountTabs');
  if (inlineRename && !inlineRename.finished) {
    void saveInlineRename();
  }
  target.replaceChildren();

  state.accounts.forEach((account, index) => {
    const tab = document.createElement('div');
    tab.className = 'account-tab';
    tab.dataset.index = String(index);
    tab.classList.toggle('active', state.selectedAccount === index);
    tab.classList.toggle('disabled', !account.enabled);

    const dot = document.createElement('i');
    dot.className = 'account-status-dot';
    if (!account.loaded) {
      dot.style.background = account.enabled ? '#d9a441' : '#5d6878';
    }

    const label = labelFor(index);
    const selectButton = createAccountSelectButton(index, label);
    const editButton = document.createElement('button');
    editButton.type = 'button';
    editButton.className = 'account-rename-button';
    editButton.textContent = '✏️';
    editButton.title = `Renomear ${label}`;
    editButton.setAttribute('aria-label', `Renomear ${label}`);
    editButton.addEventListener('click', (event) => {
      event.stopPropagation();
      startInlineRename(index);
    });

    tab.append(dot, selectButton, editButton);
    target.appendChild(tab);
  });
}

function updateTabState(index) {
  const tab = $(`.account-tab[data-index="${index}"]`);
  const account = state.accounts[index];
  if (!tab || !account) return;

  tab.classList.toggle('active', state.selectedAccount === index);
  tab.classList.toggle('disabled', !account.enabled);

  const dot = $('.account-status-dot', tab);
  if (dot) {
    dot.style.background = account.loaded
      ? ''
      : account.enabled
        ? '#d9a441'
        : '#5d6878';
  }
}

function updateViewArea() {
  const area = $('#viewArea');
  area.classList.toggle('focus', state.layoutMode === 'focus');
  area.classList.toggle('grid', state.layoutMode === 'grid');

  $$('.game-slot').forEach((slot, index) => {
    slot.classList.toggle(
      'active',
      state.layoutMode === 'grid' || index === state.selectedAccount
    );
  });

  $('#focusButton').classList.toggle('selected', state.layoutMode === 'focus');
  $('#gridButton').classList.toggle('selected', state.layoutMode === 'grid');
}

function updateFooter() {
  const account = state.accounts[state.selectedAccount];
  if (!account) return;

  const status = {
    disabled: 'desativada',
    waiting: 'aguardando',
    loading: 'carregando',
    ready: 'conectada',
    error: 'erro ao carregar',
    crashed: 'processo encerrado'
  }[account.status] || account.status;

  $('#currentStatus').textContent =
    `${game().shortName} · ${labelFor(state.selectedAccount)} — ${status}`;

  $('#muteButton').textContent =
    account.muted ? 'Áudio: mudo' : 'Áudio: ligado';

  $('#ecoButton').textContent =
    account.visualEco ? 'Visual leve: ativo' : 'Visual leve: desligado';

  $('#zoomValue').textContent =
    `${Math.round((Number(account.zoomLevel) || 1) * 100)}%`;
}


function formatBytes(bytes) {
  const megabytes = (Number(bytes) || 0) / (1024 * 1024);
  return `${megabytes.toFixed(megabytes >= 100 ? 0 : 1)} MB`;
}

function renderUpdateStatus(value = state.update) {
  if (!value) return;
  state.update = value;

  const labels = {
    idle: 'Não verificado',
    checking: 'Verificando',
    'up-to-date': 'Atualizado',
    unpublished: 'Ainda não publicado',
    available: 'Disponível',
    downloading: 'Baixando',
    ready: 'Pronto',
    installing: 'Instalando',
    error: 'Erro'
  };
  const badge = $('#updateStatusBadge');
  badge.textContent = labels[value.status] || 'Aguardando';
  badge.classList.toggle('error', value.status === 'error');
  badge.classList.toggle(
    'ready',
    ['up-to-date', 'unpublished', 'available', 'ready'].includes(value.status)
  );

  $('#installedVersion').textContent = `v${value.installedVersion}`;
  $('#availableVersion').textContent = value.availableVersion
    ? `v${value.availableVersion}`
    : '—';
  $('#updateMessage').textContent = value.message || '';

  const progress = $('#updateProgress');
  progress.value = Math.max(0, Math.min(100, Number(value.progress) || 0));
  progress.textContent = `${progress.value}%`;
  progress.hidden = !['downloading', 'ready'].includes(value.status);

  const busy = ['checking', 'downloading', 'installing'].includes(value.status);
  $('#checkUpdates').disabled = busy;
  $('#downloadUpdate').disabled = value.status !== 'available';
  $('#installUpdate').disabled = !(
    value.status === 'ready' && value.downloaded && value.canInstall
  );
}

function profileLabel(mode) {
  return {
    normal: 'Normal',
    safe: 'Seguro',
    experimental: 'Experimental'
  }[mode] || mode;
}

function cpuTargetStageLabel(stage) {
  return {
    0: 'observando',
    1: 'leve',
    2: 'forte',
    3: 'máxima'
  }[Number(stage) || 0] || 'observando';
}

function renderPerformanceSettings() {
  const settings = gameSettings();
  let mode = settings.performanceMode || 'safe';

  $('#performancePage').classList.toggle(
    'compact',
    Boolean(state.app.settings.compactPerformanceCards)
  );

  $('#performanceGameName').textContent = game().name;
  $('#cpuTargetEnabled').checked =
    state.app.settings.cpuTargetEnabled !== false;
  $('#cpuTargetPercent').value = String(
    state.app.settings.cpuTargetPercent || 15
  );
  $('#cpuTargetPercent').disabled = !$('#cpuTargetEnabled').checked;

  // FPS fixos por modo: Normal=sem limite, Seguro=45, Experimental=30
  const modeFps = {
    normal: 'Sem limite',
    safe: '45 FPS',
    experimental: '30 FPS'
  };

  $('#targetFps').value = modeFps[mode] || '45 FPS';
  $('#targetFps').disabled = true; // Fixo por modo, não editável

  // Atualiza labels dos radio buttons
  const normalRadio = $('input[name="performanceMode"][value="normal"]');
  const safeRadio = $('input[name="performanceMode"][value="safe"]');
  const expRadio = $('input[name="performanceMode"][value="experimental"]');

  if (normalRadio) {
    const opt = normalRadio.closest('.performance-option');
    const small = opt?.querySelector('small');
    if (small) small.textContent = 'Sem limite de FPS. Máxima compatibilidade.';
  }
  if (safeRadio) {
    const opt = safeRadio.closest('.performance-option');
    const small = opt?.querySelector('small');
    if (small) small.textContent = 'Limita a 45 FPS. Desativa animações e elementos visuais conhecidos.';
  }
  if (expRadio) {
    const opt = expRadio.closest('.performance-option');
    const small = opt?.querySelector('small');
    if (small) small.textContent = 'Limita a 30 FPS. Apenas FPS visual, sem alterar timers de farming ou rede.';
  }

  const radio = $(`input[name="performanceMode"][value="${mode}"]`);
  if (radio) radio.checked = true;
  $('#metricProfile').textContent = `${profileLabel(mode)} (${modeFps[mode]})`;
}

async function runMemoryAction(button, action, successMessage) {
  const message = $('#memoryToolsMessage');
  button.disabled = true;
  message.textContent = 'Executando...';

  try {
    const result = await action();
    if (result?.cancelled) {
      message.textContent = 'Operação cancelada.';
      return;
    }

    const reclaimed = Number(result?.reclaimedBytes) || 0;
    message.textContent = reclaimed > 0
      ? `${successMessage} ${formatBytes(reclaimed)} liberados.`
      : successMessage;
    showToast(message.textContent);
  } catch (error) {
    message.textContent = error.message;
    showToast(error.message);
  } finally {
    button.disabled = false;
  }
}

function renderMetrics(value) {
  state.metrics = value || state.metrics;

  const cpu = Number(state.metrics.cpu) || 0;
  const memory = Number(state.metrics.memoryBytes) || 0;
  const count = Number(state.metrics.processCount) || 0;
  const cache = Number(state.metrics.cacheBytes) || 0;
  const targetEnabled = state.metrics.cpuTargetEnabled ??
    (state.app?.settings.cpuTargetEnabled !== false);
  const target = Number(state.metrics.cpuTargetPercent) ||
    Number(state.app?.settings.cpuTargetPercent) || 15;
  const targetAverage = Number(state.metrics.cpuTargetAverage) || 0;
  const targetStage = Number(state.metrics.cpuTargetStage) || 0;
  const stageLabel = cpuTargetStageLabel(targetStage);

  $('#metricCpu').textContent = `${cpu.toFixed(1)}%`;
  $('#metricMemory').textContent = formatBytes(memory);
  $('#metricProcesses').textContent = String(count);
  $('#metricCache').textContent = formatBytes(cache);
  $('#metricCpuTarget').textContent = targetEnabled
    ? `${target}% · ${stageLabel}`
    : 'Desativada';

  $('#cpuTargetMessage').textContent = targetEnabled
    ? targetAverage > 0
      ? `Média recente: ${targetAverage.toFixed(1)}%. Ajuste visual ${stageLabel}; caça 24H protegida.`
      : 'Aguardando amostras de CPU. A caça 24H permanece protegida.'
    : 'Engine de meta desativada. A caça 24H permanece protegida.';
}

function diagnosticProcessState(process) {
  if (Array.isArray(process.owners) && process.owners.length > 0) {
    return process.owners.some((owner) => owner.visible)
      ? 'Visível'
      : 'Segundo plano';
  }

  return process.type || 'Electron';
}

function renderProcessDiagnostic(result) {
  const processes = Array.isArray(result?.processes)
    ? result.processes.slice(0, 12)
    : [];
  const rows = $('#processDiagnosticRows');
  rows.replaceChildren();

  for (const process of processes) {
    const row = document.createElement('tr');
    const values = [
      process.label || `Processo ${process.pid || ''}`,
      diagnosticProcessState(process),
      `${(Number(process.cpu) || 0).toFixed(1)}%`,
      formatBytes(process.memoryBytes)
    ];

    for (const value of values) {
      const cell = document.createElement('td');
      cell.textContent = value;
      row.appendChild(cell);
    }
    rows.appendChild(row);
  }

  $('#processDiagnosticSummary').textContent =
    `${(Number(result?.totalCpu) || 0).toFixed(1)}% de CPU somada · ` +
    `${formatBytes(result?.totalMemoryBytes)} · ` +
    `${Number(result?.activeViewCount) || 0} conta(s) em execução · ` +
    (Number(result?.foregroundViewCount) > 0
      ? `${Number(result.foregroundViewCount)} visível(is)`
      : 'todas em segundo plano');
  $('#processDiagnosticResult').hidden = false;
  $('#processDiagnosticMessage').textContent =
    'Medição concluída. As linhas estão ordenadas pelo maior uso de CPU.';
}

async function runPerformanceDiagnostic(button, keepGameVisible = false) {
  const idleLabel = button.textContent;
  button.disabled = true;
  button.textContent = 'Medindo 5s…';
  $('#processDiagnosticMessage').textContent = keepGameVisible
    ? 'Medindo com o jogo aberto. Continue usando-o normalmente...'
    : 'Medindo durante 5 segundos. Mantenha o Hub no estado em que o consumo fica alto...';

  try {
    const result = await window.fzn.runPerformanceDiagnostic();
    state.processDiagnostic = result;
    renderProcessDiagnostic(result);

    if (keepGameVisible) {
      showToast(
        `Medição concluída: ${(Number(result.totalCpu) || 0).toFixed(1)}% de CPU. ` +
        'Abra Desempenho para ver os processos.'
      );
    }
  } catch (error) {
    $('#processDiagnosticMessage').textContent = error.message;
    showToast(error.message);
  } finally {
    button.disabled = false;
    button.textContent = idleLabel;
  }
}


function renderCredentials() {
  const grid = $('#credentialGrid');
  grid.replaceChildren();

  const accountCount = state.accounts.length;

  for (let index = 0; index < accountCount; index++) {
    const saved = state.credentials[index] || {};
    const account = state.accounts[index];
    const proxy = state.app?.settings?.games?.[state.activeGameId]?.proxies?.[index] || {};
    const canRemove = accountCount > 1;

    const card = document.createElement('div');
    card.className = 'credential-card';
    card.dataset.index = String(index);
    card.innerHTML = `
      <div class="credential-card-header">
        <h3 class="credential-account-label">${escapeHtml(labelFor(index))}</h3>
        ${canRemove ? `<button class="remove-account-btn" data-index="${index}" title="Remover esta conta" aria-label="Remover ${escapeHtml(labelFor(index))}">×</button>` : ''}
      </div>
      <label class="field">
        <span>Usuário ou e-mail</span>
        <input data-field="username" data-index="${index}" maxlength="320" autocomplete="off">
      </label>
      <label class="field">
        <span>Senha</span>
        <input data-field="password" data-index="${index}" type="password" maxlength="1024" autocomplete="new-password">
      </label>
      <label class="field proxy-field">
        <span>Proxy (opcional)</span>
        <div class="proxy-inputs">
          <input data-field="proxyHost" data-index="${index}" type="text" placeholder="host" maxlength="255">
          <input data-field="proxyPort" data-index="${index}" type="number" placeholder="porta" min="1" max="65535" style="width: 80px;">
          <input data-field="proxyUser" data-index="${index}" type="text" placeholder="usuário (opcional)" maxlength="128">
          <input data-field="proxyPass" data-index="${index}" type="password" placeholder="senha (opcional)" maxlength="128">
        </div>
        <small>Formato: host:porta. Deixe vazio para não usar proxy.</small>
      </label>
      <label class="setting-row">
        <span>
          <b>Conta ativa</b>
          <small>Cria uma sessão independente neste jogo.</small>
        </span>
        <input data-field="enabled" data-index="${index}" type="checkbox">
      </label>
    `;

    const username = $('[data-field="username"]', card);
    username.value = '';
    username.placeholder = saved.hasUsername
      ? 'Protegido — deixe vazio para manter'
      : '';

    const password = $('[data-field="password"]', card);
    password.placeholder = saved.hasPassword
      ? 'Protegida — deixe vazio para manter'
      : '';

    const proxyHost = $('[data-field="proxyHost"]', card);
    proxyHost.value = proxy.host || '';

    const proxyPort = $('[data-field="proxyPort"]', card);
    proxyPort.value = proxy.port || '';

    const proxyUser = $('[data-field="proxyUser"]', card);
    proxyUser.value = proxy.username || '';

    const proxyPass = $('[data-field="proxyPass"]', card);
    proxyPass.value = proxy.password || '';

    $('[data-field="enabled"]', card).checked = Boolean(account.enabled);

    const removeBtn = $('.remove-account-btn', card);
    if (removeBtn) {
      removeBtn.addEventListener('click', async () => {
        if (!confirm(`Remover a conta "${labelFor(index)}"? Esta ação não pode ser desfeita.`)) return;
        try {
          await window.fzn.removeAccount(state.activeGameId, index);
          showToast('Conta removida.');
          // Re-render to reflect removed account
          state.credentials = await window.fzn.loadCredentials(state.activeGameId);
          renderCredentials();
          renderTabs();
          renderClearButtons();
          updateFooter();
        } catch (error) {
          showToast(error.message);
        }
      });
    }

    grid.appendChild(card);
  }

  // Update account count info
  const countInfo = $('#accountCountInfo');
  if (countInfo) {
    countInfo.textContent = `${accountCount} conta${accountCount !== 1 ? 's' : ''} (máx. 10)`;
  }
}

function renderClearButtons() {
  const target = $('#clearButtons');
  target.replaceChildren();

  const accountCount = state.accounts.length;

  for (let index = 0; index < accountCount; index++) {
    const button = document.createElement('button');
    button.dataset.index = String(index);
    button.textContent = `Limpar sessão — ${labelFor(index)}`;

    button.addEventListener('click', async () => {
      if (!confirm(
        `Limpar cookies e cache de ${game().name} / ${labelFor(index)}?`
      )) return;

      try {
        await window.fzn.clearSession(state.activeGameId, index);
        showToast('Sessão limpa.');
      } catch (error) {
        showToast(error.message);
      }
    });

    target.appendChild(button);
  }
}

function collectGlobalSettings() {
  return {
    closeToTray: $('#closeToTray').checked,
    startHidden: $('#startHidden').checked,
    background24h: $('#background24h').checked,
    compactPerformanceCards: $('#compactPerformanceCards').checked,
    justPokedexEnabled: $('#justPokedexEnabled').checked
  };
}

function sendViewLayout() {
  if (state.page !== 'accounts') {
    window.fzn.sendViewLayout([]);
    return;
  }

  const rects = $$('.game-slot').map((slot, index) => {
    const visible =
      state.layoutMode === 'grid' || index === state.selectedAccount;

    if (!visible || !state.accounts[index].enabled) {
      return { x: 0, y: 0, width: 0, height: 0 };
    }

    const rect = slot.getBoundingClientRect();
    return {
      x: rect.x,
      y: rect.y,
      width: rect.width,
      height: rect.height
    };
  });

  window.fzn.sendViewLayout(rects);
}

async function saveCredentialForm() {
  const accountCount = state.accounts.length;
  const values = Array.from({ length: accountCount }, (_, index) => ({
    username:
      $(`[data-field="username"][data-index="${index}"]`).value.trim(),
    password:
      $(`[data-field="password"][data-index="${index}"]`).value
  }));

  const proxyValues = Array.from({ length: accountCount }, (_, index) => {
    const host = $(`[data-field="proxyHost"][data-index="${index}"]`)?.value?.trim() || '';
    const port = $(`[data-field="proxyPort"][data-index="${index}"]`)?.value || '';
    const username = $(`[data-field="proxyUser"][data-index="${index}"]`)?.value?.trim() || '';
    const password = $(`[data-field="proxyPass"][data-index="${index}"]`)?.value || '';
    if (host) {
      return { host, port: Number(port) || 8080, username, password };
    }
    return null;
  });

  try {
    state.credentials = await window.fzn.saveCredentials(
      state.activeGameId,
      values
    );

    for (let index = 0; index < accountCount; index++) {
      const enabled =
        $(`[data-field="enabled"][data-index="${index}"]`).checked;

      state.accounts[index].enabled = await window.fzn.enableAccount(
        state.activeGameId,
        index,
        enabled
      );

      const proxy = proxyValues[index];
      if (proxy !== undefined) {
        await window.fzn.setProxy(state.activeGameId, index, proxy);
      }
    }

    renderCredentials();
    renderTabs();
    renderClearButtons();
    updateFooter();

    $('#saveMessage').textContent = 'Acessos salvos com segurança.';
    showToast(`Acessos de ${game().shortName} salvos.`);
  } catch (error) {
    $('#saveMessage').textContent = error.message;
    showToast(error.message);
  }
}


async function changeAccountZoom(action) {
  try {
    const zoom = await window.fzn.zoomAccount(
      state.activeGameId,
      state.selectedAccount,
      action
    );

    state.accounts[state.selectedAccount].zoomLevel = zoom;
    updateFooter();
  } catch (error) {
    showToast(error.message);
  }
}

function bindEvents() {
  $$('.nav-button').forEach((button) => {
    button.addEventListener('click', () => {
      setGameCatalogOpen(false);
      setPage(button.dataset.page);
    });
  });

  $('#keepAliveGame').addEventListener('change', async () => {
    try {
      const enabled = await window.fzn.setGameKeepAlive(
        state.activeGameId,
        $('#keepAliveGame').checked
      );

      state.app.settings.games[state.activeGameId].keepAlive = enabled;
      renderGameMenu();
      applyGameTheme();

      showToast(
        enabled
          ? `${game().shortName} continuará rodando ao trocar de jogo.`
          : `${game().shortName} será descarregado ao trocar de jogo.`
      );
    } catch (error) {
      showToast(error.message);
    }
  });

  $('#gameCatalogButton').addEventListener('click', () => {
    setGameCatalogOpen($('#gameCatalogPanel').hidden);
  });

  $('#gameCatalogDone').addEventListener('click', () => {
    setGameCatalogOpen(false);
  });

  $('#gameCatalogAdd').addEventListener('click', () => {
    showCustomGameEditor();
  });

  $('#customGameCancel').addEventListener('click', () => {
    showGameCatalogList();
  });

  $('#customGameForm').addEventListener('submit', async (event) => {
    event.preventDefault();
    const submitButton = $('#customGameForm button[type="submit"]');
    const value = {
      id: $('#customGameId').value || undefined,
      name: $('#customGameName').value,
      shortName: $('#customGameShortName').value,
      entryUrl: $('#customGameUrl').value,
      accent: $('#customGameAccent').value
    };

    submitButton.disabled = true;
    $('#customGameFormMessage').textContent = 'Salvando...';
    try {
      const result = await window.fzn.saveCustomGame(value);
      applyGameRegistryResult(result);
      showGameCatalogList();
      showToast(
        result.created
          ? `${result.game.shortName} foi adicionado sem abrir nenhuma sessão.`
          : `${result.game.shortName} foi atualizado.`
      );
    } catch (error) {
      $('#customGameFormMessage').textContent = error.message;
      showToast(error.message);
    } finally {
      submitButton.disabled = false;
    }
  });

document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    if (!$('#customGameForm').hidden) showGameCatalogList();
    else setGameCatalogOpen(false);
  });

  $('#addAccountButton').addEventListener('click', async () => {
    try {
      const result = await window.fzn.addAccount(state.activeGameId);
      showToast(`Conta ${result.accountIndex + 1} adicionada.`);
      // Re-render to reflect new account
      state.credentials = await window.fzn.loadCredentials(state.activeGameId);
      renderCredentials();
      renderTabs();
      renderClearButtons();
      updateFooter();
    } catch (error) {
      showToast(error.message);
    }
  });


$$('input[name="performanceMode"]').forEach((radio) => {
    radio.addEventListener('change', async () => {
      const newMode = radio.value;
      try {
        const result = await window.fzn.setPerformanceMode(
          state.activeGameId,
          newMode
        );
        state.app.settings.games[state.activeGameId].performanceMode = result.mode;
        renderPerformanceSettings();
        showToast('Perfil de desempenho aplicado.');
      } catch (error) {
        showToast(error.message);
        renderPerformanceSettings(); // restaura seleção anterior
      }
    });
  });

$('#applyPerformance').addEventListener('click', async () => {
    const selected = $('input[name="performanceMode"]:checked');
    let mode = selected?.value || 'safe';

    try {
      const result = await window.fzn.setPerformanceMode(
        state.activeGameId,
        mode
      );

      state.app.settings.games[state.activeGameId].performanceMode =
        result.mode;

      renderPerformanceSettings();
      $('#performanceMessage').textContent =
        `Perfil ${profileLabel(result.mode)} aplicado.`;
      showToast('Perfil de desempenho aplicado.');
    } catch (error) {
      $('#performanceMessage').textContent = error.message;
      showToast(error.message);
    }
  });

  $('#compactPerformanceCards').addEventListener('change', async () => {
    state.app.settings.compactPerformanceCards =
      $('#compactPerformanceCards').checked;
    $('#performancePage').classList.toggle(
      'compact',
      state.app.settings.compactPerformanceCards
    );
    state.app.settings = await window.fzn.saveSettings(
      collectGlobalSettings()
    );
  });

  const saveCpuTarget = async () => {
    const enabled = $('#cpuTargetEnabled').checked;
    const target = Number($('#cpuTargetPercent').value) || 15;
    $('#cpuTargetPercent').disabled = !enabled;
    $('#cpuTargetMessage').textContent = 'Atualizando a Engine de CPU...';

    try {
      const result = await window.fzn.setCpuTarget(enabled, target);
      state.app.settings.cpuTargetEnabled = result.enabled;
      state.app.settings.cpuTargetPercent = result.target;
      state.metrics.cpuTargetEnabled = result.enabled;
      state.metrics.cpuTargetPercent = result.target;
      state.metrics.cpuTargetStage = result.stage;
      state.metrics.cpuTargetAverage = 0;
      renderMetrics(state.metrics);
      showToast(
        result.enabled
          ? `Meta de CPU ajustada para ${result.target}%.`
          : 'Meta de CPU desativada.'
      );
    } catch (error) {
      $('#cpuTargetMessage').textContent = error.message;
      showToast(error.message);
    }
  };

  $('#cpuTargetEnabled').addEventListener('change', saveCpuTarget);
  $('#cpuTargetPercent').addEventListener('change', saveCpuTarget);

  $('#runPerformanceDiagnostic').addEventListener('click', () => {
    void runPerformanceDiagnostic($('#runPerformanceDiagnostic'));
  });

  $('#runVisibleDiagnostic').addEventListener('click', () => {
    void runPerformanceDiagnostic($('#runVisibleDiagnostic'), true);
  });

  $('#emptyWorkingSets').addEventListener('click', () => {
    const button = $('#emptyWorkingSets');
    void runMemoryAction(
      button,
      () => window.fzn.emptyWorkingSets(),
      'Working Sets reduzidos.'
    );
  });

  $('#emptyStandbyList').addEventListener('click', () => {
    const button = $('#emptyStandbyList');
    void runMemoryAction(
      button,
      () => window.fzn.emptyStandbyList(),
      'Standby List esvaziada.'
    );
  });

  $('#cachePolicy').addEventListener('change', async () => {
    try {
      const policy = await window.fzn.setCachePolicy(
        $('#cachePolicy').value
      );
      state.app.settings.cachePolicy = policy;
      $('#cacheMessage').textContent = 'Política atualizada.';
      showToast('Política de cache atualizada.');
    } catch (error) {
      $('#cacheMessage').textContent = error.message;
      showToast(error.message);
    }
  });

  $('#optimizeCache').addEventListener('click', async () => {
    const button = $('#optimizeCache');
    button.disabled = true;
    $('#cacheMessage').textContent = 'Otimizando...';

    try {
      const result = await window.fzn.optimizeCache();
      state.metrics.cacheBytes = Number(result.cacheBytes) || 0;
      renderMetrics(state.metrics);
      $('#cacheMessage').textContent =
        `${formatBytes(result.reclaimedBytes)} liberados em ` +
        `${result.clearedSessions} sessão(ões).`;
      showToast('Cache otimizado.');
    } catch (error) {
      $('#cacheMessage').textContent = error.message;
      showToast(error.message);
    } finally {
      button.disabled = false;
    }
  });

  $('#focusButton').addEventListener('click', async () => {
    state.layoutMode = await window.fzn.setLayout('focus');
    updateViewArea();
    sendViewLayout();
  });

  $('#gridButton').addEventListener('click', async () => {
    state.layoutMode = await window.fzn.setLayout('grid');
    updateViewArea();
    sendViewLayout();
  });

  $('#zoomOutButton').addEventListener('click', () => {
    void changeAccountZoom('out');
  });

  $('#zoomResetButton').addEventListener('click', () => {
    void changeAccountZoom('reset');
  });

  $('#zoomInButton').addEventListener('click', () => {
    void changeAccountZoom('in');
  });

  $('#homeButton').addEventListener('click', async () => {
    try {
      await window.fzn.homeAccount(
        state.activeGameId,
        state.selectedAccount
      );
    } catch (error) {
      showToast(error.message);
    }
  });

  $('#fillButton').addEventListener('click', async () => {
    try {
      await window.fzn.fillLogin(
        state.activeGameId,
        state.selectedAccount
      );
      showToast('Login preenchido. Conclua a verificação do jogo.');
    } catch (error) {
      showToast(error.message);
    }
  });

  $('#reloadButton').addEventListener('click', async () => {
    try {
      await window.fzn.reloadAccount(
        state.activeGameId,
        state.selectedAccount
      );
    } catch (error) {
      showToast(error.message);
    }
  });

  $('#muteButton').addEventListener('click', async () => {
    const account = state.accounts[state.selectedAccount];

    try {
      account.muted = await window.fzn.muteAccount(
        state.activeGameId,
        state.selectedAccount,
        !account.muted
      );
      updateFooter();
    } catch (error) {
      showToast(error.message);
    }
  });

  $('#ecoButton').addEventListener('click', async () => {
    const account = state.accounts[state.selectedAccount];

    try {
      account.visualEco = await window.fzn.setVisualEco(
        state.activeGameId,
        state.selectedAccount,
        !account.visualEco
      );
      updateFooter();
    } catch (error) {
      showToast(error.message);
    }
  });

  $('#saveCredentials').addEventListener('click', saveCredentialForm);

  for (const id of ['closeToTray', 'startHidden', 'background24h']) {
    $(`#${id}`).addEventListener('change', async () => {
      state.app.settings = await window.fzn.saveSettings(
        collectGlobalSettings()
      );
    });
  }

  $('#justPokedexEnabled').addEventListener('change', async () => {
    try {
      const enabled = await window.fzn.setJustPokedexEnabled(
        $('#justPokedexEnabled').checked
      );
      state.app.settings.justPokedexEnabled = enabled;
      showToast(
        enabled
          ? 'Análise Pokémon ativada. As contas PokeIdle serão recarregadas.'
          : 'Análise Pokémon desativada. As contas PokeIdle serão recarregadas.'
      );
    } catch (error) {
      showToast(error.message);
    }
  });

  const saveCpuPolicy = async () => {
    try {
      const result = await window.fzn.setCpuPolicy(
        $('#pauseToolsWhenHidden').checked,
        $('#autoEcoOnBlur').checked,
        Number($('#autoEcoFps').value) || 20
      );

      state.app.settings.backgroundCpuMode = 'compatibility';
      state.app.settings.pauseToolsWhenHidden =
        result.pauseToolsWhenHidden;
      state.app.settings.autoEcoOnBlur = result.autoEcoOnBlur;
      state.app.settings.autoEcoFps = result.autoEcoFps;

      showToast('Política de CPU atualizada.');
    } catch (error) {
      showToast(error.message);
    }
  };

  $('#pauseToolsWhenHidden').addEventListener('change', saveCpuPolicy);
  $('#autoEcoOnBlur').addEventListener('change', saveCpuPolicy);
  $('#autoEcoFps').addEventListener('change', saveCpuPolicy);

  $('#dataFolder').addEventListener('click', () => {
    window.fzn.openDataFolder();
  });

  $('#securityInfo').addEventListener('click', () => {
    window.fzn.showSecurityInfo();
  });

  $('#checkUpdates').addEventListener('click', async () => {
    try {
      renderUpdateStatus(await window.fzn.checkForUpdates());
    } catch (error) {
      showToast(friendlyError(error, 'Falha ao verificar atualizações.'));
    }
  });

  $('#downloadUpdate').addEventListener('click', async () => {
    try {
      renderUpdateStatus(await window.fzn.downloadUpdate());
    } catch (error) {
      showToast(friendlyError(error, 'Falha ao baixar a atualização.'));
    }
  });

  $('#installUpdate').addEventListener('click', async () => {
    try {
      const result = await window.fzn.installUpdate();
      if (result?.cancelled) showToast('Instalação cancelada.');
    } catch (error) {
      showToast(friendlyError(error, 'Falha ao instalar a atualização.'));
    }
  });

  window.addEventListener('resize', () => {
    window.fzn.setCurrentPage(state.page);
    requestAnimationFrame(sendViewLayout);
  });

  new ResizeObserver(() => {
    requestAnimationFrame(sendViewLayout);
  }).observe($('#viewArea'));

  window.fzn.onPerformanceMetrics((value) => {
    renderMetrics(value);
  });

  window.fzn.onAccountState((next) => {
    if (next.gameId !== state.activeGameId) return;

    state.accounts[next.accountIndex] = {
      ...state.accounts[next.accountIndex],
      ...next
    };

    updateTabState(next.accountIndex);
    updateFooter();
  });

  window.fzn.onGameIcon((value) => {
    if (!value?.gameId || !value?.iconUrl) return;

    state.app.gameIcons = state.app.gameIcons || {};
    state.app.gameIcons[value.gameId] = value.iconUrl;
    renderGameMenu();
    applyGameTheme();
    renderGameCatalog();
  });

  window.fzn.onGameChanged(async (value) => {
    state.activeGameId = value.gameId;
    state.selectedAccount = value.selectedAccount;
    const accountCount = value.accounts?.length || 1;
    state.accounts = Array.from({ length: accountCount }, (_, index) => ({
      ...state.accounts[index],
      gameId: value.gameId,
      accountIndex: index
    }));
    state.credentials = await window.fzn.loadCredentials(value.gameId);

    applyGameTheme();
    renderGameCatalog();
    renderTabs();
    renderCredentials();
    renderClearButtons();
    updateViewArea();
    updateFooter();
    sendViewLayout();
  });
}

async function initialize() {
  state.app = await window.fzn.getState();
  state.license = state.app.license || await window.fzn.getLicenseStatus();
  $('#version').textContent = `v${state.app.version}`;
  bindLicenseEvents();
  renderLicenseStatus();

  if (!state.license.valid) return;

  state.games = state.app.games;
  state.activeGameId = state.app.activeGameId;
  state.selectedAccount = state.app.selectedAccount;
  state.layoutMode = state.app.layoutMode;
  state.accounts = state.app.accounts;
  state.credentials = await window.fzn.loadCredentials(state.activeGameId);
  state.update = state.app.update || await window.fzn.getUpdateStatus();

  $('#encryptionStatus').textContent = state.app.encryptionAvailable
    ? 'Criptografia ativa'
    : 'Criptografia indisponível';

  $('#closeToTray').checked = state.app.settings.closeToTray !== false;
  $('#startHidden').checked = Boolean(state.app.settings.startHidden);
  $('#background24h').checked = state.app.settings.background24h !== false;
  $('#pauseToolsWhenHidden').checked =
    state.app.settings.pauseToolsWhenHidden !== false;
  $('#autoEcoOnBlur').checked =
    Boolean(state.app.settings.autoEcoOnBlur);
  $('#autoEcoFps').value =
    String(state.app.settings.autoEcoFps || 20);
  $('#cpuTargetEnabled').checked =
    state.app.settings.cpuTargetEnabled !== false;
  $('#cpuTargetPercent').value =
    String(state.app.settings.cpuTargetPercent || 15);
  $('#justPokedexEnabled').checked = state.app.settings.justPokedexEnabled !== false;
  $('#compactPerformanceCards').checked =
    Boolean(state.app.settings.compactPerformanceCards);
  $('#cachePolicy').value = state.app.settings.cachePolicy || 'balanced';

  const memoryToolsAvailable = Boolean(state.app.memoryToolsAvailable);
  $('#emptyWorkingSets').disabled = !memoryToolsAvailable;
  $('#emptyStandbyList').disabled = !memoryToolsAvailable;
  if (!memoryToolsAvailable) {
    $('#memoryToolsMessage').textContent =
      'Disponível somente no pacote Windows.';
  }

  bindEvents();
  window.fzn.onUpdateStatus(renderUpdateStatus);
  renderGameMenu();
  renderGameCatalog();
  applyGameTheme();
  renderTabs();
  renderCredentials();
  renderClearButtons();
  updateViewArea();
  updateFooter();
  renderPerformanceSettings();
  renderMetrics(state.metrics);
  renderUpdateStatus();

  requestAnimationFrame(sendViewLayout);
}

initialize().catch((error) => {
  showToast(error.message || 'Falha ao iniciar o Hub.');
});
