'use strict';

const { execFileSync } = require('child_process');

const sourceRepository = 'fzinhoo/fznidlehub';
const releaseRepository = 'fzinhoo/fznidlehub-releases';
const apply = process.argv.includes('--apply');

function gh(args, options = {}) {
  return execFileSync('gh', args, {
    encoding: 'utf8',
    windowsHide: true,
    stdio: options.inherit ? 'inherit' : ['ignore', 'pipe', 'pipe']
  });
}

function repositoryVisibility(repository) {
  try {
    return JSON.parse(gh(['repo', 'view', repository, '--json', 'visibility'])).visibility;
  } catch {
    return null;
  }
}

if (!apply) {
  console.log(`Criaria ${releaseRepository} como público e depois tornaria ${sourceRepository} privado.`);
  console.log('Use --apply somente depois de confirmar o fluxo de release.');
  process.exit(0);
}

gh(['auth', 'status'], { inherit: true });

let releaseVisibility = repositoryVisibility(releaseRepository);
if (!releaseVisibility) {
  gh([
    'repo',
    'create',
    releaseRepository,
    '--public',
    '--add-readme',
    '--description',
    'Distribuições oficiais e manifestos assinados do fzN Idle Hub.',
    '--disable-issues',
    '--disable-wiki'
  ], { inherit: true });
  releaseVisibility = repositoryVisibility(releaseRepository);
}

if (releaseVisibility !== 'PUBLIC') {
  throw new Error(`${releaseRepository} precisa estar público antes de proteger o código-fonte.`);
}

const sourceVisibility = repositoryVisibility(sourceRepository);
if (sourceVisibility !== 'PRIVATE') {
  gh([
    'repo',
    'edit',
    sourceRepository,
    '--visibility',
    'private',
    '--accept-visibility-change-consequences'
  ], { inherit: true });
}

if (repositoryVisibility(sourceRepository) !== 'PRIVATE') {
  throw new Error('A visibilidade privada do repositório de código-fonte não foi confirmada.');
}

console.log(`Fluxo confirmado: ${sourceRepository} privado; ${releaseRepository} público.`);
