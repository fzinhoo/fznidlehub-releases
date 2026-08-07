'use strict';

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { createHash } = require('crypto');
const { verifyManifestSignature } = require('../src/main/update-service');

const root = path.resolve(__dirname, '..');
const packageJson = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const version = packageJson.version;
const releaseDirectory = path.join(root, 'dist', 'release');
const releaseRepository = 'fzinhoo/fznidlehub-releases';
const sourceRepository = 'fzinhoo/fznidlehub';
const publish = process.argv.includes('--publish');
const manuallyConfirmed = process.argv.includes('--manual-test-confirmed');
const expectedFiles = [
  `fzN-Idle-Hub-v${version}-Portable-Windows-x64.zip`,
  `fzN-Idle-Hub-v${version}-app.asar.zip`,
  'update-manifest.json',
  'update-manifest.json.sig',
  'SHA256SUMS.txt',
  'RELEASE_NOTES.md'
].sort();

function hashFile(file) {
  const hash = createHash('sha256');
  hash.update(fs.readFileSync(file));
  return hash.digest('hex');
}

function gh(args, options = {}) {
  return execFileSync('gh', args, {
    encoding: 'utf8',
    windowsHide: true,
    stdio: options.inherit ? 'inherit' : ['ignore', 'pipe', 'pipe']
  });
}

if (!fs.existsSync(releaseDirectory)) {
  throw new Error('Execute npm run package:win antes de verificar ou publicar.');
}
const actualFiles = fs.readdirSync(releaseDirectory).sort();
if (JSON.stringify(actualFiles) !== JSON.stringify(expectedFiles)) {
  throw new Error(
    `A saída de release deve conter somente os arquivos permitidos. Encontrado: ${actualFiles.join(', ')}`
  );
}
if (actualFiles.some((file) => /source(?:\.zip)?/i.test(file))) {
  throw new Error('Source.zip e artefatos de código-fonte são proibidos.');
}

const manifestPath = path.join(releaseDirectory, 'update-manifest.json');
const signaturePath = path.join(releaseDirectory, 'update-manifest.json.sig');
const manifestBytes = fs.readFileSync(manifestPath);
verifyManifestSignature(
  manifestBytes,
  fs.readFileSync(signaturePath),
  fs.readFileSync(path.join(root, 'src', 'main', 'update-public.pem'))
);
const manifest = JSON.parse(manifestBytes.toString('utf8'));
for (const artifact of [manifest.package, manifest.portable]) {
  const artifactPath = path.join(releaseDirectory, artifact.file);
  const stat = fs.statSync(artifactPath);
  if (stat.size !== artifact.size || hashFile(artifactPath) !== artifact.sha256) {
    throw new Error(`Tamanho ou SHA-256 inválido em ${artifact.file}.`);
  }
}

console.log(`Artefatos ${version} verificados para ${releaseRepository}.`);
if (!publish) {
  console.log('Nenhum release foi publicado. A publicação exige confirmação manual explícita.');
  process.exit(0);
}
if (!manuallyConfirmed) {
  throw new Error('A publicação exige --manual-test-confirmed após validar caçadas 24H e jogos.');
}

gh(['auth', 'status'], { inherit: true });
const sourceVisibility = JSON.parse(
  gh(['repo', 'view', sourceRepository, '--json', 'visibility'])
).visibility;
const releaseVisibility = JSON.parse(
  gh(['repo', 'view', releaseRepository, '--json', 'visibility'])
).visibility;
if (sourceVisibility !== 'PRIVATE' || releaseVisibility !== 'PUBLIC') {
  throw new Error('A publicação exige o código-fonte privado e o repositório de releases público.');
}

gh([
  'release',
  'create',
  `v${version}`,
  ...expectedFiles
    .filter((file) => file !== 'RELEASE_NOTES.md')
    .map((file) => path.join(releaseDirectory, file)),
  '--repo',
  releaseRepository,
  '--target',
  'main',
  '--title',
  `fzN Idle Hub ${version}`,
  '--notes-file',
  path.join(releaseDirectory, 'RELEASE_NOTES.md'),
  '--draft'
], { inherit: true });

console.log('Release draft criada; nada foi publicado nem mesclado automaticamente.');
