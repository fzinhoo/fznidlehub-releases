'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const {
  createLicensePayload,
  createLicenseToken,
  deriveMachineCode
} = require('../src/main/license-service');

function parseArgs(argv) {
  const args = {};
  for (let index = 0; index < argv.length; index += 1) {
    const item = argv[index];
    if (!item.startsWith('--')) throw new Error(`Argumento não reconhecido: ${item}`);
    const key = item.slice(2);
    if (key === 'help' || key === 'lifetime') {
      args[key] = true;
      continue;
    }
    const value = argv[index + 1];
    if (!value || value.startsWith('--')) throw new Error(`Falta o valor de --${key}.`);
    args[key] = value;
    index += 1;
  }
  return args;
}

function usage() {
  console.log(`
Gerador privado de licenças do fzN Idle Hub

Uso:
  node scripts/generate-license.js --customer "Cliente" --days 365 --machine FZN-....
  node scripts/generate-license.js --customer "Cliente" --expires 2027-12-31 --machine FZN-....
  node scripts/generate-license.js --customer "Cliente" --lifetime --machine FZN-....

Opções:
  --customer <nome>       Titular da licença (obrigatório)
  --days <1..36500>       Quantidade de dias de validade
  --expires <data/ISO>    Data final; YYYY-MM-DD vale até o fim do dia UTC
  --lifetime              Licença sem vencimento
  --machine <código>      Vincula ao código exibido pelo Hub; use "current" nesta máquina
  --output <arquivo>      Caminho do .fznlicense gerado
  --private-key <arquivo> Chave privada Ed25519 fora do repositório
`);
}

function expirationFromArgs(args, issuedAt) {
  const choices = [args.days !== undefined, args.expires !== undefined, args.lifetime === true]
    .filter(Boolean).length;
  if (choices !== 1) {
    throw new Error('Escolha exatamente uma validade: --days, --expires ou --lifetime.');
  }
  if (args.lifetime) return null;
  if (args.days !== undefined) {
    const days = Number(args.days);
    if (!Number.isSafeInteger(days) || days < 1 || days > 36500) {
      throw new Error('--days deve ser um número inteiro entre 1 e 36500.');
    }
    return new Date(Date.parse(issuedAt) + days * 24 * 60 * 60 * 1000).toISOString();
  }

  const raw = String(args.expires);
  const normalized = /^\d{4}-\d{2}-\d{2}$/.test(raw)
    ? `${raw}T23:59:59.999Z`
    : raw;
  const timestamp = Date.parse(normalized);
  if (!Number.isFinite(timestamp)) throw new Error('--expires contém uma data inválida.');
  const expiresAt = new Date(timestamp).toISOString();
  if (timestamp <= Date.parse(issuedAt)) {
    throw new Error('A data de expiração deve estar no futuro.');
  }
  return expiresAt;
}

function safeFilePart(value) {
  return String(value)
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Za-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48) || 'cliente';
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    usage();
    return;
  }
  const customer = String(args.customer || '').trim();
  if (!customer) throw new Error('--customer é obrigatório.');

  const issuedAt = new Date().toISOString();
  const expiresAt = expirationFromArgs(args, issuedAt);
  const machineCode = String(args.machine || '').toLowerCase() === 'current'
    ? deriveMachineCode()
    : args.machine || null;
  const payload = createLicensePayload({
    customer,
    issuedAt,
    expiresAt,
    machineCode
  });
  const privateKeyPath = path.resolve(
    args['private-key'] || path.join(
      os.homedir(),
      '.fzn-idle-hub',
      'licensing',
      'license-private.pem'
    )
  );
  if (!fs.existsSync(privateKeyPath)) {
    throw new Error(
      `Chave privada não encontrada em ${privateKeyPath}. ` +
      'Execute npm run license:keys no repositório privado.'
    );
  }

  const token = createLicenseToken(payload, fs.readFileSync(privateKeyPath));
  const outputPath = path.resolve(
    args.output || path.join(
      process.cwd(),
      'licenses',
      `fzN-License-${safeFilePart(customer)}-${payload.licenseId.slice(0, 8)}.fznlicense`
    )
  );
  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  fs.writeFileSync(outputPath, `${token}\n`, { encoding: 'utf8', flag: 'wx', mode: 0o600 });

  console.log(`Licença gerada: ${outputPath}`);
  console.log(`ID: ${payload.licenseId}`);
  console.log(`Titular: ${payload.customer}`);
  console.log(`Validade: ${payload.expiresAt || 'vitalícia'}`);
  console.log(`Máquina: ${payload.machineCode || 'não vinculada (transferível)'}`);
}

try {
  main();
} catch (error) {
  console.error(`Erro: ${error.message}`);
  process.exitCode = 1;
}
