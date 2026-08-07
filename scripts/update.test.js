'use strict';

const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn, spawnSync } = require('child_process');
const {
  createHash,
  generateKeyPairSync,
  sign
} = require('crypto');
const { ZipArchive } = require('archiver');
const { createPackage } = require('@electron/asar');
const {
  LATEST_RELEASE_API_URL,
  MANIFEST_URL,
  UPDATE_CHECK_INTERVAL_MS,
  UpdateService,
  compareVersions,
  consumeInstallResult,
  downloadVerifiedFile,
  extractProtectedPackage,
  validateManifest,
  isAllowedResponseUrl,
  verifyManifestSignature
} = require('../src/main/update-service');
const {
  buildOutsideJobBrokerCommand,
  buildPowerShellScriptCommandLine,
  powerShellEncodedCommand,
  powerShellLiteral
} = require('../src/main/windows-process-launcher');

function sha256(value) {
  return createHash('sha256').update(value).digest('hex');
}

function zip(destination, entries) {
  return new Promise((resolve, reject) => {
    const output = fs.createWriteStream(destination);
    const archive = new ZipArchive({ zlib: { level: 9 } });
    output.on('close', resolve);
    output.on('error', reject);
    archive.on('error', reject);
    archive.pipe(output);
    for (const entry of entries) archive.append(entry.content, { name: entry.name });
    void archive.finalize();
  });
}

function manifestFor(version, asarBytes) {
  return {
    schemaVersion: 1,
    version,
    publishedAt: '2026-08-03T00:00:00.000Z',
    releaseNotes: 'Teste',
    package: {
      file: `fzN-Idle-Hub-v${version}-app.asar.zip`,
      size: 123,
      sha256: 'a'.repeat(64),
      asar: {
        file: 'app.asar',
        size: asarBytes.length,
        sha256: sha256(asarBytes)
      }
    }
  };
}

async function waitForFile(file, timeoutMs = 10_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (fs.existsSync(file)) return true;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  return fs.existsSync(file);
}

