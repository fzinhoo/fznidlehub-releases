'use strict';

const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const {
  buildVerifiedMemoryHelperCommand,
  materializeMemoryHelper,
  removeMaterializedMemoryHelper,
  sha256Bytes
} = require('../src/main/memory-helper');

async function run() {
  const temporaryRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'fzn-memory-helper-test-'));
  const sourcePath = path.join(
    path.resolve(__dirname, '..'),
    'src',
    'windows',
    'memory-tools.ps1'
  );
  let helper;

  try {
    helper = await materializeMemoryHelper({
      sourcePath,
      temporaryDirectory: temporaryRoot
    });
    const source = fs.readFileSync(sourcePath);
    assert.strictEqual(path.dirname(helper.path), temporaryRoot);
    assert.deepStrictEqual(fs.readFileSync(helper.path), source);
    assert.strictEqual(helper.sha256, sha256Bytes(source));

    const verifiedCommand = buildVerifiedMemoryHelperCommand({
      helperPath: helper.path,
      sha256: helper.sha256,
      action: 'StandbyList',
      resultFile: path.join(temporaryRoot, 'result.json')
    });
    for (const required of [
      'ReadAllBytes',
      'ComputeHash',
      'ScriptBlock]::Create',
      helper.sha256
    ]) assert.ok(verifiedCommand.includes(required), `${required} ausente`);

    const execution = spawnSync('powershell.exe', [
      '-NoLogo',
      '-NoProfile',
      '-NonInteractive',
      '-ExecutionPolicy',
      'Bypass',
      '-File',
      helper.path,
      '-Action',
      'WorkingSets',
      '-ProcessIds',
      ''
    ], {
      encoding: 'utf8',
      windowsHide: true
    });
    assert.ifError(execution.error);
    assert.strictEqual(execution.status, 0, execution.stderr || execution.stdout);
    const result = JSON.parse(execution.stdout.trim().split(/\r?\n/).at(-1));
    assert.strictEqual(result.ok, true);
    assert.strictEqual(result.action, 'WorkingSets');

    const verifiedResultFile = path.join(temporaryRoot, 'verified-result.json');
    const verifiedWorkingCommand = buildVerifiedMemoryHelperCommand({
      helperPath: helper.path,
      sha256: helper.sha256,
      action: 'WorkingSets',
      resultFile: verifiedResultFile
    });
    const verifiedExecution = spawnSync('powershell.exe', [
      '-NoLogo',
      '-NoProfile',
      '-NonInteractive',
      '-EncodedCommand',
      Buffer.from(verifiedWorkingCommand, 'utf16le').toString('base64')
    ], {
      encoding: 'utf8',
      windowsHide: true
    });
    assert.ifError(verifiedExecution.error);
    assert.strictEqual(
      verifiedExecution.status,
      0,
      verifiedExecution.stderr || verifiedExecution.stdout
    );
    const verifiedResult = JSON.parse(fs.readFileSync(verifiedResultFile, 'utf8'));
    assert.strictEqual(verifiedResult.ok, true);
    assert.strictEqual(verifiedResult.action, 'WorkingSets');
  } finally {
    await removeMaterializedMemoryHelper(helper);
    fs.rmSync(temporaryRoot, { recursive: true, force: true });
  }

  console.log('Ferramenta de memória: cópia real, SHA-256 e execução validados.');
}

run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
