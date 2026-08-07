'use strict';

const { execFile } = require('child_process');

const BROKER_TIMEOUT_MS = 15_000;
const POWERSHELL_ARGUMENT_NAME = /^[A-Za-z][A-Za-z0-9]*$/;

function powerShellLiteral(value) {
  return `'${String(value).replace(/'/g, "''")}'`;
}

function powerShellEncodedCommand(source) {
  return Buffer.from(String(source), 'utf16le').toString('base64');
}

function buildPowerShellScriptCommandLine(scriptPath, namedArguments = {}) {
  const parameters = [];
  for (const [name, value] of Object.entries(namedArguments)) {
    if (!POWERSHELL_ARGUMENT_NAME.test(name)) {
      throw new TypeError(`Nome de parâmetro PowerShell inválido: ${name}`);
    }
    parameters.push(`-${name}`, powerShellLiteral(value));
  }

  const invocation = [
    `& ${powerShellLiteral(scriptPath)}`,
    ...parameters,
    '; exit $LASTEXITCODE'
  ].join(' ');
  const encoded = powerShellEncodedCommand(invocation);
  return [
    'powershell.exe',
    '-NoLogo',
    '-NoProfile',
    '-NonInteractive',
    '-WindowStyle Hidden',
    '-ExecutionPolicy Bypass',
    `-EncodedCommand ${encoded}`
  ].join(' ');
}

function buildOutsideJobBrokerCommand(commandLine) {
  return [
    '$created = Invoke-CimMethod -ClassName Win32_Process -MethodName Create ' +
      `-Arguments @{ CommandLine = ${powerShellLiteral(commandLine)} }`,
    "if ($created.ReturnValue -ne 0) { throw ('Win32_Process.Create falhou com o código ' + $created.ReturnValue + '.') }",
    'Write-Output $created.ProcessId'
  ].join('; ');
}

function execFilePromise(file, args, options) {
  return new Promise((resolve, reject) => {
    execFile(file, args, options, (error, stdout, stderr) => {
      if (error) {
        error.stdout = stdout;
        error.stderr = stderr;
        reject(error);
        return;
      }
      resolve({ stdout, stderr });
    });
  });
}

async function launchPowerShellScriptOutsideJob(
  scriptPath,
  namedArguments,
  { timeout = BROKER_TIMEOUT_MS } = {}
) {
  if (process.platform !== 'win32') {
    throw new Error('O inicializador externo está disponível somente no Windows.');
  }

  const commandLine = buildPowerShellScriptCommandLine(scriptPath, namedArguments);
  const broker = buildOutsideJobBrokerCommand(commandLine);
  const { stdout } = await execFilePromise(
    'powershell.exe',
    [
      '-NoLogo',
      '-NoProfile',
      '-NonInteractive',
      '-EncodedCommand',
      powerShellEncodedCommand(broker)
    ],
    {
      windowsHide: true,
      timeout,
      maxBuffer: 64 * 1024,
      encoding: 'utf8'
    }
  );
  const createdProcessId = Number(String(stdout).trim().split(/\s+/).at(-1));
  if (!Number.isSafeInteger(createdProcessId) || createdProcessId <= 0) {
    throw new Error('O Windows não confirmou o processo do atualizador.');
  }
  return createdProcessId;
}

module.exports = {
  BROKER_TIMEOUT_MS,
  buildOutsideJobBrokerCommand,
  buildPowerShellScriptCommandLine,
  launchPowerShellScriptOutsideJob,
  powerShellEncodedCommand,
  powerShellLiteral
};
