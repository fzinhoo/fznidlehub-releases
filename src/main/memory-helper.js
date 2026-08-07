'use strict';

const fs = require('fs');
const path = require('path');
const { createHash, randomUUID } = require('crypto');

const MAX_MEMORY_HELPER_BYTES = 256 * 1024;

function sha256Bytes(value) {
  return createHash('sha256').update(value).digest('hex');
}

function powerShellLiteral(value) {
  return `'${String(value).replace(/'/g, "''")}'`;
}

async function materializeMemoryHelper({ sourcePath, temporaryDirectory }) {
  const source = await fs.promises.readFile(sourcePath);
  if (source.length < 1 || source.length > MAX_MEMORY_HELPER_BYTES) {
    throw new Error('O script da ferramenta de memória possui tamanho inválido.');
  }

  const temporaryRoot = path.resolve(temporaryDirectory);
  await fs.promises.mkdir(temporaryRoot, { recursive: true });
  const helperPath = path.join(
    temporaryRoot,
    `fzn-memory-helper-${randomUUID()}.ps1`
  );
  if (path.dirname(helperPath) !== temporaryRoot) {
    throw new Error('O caminho temporário da ferramenta de memória é inválido.');
  }

  const sha256 = sha256Bytes(source);
  try {
    await fs.promises.writeFile(helperPath, source, {
      flag: 'wx',
      mode: 0o600
    });
    const copied = await fs.promises.readFile(helperPath);
    if (copied.length !== source.length || sha256Bytes(copied) !== sha256) {
      throw new Error('A cópia temporária da ferramenta de memória foi alterada.');
    }
    return Object.freeze({ path: helperPath, sha256 });
  } catch (error) {
    await fs.promises.rm(helperPath, { force: true }).catch(() => {});
    throw error;
  }
}

function buildVerifiedMemoryHelperCommand({ helperPath, sha256, action, resultFile }) {
  if (!/^[a-f0-9]{64}$/.test(sha256)) {
    throw new Error('O SHA-256 da ferramenta de memória é inválido.');
  }
  if (!['WorkingSets', 'StandbyList'].includes(action)) {
    throw new Error('A ação da ferramenta de memória é inválida.');
  }

  return [
    `$helperBytes = [System.IO.File]::ReadAllBytes(${powerShellLiteral(helperPath)})`,
    '$sha256 = [System.Security.Cryptography.SHA256]::Create()',
    'try { $actualHash = ([System.BitConverter]::ToString($sha256.ComputeHash($helperBytes))).Replace(\'-\', \'\').ToLowerInvariant() } finally { $sha256.Dispose() }',
    `if ($actualHash -ne '${sha256}') { throw 'A ferramenta de memória temporária foi alterada.' }`,
    '$helperSource = [System.Text.Encoding]::UTF8.GetString($helperBytes)',
    '$helperBlock = [ScriptBlock]::Create($helperSource)',
    `& $helperBlock -Action ${action} -ResultFile ${powerShellLiteral(resultFile)}`,
    'exit $LASTEXITCODE'
  ].join('; ');
}

async function removeMaterializedMemoryHelper(helper) {
  if (!helper?.path) return;
  await fs.promises.rm(helper.path, { force: true }).catch(() => {});
}

module.exports = {
  MAX_MEMORY_HELPER_BYTES,
  buildVerifiedMemoryHelperCommand,
  materializeMemoryHelper,
  removeMaterializedMemoryHelper,
  sha256Bytes
};
