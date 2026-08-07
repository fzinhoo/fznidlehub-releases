'use strict';

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const project = path.resolve(__dirname, '..');

const javascriptFiles = [
  'src/main/main.js',
  'src/main/custom-games.js',
  'src/main/navigation-policy.js',
  'src/main/update-service.js',
  'src/main/windows-process-launcher.js',
  'src/main/license-service.js',
  'src/main/memory-helper.js',
  'src/preload/shell-preload.js',
  'src/renderer/renderer.js',
  'src/extensions/fzn-pokedex.js',
  'src/extensions/fzn-pokedex.payload.js',
  'src/extensions/pokemon-analysis-core.js',
  'src/extensions/visual-performance.js',
  'scripts/performance.test.js',
  'scripts/catalog.test.js',
  'scripts/custom-games.test.js',
  'scripts/oauth.test.js',
  'scripts/pokemon-analysis.test.js',
  'scripts/package-windows.js',
  'scripts/generate-update-key.js',
  'scripts/generate-license-key.js',
  'scripts/generate-license.js',
  'scripts/package-license-generator.js',
  'scripts/prepare-github.js',
  'scripts/publish-release.js',
  'scripts/verify-package.js',
  'scripts/smoke-package.js',
  'scripts/update.test.js',
  'scripts/license.test.js',
  'scripts/memory-helper.test.js'
];

for (const relative of javascriptFiles) {
  const full = path.join(project, relative);

  if (!fs.existsSync(full)) {
    throw new Error(`Arquivo obrigatório ausente: ${relative}`);
  }

  execFileSync(process.execPath, ['--check', full], {
    stdio: 'inherit'
  });
}

const html = fs.readFileSync(
  path.join(project, 'src/renderer/index.html'),
  'utf8'
);

for (const required of [
  'Content-Security-Policy',
  'v6.11.6',
  './styles.css',
  './renderer.js',
  'compactPerformanceCards',
  'emptyWorkingSets',
  'emptyStandbyList',
  'cachePolicy',
  'optimizeCache',
  'cpuTargetEnabled',
  'cpuTargetPercent',
  'metricCpuTarget',
  'runPerformanceDiagnostic',
  'runVisibleDiagnostic',
  'processDiagnosticRows',
  'Proteção da caça 24H',
  'gameCatalogButton',
  'gameCatalogPanel',
  'gameCatalogOptions',
  'gameCatalogDone',
  'gameCatalogAdd',
  'customGameForm',
  'customGameUrl',
  'installedVersion',
  'availableVersion',
  'checkUpdates',
  'downloadUpdate',
  'installUpdate',
  'updateProgress',
  'licenseGate',
  'licenseMachineCode',
  'activateLicense'
]) {
  if (!html.includes(required)) {
    throw new Error(`index.html não contém ${required}`);
  }
}

const packageJson = JSON.parse(
  fs.readFileSync(path.join(project, 'package.json'), 'utf8')
);
const packageLock = JSON.parse(
  fs.readFileSync(path.join(project, 'package-lock.json'), 'utf8')
);

const dependencies = {
  ...(packageJson.dependencies || {}),
  ...(packageJson.devDependencies || {})
};

const allowedDependencies = new Set([
  '@electron/asar',
  '@electron/fuses',
  '@electron/packager',
  'archiver',
  'electron',
  'extract-zip',
  'terser'
]);
if (Object.keys(dependencies).some((name) => !allowedDependencies.has(name))) {
  throw new Error('Uma dependência não aprovada foi adicionada.');
}

if (
  packageJson.version !== packageLock.version ||
  packageJson.version !== packageLock.packages?.['']?.version
) {
  throw new Error('As versões de package.json e package-lock.json divergem.');
}

