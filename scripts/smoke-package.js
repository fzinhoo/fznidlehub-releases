'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const extract = require('extract-zip');

const root = path.resolve(__dirname, '..');
const packageJson = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const smokeRoot = path.join(root, 'dist', '.smoke-portable');
const portablePath = path.join(
  root,
  'dist',
  'release',
  `fzN-Idle-Hub-v${packageJson.version}-Portable-Windows-x64.zip`
);

async function main() {
  fs.rmSync(smokeRoot, { recursive: true, force: true });
  fs.mkdirSync(smokeRoot, { recursive: true });
  try {
    await extract(portablePath, { dir: smokeRoot });
    const appRoot = path.join(smokeRoot, 'fzN Idle Hub');
    const executable = path.join(appRoot, 'fzN Idle Hub.exe');
    const userData = path.join(smokeRoot, 'user-data');
    const result = spawnSync(
      executable,
      [
        '--fzn-smoke-test',
        `--user-data-dir=${userData}`
      ],
      {
        cwd: appRoot,
        encoding: 'utf8',
        env: process.env,
        timeout: 30_000,
        windowsHide: true
      }
    );
    assert.ifError(result.error);
    assert.strictEqual(result.signal, null, result.stderr || result.stdout);
    assert.strictEqual(result.status, 0, result.stderr || result.stdout);
    console.log(
      `Portátil ${packageJson.version} inicializou pelo app.asar com RunAsNode desativado.`
    );
  } finally {
    fs.rmSync(smokeRoot, { recursive: true, force: true });
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
