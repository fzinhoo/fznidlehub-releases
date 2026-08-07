'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const extract = require('extract-zip');
const {
  extractFile,
  getRawHeader,
  listPackage
} = require('@electron/asar');
const {
  FuseV1Options,
  getCurrentFuseWire
} = require('@electron/fuses');
const { verifyManifestSignature } = require('../src/main/update-service');

const root = path.resolve(__dirname, '..');
const releaseDirectory = path.join(root, 'dist', 'release');
const verifyRoot = path.join(root, 'dist', '.verify-portable');
const packageJson = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const version = packageJson.version;
const portablePath = path.join(
  releaseDirectory,
  `fzN-Idle-Hub-v${version}-Portable-Windows-x64.zip`
);

function filesRecursively(directory) {
  const files = [];
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) files.push(...filesRecursively(full));
    else files.push(full);
  }
  return files;
}

function integrityEntries(node) {
  const entries = [];
  for (const value of Object.values(node.files || {})) {
    if (value.files) entries.push(...integrityEntries(value));
    else if (value.integrity) entries.push(value.integrity);
  }
  return entries;
}

async function containsPrivateKeyMarker(file) {
  const marker = ['-----BEGIN', 'PRIVATE KEY-----'].join(' ');
  let tail = '';
  for await (const chunk of fs.createReadStream(file)) {
    const text = tail + chunk.toString('latin1');
    if (text.includes(marker)) return true;
    tail = text.slice(-(marker.length - 1));
  }
  return false;
}

async function main() {
  fs.rmSync(verifyRoot, { recursive: true, force: true });
  fs.mkdirSync(verifyRoot, { recursive: true });
  try {
    await extract(portablePath, { dir: verifyRoot });
    const appRoot = path.join(verifyRoot, 'fzN Idle Hub');
    const resources = path.join(appRoot, 'resources');
    const executable = path.join(appRoot, 'fzN Idle Hub.exe');
    const appAsar = path.join(resources, 'app.asar');

    assert.ok(fs.statSync(executable).isFile(), 'Executável portátil ausente.');
    assert.ok(fs.statSync(appAsar).isFile(), 'resources/app.asar ausente.');
    assert.ok(!fs.existsSync(path.join(resources, 'app')), 'resources/app aberto detectado.');
    assert.ok(fs.existsSync(path.join(appRoot, 'LICENSE')), 'Licença do Electron ausente.');
    assert.ok(
      fs.existsSync(path.join(appRoot, 'LICENSES.chromium.html')),
      'Licenças do Chromium ausentes.'
    );
    assert.ok(
      fs.existsSync(path.join(appRoot, 'LICENSE-fzN-Idle-Hub.txt')),
      'Licença proprietária ausente.'
    );

    const packageFiles = listPackage(appAsar).map((file) => file.replace(/\\/g, '/'));
    assert.ok(packageFiles.includes('/src/main/update-public.pem'));
    assert.ok(packageFiles.includes('/src/main/license-public.pem'));
    assert.ok(packageFiles.includes('/src/main/license-service.js'));
    assert.ok(packageFiles.includes('/src/windows/apply-update.ps1'));
    assert.ok(!packageFiles.some((file) => file.endsWith('.map')), 'Source map no ASAR.');
    assert.ok(!packageFiles.some((file) => /update-private\.pem/i.test(file)));
    assert.ok(!packageFiles.some((file) => /license-private\.pem/i.test(file)));
    assert.ok(!packageFiles.some((file) => file.startsWith('/scripts/')));

    const runtimePackage = JSON.parse(extractFile(appAsar, 'package.json').toString('utf8'));
    assert.strictEqual(runtimePackage.version, version);
    assert.strictEqual(runtimePackage.license, 'UNLICENSED');
    assert.ok(!runtimePackage.devDependencies);
    assert.ok(!runtimePackage.scripts);

    const minifiedMain = extractFile(
      appAsar,
      path.join('src', 'main', 'main.js')
    ).toString('utf8');
    const sourceMain = fs.readFileSync(path.join(root, 'src/main/main.js'), 'utf8');
    assert.ok(minifiedMain.length < sourceMain.length * 0.8, 'main.js não parece minificado.');
    assert.ok(minifiedMain.split('\n').length <= 3, 'main.js minificado contém linhas inesperadas.');

    const rawHeader = getRawHeader(appAsar).header;
    const integrity = integrityEntries(rawHeader);
    assert.ok(integrity.length > 0, 'O cabeçalho ASAR não contém integridade por arquivo.');
    assert.ok(integrity.every((item) => item.algorithm === 'SHA256'));

    const wire = await getCurrentFuseWire(executable);
    assert.strictEqual(wire[FuseV1Options.RunAsNode], 48);
    assert.strictEqual(wire[FuseV1Options.EnableNodeOptionsEnvironmentVariable], 48);
    assert.strictEqual(wire[FuseV1Options.EnableNodeCliInspectArguments], 48);
    assert.strictEqual(wire[FuseV1Options.EnableEmbeddedAsarIntegrityValidation], 49);
    assert.strictEqual(wire[FuseV1Options.OnlyLoadAppFromAsar], 49);

    const outerFiles = filesRecursively(appRoot);
    assert.ok(!outerFiles.some((file) => file.endsWith('.map')), 'Source map no portátil.');
    for (const file of [
      ...outerFiles,
      ...filesRecursively(releaseDirectory)
    ]) {
      assert.ok(!(await containsPrivateKeyMarker(file)), `Chave privada detectada em ${file}`);
    }

    const manifestBytes = fs.readFileSync(path.join(releaseDirectory, 'update-manifest.json'));
    verifyManifestSignature(
      manifestBytes,
      fs.readFileSync(path.join(releaseDirectory, 'update-manifest.json.sig')),
      fs.readFileSync(path.join(root, 'src/main/update-public.pem'))
    );

    console.log(
      `Pacote ${version}: app.asar íntegro, fuses validados, sem resources/app, source maps ou chave privada.`
    );
  } finally {
    fs.rmSync(verifyRoot, { recursive: true, force: true });
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