const renderer = fs.readFileSync(
  path.join(project, 'src/renderer/renderer.js'),
  'utf8'
);
const main = fs.readFileSync(
  path.join(project, 'src/main/main.js'),
  'utf8'
);
const preload = fs.readFileSync(
  path.join(project, 'src/preload/shell-preload.js'),
  'utf8'
);
const updateService = fs.readFileSync(
  path.join(project, 'src/main/update-service.js'),
  'utf8'
);
const windowsProcessLauncher = fs.readFileSync(
  path.join(project, 'src/main/windows-process-launcher.js'),
  'utf8'
);
const licenseService = fs.readFileSync(
  path.join(project, 'src/main/license-service.js'),
  'utf8'
);
const memoryHelperRuntime = fs.readFileSync(
  path.join(project, 'src/main/memory-helper.js'),
  'utf8'
);
const updateHelperPath = path.join(project, 'src/windows/apply-update.ps1');
const packageScript = fs.readFileSync(
  path.join(project, 'scripts/package-windows.js'),
  'utf8'
);
const license = fs.readFileSync(path.join(project, 'LICENSE'), 'utf8');
const pokedexPayload = fs.readFileSync(
  path.join(project, 'src/extensions/fzn-pokedex.payload.js'),
  'utf8'
);
const visualPerformance = fs.readFileSync(
  path.join(project, 'src/extensions/visual-performance.js'),
  'utf8'
);
const memoryHelperPath = path.join(
  project,
  'src/windows/memory-tools.ps1'
);

if (!fs.existsSync(memoryHelperPath)) {
  throw new Error('Ferramenta de memória do Windows ausente.');
}
if (!fs.existsSync(updateHelperPath)) {
  throw new Error('Atualizador transacional do Windows ausente.');
}
if (!fs.existsSync(path.join(project, 'src/main/update-public.pem'))) {
  throw new Error('Chave pública Ed25519 ausente.');
}
if (!fs.existsSync(path.join(project, 'src/main/license-public.pem'))) {
  throw new Error('Chave pública de licenciamento Ed25519 ausente.');
}

const memoryHelper = fs.readFileSync(memoryHelperPath, 'utf8');

for (const iconFile of [
  'assets/games/dragonballidle.svg',
  'assets/games/pokehunt.png',
  'assets/games/pokedream.svg'
]) {
  if (!fs.existsSync(path.join(project, iconFile))) {
    throw new Error(`Ícone obrigatório ausente: ${iconFile}`);
  }
}

for (const required of [
  'EmptyWorkingSet',
  'NtSetSystemInformation',
  'SeProfileSingleProcessPrivilege',
  'MEMORY_PURGE_STANDBY_LIST'
]) {
  if (!memoryHelper.includes(required)) {
    throw new Error(`Ferramenta de memória não contém ${required}.`);
  }
}

for (const required of [
  "flag: 'wx'",
  'ReadAllBytes',
  'ComputeHash',
  'ScriptBlock]::Create',
  'removeMaterializedMemoryHelper'
]) {
  if (!memoryHelperRuntime.includes(required)) {
    throw new Error(`Materialização segura da ferramenta de memória não contém ${required}.`);
  }
}

for (const removed of [
  'Hunt Analyzer',
  'analyzerPage',
  'analyzer:get',
  'analyzer:update',
  'refreshAnalyzer',
  'footerCpu',
  'footerMemory',
  'Consumo por conta ativa'
]) {
  if (html.includes(removed) || renderer.includes(removed) || preload.includes(removed)) {
    throw new Error(`Recurso removido ainda contém ${removed}.`);
  }
}

for (const removed of ['setInterval(', "'.chat'", "'.chat-box'", "'#chat'"]) {
  if (main.includes(removed)) {
    throw new Error(`O processo principal ainda contém ${removed}.`);
  }
}

if (updateService.includes('setInterval(')) {
  throw new Error('O atualizador não pode manter polling contínuo.');
}

for (const forbidden of [
  'Page.setWebLifecycleState',
  "state: 'frozen'",
  'debugger.sendCommand',
  'window.setInterval =',
  'window.setTimeout =',
  'window.WebSocket =',
  'window.fetch ='
]) {
  if (main.includes(forbidden) || visualPerformance.includes(forbidden)) {
    throw new Error(`A proteção 24H proíbe ${forbidden}.`);
  }
}

if (!main.includes('setBackgroundThrottling(false)')) {
  throw new Error('A proteção de timers 24H não está ativa.');
}

const frameLimiterPolicy = main.slice(
  main.indexOf('function supportsFrameLimiter'),
  main.indexOf('function cpuTargetFpsCap')
);
if (!frameLimiterPolicy.includes("'baiakidle'")) {
  throw new Error('O limitador genérico de FPS deve permanecer bloqueado no Baiak.');
}

