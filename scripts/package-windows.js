'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const {
  createHash,
  createPrivateKey,
  sign
} = require('crypto');
const { ZipArchive } = require('archiver');
const { packager } = require('@electron/packager');
const {
  flipFuses,
  FuseVersion,
  FuseV1Options,
  getCurrentFuseWire
} = require('@electron/fuses');
const { minify } = require('terser');

const root = path.resolve(__dirname, '..');
const packageJson = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const version = packageJson.version;
const distRoot = path.join(root, 'dist');
const stageRoot = path.join(distRoot, '.protected-stage');
const packagerOutput = path.join(distRoot, '.packager-output');
const releaseOutput = path.join(distRoot, 'release');
const privateKeyPath = process.env.FZN_UPDATE_PRIVATE_KEY || path.join(
  os.homedir(),
  '.fzn-idle-hub',
  'signing',
  'update-private.pem'
);
const portableName = `fzN-Idle-Hub-v${version}-Portable-Windows-x64.zip`;
const updatePackageName = `fzN-Idle-Hub-v${version}-app.asar.zip`;

function assertInside(parent, candidate) {
  const parentFull = path.resolve(parent);
  const candidateFull = path.resolve(candidate);
  if (!candidateFull.startsWith(`${parentFull}${path.sep}`)) {
    throw new Error(`Caminho de build fora da pasta permitida: ${candidateFull}`);
  }
}

function resetBuildDirectory(directory) {
  assertInside(distRoot, directory);
  fs.rmSync(directory, { recursive: true, force: true });
  fs.mkdirSync(directory, { recursive: true });
}

function copyDirectory(source, target) {
  fs.cpSync(source, target, {
    recursive: true,
    dereference: true,
    filter: (entry) => !entry.endsWith('.map')
  });
}

function productionDependencyPaths() {
  const lock = JSON.parse(
    fs.readFileSync(path.join(root, 'package-lock.json'), 'utf8')
  );
  return Object.entries(lock.packages || {})
    .filter(([relative, metadata]) =>
      relative.startsWith('node_modules/') && metadata.dev !== true
    )
    .map(([relative]) => path.join(root, ...relative.split('/')));
}

function prepareRuntimeStage() {
  resetBuildDirectory(stageRoot);
  for (const directory of ['src', 'assets']) {
    copyDirectory(path.join(root, directory), path.join(stageRoot, directory));
  }
  for (const file of ['LICENSE', 'THIRD_PARTY_NOTICES.md']) {
    fs.copyFileSync(path.join(root, file), path.join(stageRoot, file));
  }

  const runtimePackage = {
    name: packageJson.name,
    productName: packageJson.productName,
    version,
    description: packageJson.description,
    main: packageJson.main,
    private: true,
    license: 'UNLICENSED',
    dependencies: packageJson.dependencies
  };
  fs.writeFileSync(
    path.join(stageRoot, 'package.json'),
    `${JSON.stringify(runtimePackage, null, 2)}\n`,
    'utf8'
  );

  for (const dependencyPath of productionDependencyPaths()) {
    const relative = path.relative(root, dependencyPath);
    if (!relative.startsWith(`node_modules${path.sep}`)) {
      throw new Error(`Dependência fora de node_modules: ${dependencyPath}`);
    }
    copyDirectory(dependencyPath, path.join(stageRoot, relative));
  }
}

function filesRecursively(directory) {
  const result = [];
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) result.push(...filesRecursively(full));
    else result.push(full);
  }
  return result;
}

async function minifyApplicationJavaScript() {
  const sourceRoot = path.join(stageRoot, 'src');
  for (const file of filesRecursively(sourceRoot).filter((entry) => entry.endsWith('.js'))) {
    const source = fs.readFileSync(file, 'utf8');
    const result = await minify(source, {
      compress: {
        defaults: true,
        passes: 1,
        unsafe: false
      },
      mangle: true,
      sourceMap: false,
      format: {
        ascii_only: true,
        comments: false
      }
    });
    if (!result.code) throw new Error(`A minificação não gerou código para ${file}`);
    fs.writeFileSync(file, `${result.code}\n`, 'utf8');
  }
}