async function run() {
  assert.strictEqual(UPDATE_CHECK_INTERVAL_MS, 21_600_000);
  assert.strictEqual(compareVersions('6.11.5', '6.11.4'), 1);
  assert.strictEqual(compareVersions('6.11.5', '6.11.5'), 0);
  assert.strictEqual(compareVersions('6.11.4', '6.11.5'), -1);
  assert.strictEqual(powerShellLiteral("C:\\Teste d'água"), "'C:\\Teste d''água'");
  assert.ok(powerShellEncodedCommand('Write-Output teste').length > 0);
  assert.match(
    buildPowerShellScriptCommandLine('C:\\Atualização\\apply.ps1', {
      ResultPath: "C:\\Teste d'água\\resultado.json"
    }),
    /^powershell\.exe .* -EncodedCommand [A-Za-z0-9+/=]+$/
  );
  assert.match(
    buildOutsideJobBrokerCommand('powershell.exe -EncodedCommand VABlAHMAdABlAA=='),
    /Invoke-CimMethod.*Win32_Process.*CommandLine/s
  );
  assert.strictEqual(
    isAllowedResponseUrl(
      { url: '' },
      'https://github.com/fzinhoo/fznidlehub-releases/releases/latest/download/update-manifest.json'
    ),
    true
  );
  assert.strictEqual(
    isAllowedResponseUrl({ url: 'https://evil.example/file' }, 'https://github.com/allowed'),
    false
  );

  const asarBytes = Buffer.from('app.asar protegido v6.11.5');
  const manifest = manifestFor('6.11.5', asarBytes);
  assert.strictEqual(validateManifest(manifest, '6.11.4').upToDate, false);
  assert.strictEqual(validateManifest(manifest, '6.11.5').upToDate, true);
  assert.throws(
    () => validateManifest(manifestFor('6.11.4', asarBytes), '6.11.5'),
    (error) => error.code === 'DOWNGRADE_REJECTED'
  );

  const { privateKey, publicKey } = generateKeyPairSync('ed25519');
  const manifestBytes = Buffer.from(`${JSON.stringify(manifest)}\n`);
  const signature = Buffer.from(
    `${sign(null, manifestBytes, privateKey).toString('base64')}\n`
  );
  const publicPem = publicKey.export({ type: 'spki', format: 'pem' });
  assert.strictEqual(
    verifyManifestSignature(manifestBytes, signature, publicPem),
    true
  );
  assert.throws(
    () => verifyManifestSignature(
      Buffer.from(`${manifestBytes.toString('utf8')}adulterado`),
      signature,
      publicPem
    ),
    (error) => error.code === 'SIGNATURE_INVALID'
  );

  const temporaryRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'fzn-update-test-'));
  try {
    const installResultPath = path.join(temporaryRoot, 'install-result.json');
    fs.writeFileSync(installResultPath, JSON.stringify({
      success: false,
      message: 'Falha controlada.',
      rolledBack: true,
      timestamp: '2026-08-04T00:00:00.000Z'
    }));
    assert.deepStrictEqual(consumeInstallResult(installResultPath), {
      success: false,
      message: 'Falha controlada.',
      rolledBack: true,
      timestamp: '2026-08-04T00:00:00.000Z'
    });
    assert.strictEqual(fs.existsSync(installResultPath), false);

    if (process.platform === 'win32') {
      const outsideJobResult = path.join(temporaryRoot, 'outside-job-result.txt');
      const outsideJobHelper = path.join(temporaryRoot, 'outside-job-helper.ps1');
      const electronEntry = path.join(temporaryRoot, 'outside-job-electron.js');
      const launcherPath = path.resolve(
        __dirname,
        '..',
        'src',
        'main',
        'windows-process-launcher.js'
      );
      fs.writeFileSync(outsideJobHelper, [
        'param([int]$ProcessId, [string]$ResultPath)',
        'Wait-Process -Id $ProcessId -ErrorAction SilentlyContinue',
        'Start-Sleep -Milliseconds 250',
        "[System.IO.File]::WriteAllText($ResultPath, 'survived')"
      ].join('\r\n'));
      fs.writeFileSync(electronEntry, [
        "'use strict';",
        `const { launchPowerShellScriptOutsideJob } = require(${JSON.stringify(launcherPath)});`,
        "const { app } = require('electron');",
        "app.commandLine.appendSwitch('disable-gpu');",
        'app.whenReady().then(async () => {',
        `  await launchPowerShellScriptOutsideJob(${JSON.stringify(outsideJobHelper)}, {`,
        '    ProcessId: String(process.pid),',
        `    ResultPath: ${JSON.stringify(outsideJobResult)}`,
        '  });',
        '  app.quit();',
        '}).catch((error) => { console.error(error); app.exit(1); });'
      ].join('\n'));

      const electronEnvironment = { ...process.env };
      delete electronEnvironment.ELECTRON_RUN_AS_NODE;
      const electron = spawnSync(require('electron'), [electronEntry], {
        encoding: 'utf8',
        windowsHide: true,
        timeout: 20_000,
        env: electronEnvironment
      });
      assert.ifError(electron.error);
      assert.strictEqual(electron.status, 0, electron.stderr || electron.stdout);
      assert.strictEqual(
        await waitForFile(outsideJobResult),
        true,
        'O processo WMI/CIM não sobreviveu ao encerramento do Electron.'
      );
      assert.strictEqual(fs.readFileSync(outsideJobResult, 'utf8'), 'survived');
    }

    const streamedPackage = Buffer.from('pacote sem content-length');
    const streamedPath = path.join(temporaryRoot, 'streamed.zip');
    const fakeNet = {
      async fetch() {
        const response = new Response(streamedPackage, { status: 200 });
        return {
          ok: true,
          status: 200,
          url: '',
          headers: new Headers(),
          body: response.body
        };
      }
    };
    await downloadVerifiedFile(
      fakeNet,
      'https://github.com/fzinhoo/fznidlehub-releases/releases/latest/download/test.zip',
      streamedPath,
      { size: streamedPackage.length, sha256: sha256(streamedPackage) }
    );
    assert.deepStrictEqual(fs.readFileSync(streamedPath), streamedPackage);

    const fakeApp = {
      isPackaged: true,
      getPath(name) {
        assert.strictEqual(name, 'userData');
        return temporaryRoot;
      }
    };
    const noReleaseNet = {
      async fetch(url) {
        if (url === MANIFEST_URL) {
          return { ok: false, status: 404, url: '' };
        }
        if (url === LATEST_RELEASE_API_URL) {
          return { ok: false, status: 404, url: '' };
        }
        throw new Error(`URL inesperada: ${url}`);
      }
    };
    const noReleaseService = new UpdateService({
      app: fakeApp,
      net: noReleaseNet,
      currentVersion: '6.11.5',
      publicKeyPath: path.join(temporaryRoot, 'unused-public.pem'),
      helperSourcePath: path.join(temporaryRoot, 'unused-helper.ps1')
    });
    const noReleaseStatus = await noReleaseService.check(true);
    assert.strictEqual(noReleaseStatus.status, 'unpublished');
    assert.strictEqual(noReleaseStatus.errorCode, null);

    const brokenReleaseNet = {
      async fetch(url) {
        if (url === MANIFEST_URL) {
          return { ok: false, status: 404, url: '' };
        }
        if (url === LATEST_RELEASE_API_URL) {
          return { ok: true, status: 200, url: '' };
        }
        throw new Error(`URL inesperada: ${url}`);
      }
    };
    const brokenReleaseService = new UpdateService({
      app: fakeApp,
      net: brokenReleaseNet,
      currentVersion: '6.11.5',
      publicKeyPath: path.join(temporaryRoot, 'unused-public.pem'),
      helperSourcePath: path.join(temporaryRoot, 'unused-helper.ps1')
    });
    await assert.rejects(
      () => brokenReleaseService.check(true),
      (error) => error.code === 'UPDATE_FEED_MISCONFIGURED'
    );
    assert.strictEqual(brokenReleaseService.getStatus().status, 'error');

    const validZip = path.join(temporaryRoot, 'valid.zip');
    const validStage = path.join(temporaryRoot, 'valid-stage');
    await zip(validZip, [{ name: 'app.asar', content: asarBytes }]);
    const extracted = await extractProtectedPackage(
      validZip,
      validStage,
      manifest.package.asar
    );
    assert.deepStrictEqual(fs.readFileSync(extracted), asarBytes);

    if (process.platform === 'win32') {
      const realAsarSource = path.join(temporaryRoot, 'real-asar-source');
      const realAsarPath = path.join(temporaryRoot, 'real-app.asar');
      const realAsarZip = path.join(temporaryRoot, 'real-app.asar.zip');
      fs.mkdirSync(realAsarSource);
      fs.writeFileSync(
        path.join(realAsarSource, 'package.json'),
        JSON.stringify({ name: 'fzn-update-test', version: '1.0.0', main: 'index.js' })
      );
      fs.writeFileSync(path.join(realAsarSource, 'index.js'), "module.exports = 'teste';\n");
      await createPackage(realAsarSource, realAsarPath);
      const realAsarBytes = fs.readFileSync(realAsarPath);
      const realAsarManifest = manifestFor('6.11.5', realAsarBytes);
      await zip(realAsarZip, [{ name: 'app.asar', content: realAsarBytes }]);
      const repeatedStage = path.join(temporaryRoot, 'electron-repeated-stage');
      const repeatedEntry = path.join(temporaryRoot, 'electron-repeated-extraction.js');
      const updateServicePath = path.resolve(
        __dirname,
        '..',
        'src',
        'main',
        'update-service.js'
      );
      fs.writeFileSync(repeatedEntry, [
        "'use strict';",
        `const { extractProtectedPackage } = require(${JSON.stringify(updateServicePath)});`,
        "const { app } = require('electron');",
        "app.commandLine.appendSwitch('disable-gpu');",
        'app.whenReady().then(async () => {',
        `  const expected = ${JSON.stringify(realAsarManifest.package.asar)};`,
        `  await extractProtectedPackage(${JSON.stringify(realAsarZip)}, ${JSON.stringify(repeatedStage)}, expected);`,
        `  await extractProtectedPackage(${JSON.stringify(realAsarZip)}, ${JSON.stringify(repeatedStage)}, expected);`,
        '  app.exit(0);',
        '}).catch((error) => { console.error(error); app.exit(1); });'
      ].join('\n'));
      const repeatedEnvironment = { ...process.env };
      delete repeatedEnvironment.ELECTRON_RUN_AS_NODE;
      const repeated = spawnSync(require('electron'), [repeatedEntry], {
        encoding: 'utf8',
        windowsHide: true,
        timeout: 20_000,
        env: repeatedEnvironment
      });
      assert.ifError(repeated.error);
      assert.strictEqual(repeated.status, 0, repeated.stderr || repeated.stdout);
      assert.deepStrictEqual(
        fs.readFileSync(path.join(repeatedStage, 'app.asar')),
        realAsarBytes
      );
    }

    await assert.rejects(
      () => extractProtectedPackage(
        validZip,
        path.join(temporaryRoot, 'bad-checksum-stage'),
        { ...manifest.package.asar, sha256: '0'.repeat(64) }
      ),
      (error) => error.code === 'CHECKSUM_INVALID'
    );

    const invalidZip = path.join(temporaryRoot, 'invalid-path.zip');
    await zip(invalidZip, [{ name: 'nested/app.asar', content: asarBytes }]);
    await assert.rejects(
      () => extractProtectedPackage(
        invalidZip,
        path.join(temporaryRoot, 'invalid-stage'),
        manifest.package.asar
      ),
      (error) => error.code === 'PACKAGE_INVALID'
    );

    const multipleEntriesZip = path.join(temporaryRoot, 'multiple-entries.zip');
    await zip(multipleEntriesZip, [
      { name: 'app.asar', content: asarBytes },
      { name: 'unexpected.txt', content: Buffer.from('unexpected') }
    ]);
    await assert.rejects(
      () => extractProtectedPackage(
        multipleEntriesZip,
        path.join(temporaryRoot, 'multiple-entries-stage'),
        manifest.package.asar
      ),
      (error) => error.code === 'PACKAGE_INVALID'
    );

    const updateRoot = path.join(temporaryRoot, 'updates');
    const resources = path.join(temporaryRoot, 'portable', 'resources');
    const stagedDirectory = path.join(updateRoot, 'v6.11.5', 'staged');
    fs.mkdirSync(resources, { recursive: true });
    fs.mkdirSync(stagedDirectory, { recursive: true });
    const target = path.join(resources, 'app.asar');
    const staged = path.join(stagedDirectory, 'app.asar');
    const backup = path.join(resources, 'app.asar.backup-v6.9.3-test');
    const result = path.join(updateRoot, 'rollback-result.json');
    const oldBytes = Buffer.from('app.asar original');
    fs.writeFileSync(target, oldBytes);
    fs.writeFileSync(staged, asarBytes);

    const helper = path.join(
      path.resolve(__dirname, '..'),
      'src',
      'windows',
      'apply-update.ps1'
    );
    const rollback = spawnSync('powershell.exe', [
      '-NoLogo',
      '-NoProfile',
      '-NonInteractive',
      '-ExecutionPolicy',
      'Bypass',
      '-File',
      helper,
      '-ProcessId',
      '0',
      '-ResourcesPath',
      resources,
      '-UpdateRoot',
      updateRoot,
      '-StagedAsarPath',
      staged,
      '-ExpectedSha256',
      sha256(asarBytes),
      '-BackupPath',
      backup,
      '-ExecutablePath',
      path.join(temporaryRoot, 'portable', 'fzN Idle Hub.exe'),
      '-ResultPath',
      result
    ], {
      encoding: 'utf8',
      windowsHide: true,
      env: {
        ...process.env,
        FZN_UPDATE_TEST_MODE: '1',
        FZN_UPDATE_TEST_FAILURE: 'after-replace'
      }
    });
    assert.ifError(rollback.error);
    assert.strictEqual(rollback.status, 1, rollback.stderr || rollback.stdout);
    assert.deepStrictEqual(fs.readFileSync(target), oldBytes);
    assert.strictEqual(JSON.parse(fs.readFileSync(result, 'utf8')).rolledBack, true);

    const successBackup = path.join(resources, 'app.asar.backup-v6.9.3-success');
    const successResult = path.join(updateRoot, 'success-result.json');
    const lockReady = path.join(temporaryRoot, 'target-lock-ready.txt');
    const lockCommand = [
      `$stream = [System.IO.File]::Open(${powerShellLiteral(target)}, 'Open', 'Read', 'None')`,
      `[System.IO.File]::WriteAllText(${powerShellLiteral(lockReady)}, 'ready')`,
      'Start-Sleep -Milliseconds 750',
      '$stream.Dispose()'
    ].join('; ');
    const lockProcess = spawn('powershell.exe', [
      '-NoLogo',
      '-NoProfile',
      '-NonInteractive',
      '-EncodedCommand',
      powerShellEncodedCommand(lockCommand)
    ], { windowsHide: true, stdio: 'ignore' });
    assert.strictEqual(await waitForFile(lockReady), true, 'O bloqueio de teste não iniciou.');
    const success = spawnSync('powershell.exe', [
      '-NoLogo',
      '-NoProfile',
      '-NonInteractive',
      '-ExecutionPolicy',
      'Bypass',
      '-File',
      helper,
      '-ProcessId',
      '0',
      '-ResourcesPath',
      resources,
      '-UpdateRoot',
      updateRoot,
      '-StagedAsarPath',
      staged,
      '-ExpectedSha256',
      sha256(asarBytes),
      '-BackupPath',
      successBackup,
      '-ExecutablePath',
      path.join(temporaryRoot, 'portable', 'fzN Idle Hub.exe'),
      '-ResultPath',
      successResult
    ], {
      encoding: 'utf8',
      windowsHide: true,
      env: {
        ...process.env,
        FZN_UPDATE_TEST_MODE: '1'
      }
    });
    assert.ifError(success.error);
    assert.strictEqual(success.status, 0, success.stderr || success.stdout);
    assert.deepStrictEqual(fs.readFileSync(target), asarBytes);
    assert.deepStrictEqual(fs.readFileSync(successBackup), oldBytes);
    assert.strictEqual(JSON.parse(fs.readFileSync(successResult, 'utf8')).success, true);
    if (lockProcess.exitCode === null) {
      await new Promise((resolve) => lockProcess.once('exit', resolve));
    }
  } finally {
    fs.rmSync(temporaryRoot, { recursive: true, force: true });
  }

  console.log('Atualizador: assinatura, adulteração, checksum, downgrade, paths e rollback validados.');
}

run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