const baiakVisualAdapter = main.slice(
  main.indexOf("slot.gameId === 'baiakidle'"),
  main.indexOf('function visibleSlotState')
);
for (const forbidden of [
  'requestAnimationFrame',
  'setTimeout',
  'setInterval',
  'WebSocket',
  'fetch',
  'MutationObserver'
]) {
  if (baiakVisualAdapter.includes(forbidden)) {
    throw new Error(`O adaptador visual do Baiak não pode usar ${forbidden}.`);
  }
}

for (const forbiddenTarget of [
  'observer.observe(document.body',
  'observer.observe(document.documentElement'
]) {
  if (pokedexPayload.includes(forbiddenTarget)) {
    throw new Error(`A Análise Pokémon não pode observar globalmente ${forbiddenTarget}.`);
  }
}

for (const forbiddenHook of [
  'window.WebSocket =',
  'window.fetch =',
  'XMLHttpRequest.prototype.open ='
]) {
  if (pokedexPayload.includes(forbiddenHook)) {
    throw new Error(`A Análise Pokémon não pode interceptar ${forbiddenHook}.`);
  }
}

for (const required of [
  "addEventListener('pointerover'",
  "addEventListener('click'",
  'probeTooltip',
  'findActiveTooltip',
  'findMarketDetailsPanel',
  'parseCaptureLogRowText',
  'findNativeCaptureLogRoot',
  'syncNativeCaptureLog',
  'fzn-pdx-capture-help',
  'Como sincronizar as capturas',
  'captureSemanticKey',
  'captureFeedSelectors',
  'observer.observe(root, { childList: true, subtree: true })',
  'CAPTURE_LOG_LIMIT = 500'
]) {
  if (!pokedexPayload.includes(required)) {
    throw new Error(`Análise Pokémon sob demanda não contém ${required}.`);
  }
}

for (const required of [
  'scheduleRuntimeWork',
  "rendererPage !== 'performance'",
  'performanceSignature',
  'resumePokeIdleChat',
  'installPokeIdleEntryTweaks',
  'mentionsDiamonds',
  'cache:set-policy',
  'cache:optimize',
  'memory:empty-working-sets',
  'memory:empty-standby-list',
  'createWindowsMemoryHelper',
  'buildVerifiedMemoryHelperCommand',
  'cpu-target:set',
  'performance:diagnose',
  'getOSProcessId',
  'setImageAnimationPolicy',
  'foregroundViewCount',
  'measurementContext',
  'content-visibility: auto',
  "slot.gameId === 'baiakidle'",
  'updateCpuTargetState',
  'reapplyPerformanceForAllSlots',
  'buildVisualPerformanceScript',
  'suppressPaint',
  'performanceRevision',
  'if (foreground) return null',
  'data-fzn-paint-suppression',
  'dragonballidle.online',
  'pkhunt.online',
  'game:set-visible',
  'game:custom-save',
  'game:custom-remove',
  'normalizeStoredCustomGames',
  'ensureSlotsForAllGames',
  'gameCatalogVersion',
  'configurePokeIdleOAuthWindow',
  'openPokeIdleOAuthWindow',
  'visibleGameIds',
  'normalizeVisibleGameIds',
  'shortName.localeCompare',
  'update:get-status',
  'update:check',
  'update:download',
  'update:install',
  'UpdateService',
  'LicenseService',
  'requireValidLicense',
  'license:activate'
]) {
  if (!main.includes(required)) {
    throw new Error(`Implementação principal não contém ${required}.`);
  }
}

for (const required of [
  'UPDATE_CHECK_INTERVAL_MS = 6 * 60 * 60 * 1000',
  'verifyManifestSignature',
  'DOWNGRADE_REJECTED',
  'CHECKSUM_INVALID',
  'SIGNATURE_INVALID',
  'latestReleaseExists',
  'isAllowedResponseUrl',
  "require('original-fs')",
  'externalFs.promises.rm(destination',
  'externalFs.statSync(targetPath)',
  'maxOutputLength',
  "status: 'unpublished'",
  'UPDATE_FEED_MISCONFIGURED',
  "entryName !== 'app.asar'",
  'app.asar.backup-v',
  'launchPowerShellScriptOutsideJob'
]) {
  if (!updateService.includes(required)) {
    throw new Error(`Atualizador protegido não contém ${required}.`);
  }
}