function createZip(destination, addEntries) {
  return new Promise((resolve, reject) => {
    const output = fs.createWriteStream(destination, { flags: 'wx' });
    const archive = new ZipArchive({ zlib: { level: 9 } });
    output.on('close', resolve);
    output.on('error', reject);
    archive.on('warning', reject);
    archive.on('error', reject);
    archive.pipe(output);
    addEntries(archive);
    void archive.finalize();
  });
}

async function sha256File(file) {
  const hash = createHash('sha256');
  let size = 0;
  for await (const chunk of fs.createReadStream(file)) {
    hash.update(chunk);
    size += chunk.length;
  }
  return { file: path.basename(file), size, sha256: hash.digest('hex') };
}

function readSigningKey() {
  let key;
  try {
    key = createPrivateKey(fs.readFileSync(privateKeyPath));
  } catch {
    throw new Error(
      'Chave privada Ed25519 ausente ou inválida. Execute npm run keys:generate; ' +
      'o segredo deve permanecer fora do repositório.'
    );
  }
  if (key.asymmetricKeyType !== 'ed25519') {
    throw new Error('A chave privada de atualização não é Ed25519.');
  }
  return key;
}

async function main() {
  if (version !== '6.11.9') {
    throw new Error(`Este build protegido espera a versão 6.11.9, não ${version}.`);
  }
  if (!fs.existsSync(path.join(root, 'src', 'main', 'update-public.pem'))) {
    throw new Error('Chave pública de atualização ausente. Execute npm run keys:generate.');
  }
  if (!fs.existsSync(path.join(root, 'src', 'main', 'license-public.pem'))) {
    throw new Error('Chave pública de licenciamento ausente. Execute npm run license:keys.');
  }

  fs.mkdirSync(distRoot, { recursive: true });
  resetBuildDirectory(packagerOutput);
  resetBuildDirectory(releaseOutput);
  prepareRuntimeStage();
  await minifyApplicationJavaScript();

  const packagedPaths = await packager({
    dir: stageRoot,
    name: 'fzN Idle Hub',
    executableName: 'fzN Idle Hub',
    platform: 'win32',
    arch: 'x64',
    electronVersion: packageJson.devDependencies.electron,
    out: packagerOutput,
    overwrite: true,
    prune: false,
    asar: true,
    appVersion: version,
    buildVersion: `${version}.0`,
    legalCopyright: 'Copyright © 2026 fzN Idle Dicas. Todos os direitos reservados.',
    win32metadata: {
      CompanyName: 'fzN Idle Dicas',
      ProductName: 'fzN Idle Hub',
      FileDescription: 'fzN Idle Hub',
      InternalName: 'fzN Idle Hub',
      OriginalFilename: 'fzN Idle Hub.exe',
      'requested-execution-level': 'asInvoker'
    }
  });
  if (packagedPaths.length !== 1) throw new Error('O empacotador retornou uma saída inesperada.');

  const packagedApp = packagedPaths[0];
  const executable = path.join(packagedApp, 'fzN Idle Hub.exe');
  const resources = path.join(packagedApp, 'resources');
  const appAsar = path.join(resources, 'app.asar');
  if (!fs.existsSync(executable) || !fs.existsSync(appAsar)) {
    throw new Error('O executável ou resources/app.asar não foi gerado.');
  }
  if (fs.existsSync(path.join(resources, 'app'))) {
    throw new Error('O pacote protegido não pode conter resources/app aberto.');
  }

  await flipFuses(executable, {
    version: FuseVersion.V1,
    [FuseV1Options.RunAsNode]: false,
    [FuseV1Options.EnableNodeOptionsEnvironmentVariable]: false,
    [FuseV1Options.EnableNodeCliInspectArguments]: false,
    [FuseV1Options.EnableEmbeddedAsarIntegrityValidation]: true,
    [FuseV1Options.OnlyLoadAppFromAsar]: true
  });
  const fuseWire = await getCurrentFuseWire(executable);
  const requiredFuseStates = [
    [FuseV1Options.RunAsNode, false],
    [FuseV1Options.EnableNodeOptionsEnvironmentVariable, false],
    [FuseV1Options.EnableNodeCliInspectArguments, false],
    [FuseV1Options.EnableEmbeddedAsarIntegrityValidation, true],
    [FuseV1Options.OnlyLoadAppFromAsar, true]
  ];
  for (const [fuse, enabled] of requiredFuseStates) {
    const expected = enabled ? 49 : 48;
    if (fuseWire[fuse] !== expected) {
      throw new Error(`O fuse ${FuseV1Options[fuse]} não ficou no estado esperado.`);
    }
  }

  fs.copyFileSync(path.join(root, 'LICENSE'), path.join(packagedApp, 'LICENSE-fzN-Idle-Hub.txt'));
  fs.copyFileSync(path.join(root, 'THIRD_PARTY_NOTICES.md'), path.join(packagedApp, 'THIRD_PARTY_NOTICES.md'));

  const portablePath = path.join(releaseOutput, portableName);
  const updatePackagePath = path.join(releaseOutput, updatePackageName);
  await createZip(portablePath, (archive) => {
    archive.directory(packagedApp, 'fzN Idle Hub');
  });
  await createZip(updatePackagePath, (archive) => {
    archive.file(appAsar, { name: 'app.asar' });
  });

  const [portable, updatePackage, asar] = await Promise.all([
    sha256File(portablePath),
    sha256File(updatePackagePath),
    sha256File(appAsar)
  ]);
  const releaseNotesSource = path.join(root, 'RELEASE_NOTES.md');
  const releaseNotesPath = path.join(releaseOutput, 'RELEASE_NOTES.md');
  fs.copyFileSync(releaseNotesSource, releaseNotesPath);
  const releaseNotes = fs.readFileSync(releaseNotesSource, 'utf8');

  const manifest = {
    schemaVersion: 1,
    version,
    publishedAt: new Date().toISOString(),
    releaseNotes: 'Build protegido com app.asar, fuses e atualização Ed25519 com rollback.',
    package: {
      file: updatePackage.file,
      size: updatePackage.size,
      sha256: updatePackage.sha256,
      asar: {
        file: 'app.asar',
        size: asar.size,
        sha256: asar.sha256
      }
    },
    portable: {
      file: portable.file,
      size: portable.size,
      sha256: portable.sha256
    },
    notesFile: path.basename(releaseNotesPath)
  };
  const manifestPath = path.join(releaseOutput, 'update-manifest.json');
  const signaturePath = path.join(releaseOutput, 'update-manifest.json.sig');
  const manifestBytes = Buffer.from(`${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
  fs.writeFileSync(manifestPath, manifestBytes);
  fs.writeFileSync(
    signaturePath,
    `${sign(null, manifestBytes, readSigningKey()).toString('base64')}\n`,
    'ascii'
  );

  const checksumTargets = [
    portablePath,
    updatePackagePath,
    manifestPath,
    signaturePath,
    releaseNotesPath
  ];
  const checksums = await Promise.all(checksumTargets.map(sha256File));
  fs.writeFileSync(
    path.join(releaseOutput, 'SHA256SUMS.txt'),
    `${checksums.map((item) => `${item.sha256}  ${item.file}`).join('\n')}\n`,
    'utf8'
  );

  if (/source(?:\.zip)?/i.test(fs.readdirSync(releaseOutput).join('\n'))) {
    throw new Error('Um artefato de código-fonte foi detectado na saída de release.');
  }
  fs.rmSync(stageRoot, { recursive: true, force: true });
  fs.rmSync(packagerOutput, { recursive: true, force: true });

  console.log(`Build protegido ${version} criado em ${releaseOutput}`);
  console.log('Artefatos assinados; nenhuma chave privada foi copiada para dist.');
  console.log(releaseNotes.trim().split(/\r?\n/)[0]);
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