for (const required of [
  'Invoke-CimMethod',
  'Win32_Process',
  'EncodedCommand',
  'windowsHide: true'
]) {
  if (!windowsProcessLauncher.includes(required)) {
    throw new Error(`Inicializador externo do Windows não contém ${required}.`);
  }
}

for (const required of [
  "LICENSE_PREFIX = 'FZN1'",
  "LICENSE_PRODUCT = 'fzn-idle-hub'",
  'verifyLicenseToken',
  'LICENSE_SIGNATURE_INVALID',
  'LICENSE_EXPIRED',
  'LICENSE_MACHINE_MISMATCH',
  'deriveMachineCode'
]) {
  if (!licenseService.includes(required)) {
    throw new Error(`Licenciamento protegido não contém ${required}.`);
  }
}

for (const required of [
  'File]::Replace',
  'Get-FileHash',
  'WaitForExit(120000)',
  'replacementDeadline',
  'rolledBack',
  'Test-PathInside'
]) {
  if (!fs.readFileSync(updateHelperPath, 'utf8').includes(required)) {
    throw new Error(`Helper de atualização não contém ${required}.`);
  }
}

for (const required of [
  'FuseV1Options.RunAsNode',
  'FuseV1Options.EnableNodeOptionsEnvironmentVariable',
  'FuseV1Options.EnableNodeCliInspectArguments',
  'FuseV1Options.EnableEmbeddedAsarIntegrityValidation',
  'FuseV1Options.OnlyLoadAppFromAsar',
  'sourceMap: false',
  'resources/app aberto',
  'source(?:\\.zip)?'
]) {
  if (!packageScript.includes(required)) {
    throw new Error(`Build protegido não contém ${required}.`);
  }
}

if (html.includes('licenseSettingsMachineCode') || html.includes('copySettingsMachineCode')) {
  throw new Error('O código da máquina não deve aparecer na tela de licença ativa.');
}
if (renderer.includes('licenseSettingsMachineCode') || renderer.includes('copySettingsMachineCode')) {
  throw new Error('O renderer não deve preencher ou copiar o código na tela de licença ativa.');
}

if (packageJson.version !== '6.11.6' || packageJson.license !== 'UNLICENSED') {
  throw new Error('Versão ou licença do package.json não corresponde à 6.11.6 protegida.');
}
for (const required of [
  'Copyright © 2026 fzN Idle Dicas. Todos os direitos reservados',
  'engenharia reversa',
  'Versões anteriores',
  'Componentes de terceiros'
]) {
  if (!license.includes(required)) throw new Error(`Licença proprietária não contém ${required}.`);
}

for (const required of [
  'getUpdateStatus',
  'checkForUpdates',
  'downloadUpdate',
  'installUpdate',
  'onUpdateStatus',
  'activateLicense',
  'importLicenseFile',
  'copyMachineCode'
]) {
  if (!preload.includes(required) || !renderer.includes(required)) {
    throw new Error(`Interface de atualização não contém ${required}.`);
  }
}

for (const required of [
  'setVisibleGames',
  'saveCustomGame',
  'removeCustomGame',
  'runPerformanceDiagnostic',
  'runVisibleDiagnostic',
  'keepGameVisible',
  'renderGameCatalog',
  'sortedGames',
  'FRAME_LIMITER_BLOCKED_GAMES'
]) {
  if (!preload.includes(required) && !renderer.includes(required)) {
    throw new Error(`Catálogo de jogos não contém ${required}.`);
  }
}

if (!main.includes('cpuTargetEnabled: false')) {
  throw new Error('A Engine adaptativa deve iniciar desativada no hotfix.');
}

for (const removed of [
  'renameModal',
  'renameButton',
  'data-field="label"'
]) {
  if (html.includes(removed) || renderer.includes(removed)) {
    throw new Error(`Fluxo de renomeação antigo ainda contém ${removed}.`);
  }
}

for (const required of [
  'account-rename-button',
  'account-rename-input',
  "event.key === 'Enter'",
  "event.key === 'Escape'",
  "input.addEventListener('blur'"
]) {
  if (!renderer.includes(required)) {
    throw new Error(`Renomeação inline não contém ${required}.`);
  }
}

console.log('Verificação concluída: estrutura e JavaScript válidos.');
