'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const {
  createHash,
  createPrivateKey,
  createPublicKey,
  randomUUID,
  sign,
  verify
} = require('crypto');
const { execFileSync } = require('child_process');

const LICENSE_PREFIX = 'FZN1';
const LICENSE_PRODUCT = 'fzn-idle-hub';
const LICENSE_SCHEMA_VERSION = 1;
const MAX_LICENSE_BYTES = 32 * 1024;
const CLOCK_SKEW_MS = 5 * 60 * 1000;

class LicenseError extends Error {
  constructor(code, message, cause) {
    super(message, cause ? { cause } : undefined);
    this.name = 'LicenseError';
    this.code = code;
  }
}

function licenseError(code, message, cause) {
  return new LicenseError(code, message, cause);
}

function encodeBase64Url(value) {
  return Buffer.from(value).toString('base64url');
}

function decodeBase64Url(value, label) {
  if (typeof value !== 'string' || !/^[A-Za-z0-9_-]+$/.test(value)) {
    throw licenseError('LICENSE_MALFORMED', `${label} da licença é inválido.`);
  }
  try {
    return Buffer.from(value, 'base64url');
  } catch (error) {
    throw licenseError('LICENSE_MALFORMED', `${label} da licença é inválido.`, error);
  }
}

function normalizeIsoDate(value, field, { nullable = false } = {}) {
  if (nullable && (value === null || value === undefined || value === '')) {
    return null;
  }
  if (typeof value !== 'string' || value.length > 40) {
    throw licenseError('LICENSE_MALFORMED', `O campo ${field} é inválido.`);
  }
  const timestamp = Date.parse(value);
  if (!Number.isFinite(timestamp) || new Date(timestamp).toISOString() !== value) {
    throw licenseError('LICENSE_MALFORMED', `O campo ${field} é inválido.`);
  }
  return value;
}

function normalizeMachineCode(value, { nullable = true } = {}) {
  if (nullable && (value === null || value === undefined || value === '')) {
    return null;
  }
  const normalized = String(value || '').trim().toUpperCase();
  if (!/^FZN(?:-[A-F0-9]{4}){6}$/.test(normalized)) {
    throw licenseError('LICENSE_MALFORMED', 'O código da máquina é inválido.');
  }
  return normalized;
}

function normalizeLicensePayload(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw licenseError('LICENSE_MALFORMED', 'Os dados da licença são inválidos.');
  }
  if (value.schemaVersion !== LICENSE_SCHEMA_VERSION) {
    throw licenseError('LICENSE_SCHEMA_UNSUPPORTED', 'Esta versão do formato de licença não é aceita.');
  }
  if (value.product !== LICENSE_PRODUCT) {
    throw licenseError('LICENSE_PRODUCT_MISMATCH', 'A licença não pertence ao fzN Idle Hub.');
  }

  const licenseId = typeof value.licenseId === 'string'
    ? value.licenseId.trim()
    : '';
  if (!/^[A-Za-z0-9][A-Za-z0-9-]{7,63}$/.test(licenseId)) {
    throw licenseError('LICENSE_MALFORMED', 'O identificador da licença é inválido.');
  }

  const customer = typeof value.customer === 'string'
    ? value.customer.trim()
    : '';
  if (!customer || customer.length > 120 || /[\u0000-\u001f\u007f]/.test(customer)) {
    throw licenseError('LICENSE_MALFORMED', 'O titular da licença é inválido.');
  }

  const issuedAt = normalizeIsoDate(value.issuedAt, 'issuedAt');
  const expiresAt = normalizeIsoDate(value.expiresAt, 'expiresAt', { nullable: true });
  const machineCode = normalizeMachineCode(value.machineCode);

  if (expiresAt && Date.parse(expiresAt) <= Date.parse(issuedAt)) {
    throw licenseError('LICENSE_MALFORMED', 'A validade da licença termina antes da emissão.');
  }

  return Object.freeze({
    schemaVersion: LICENSE_SCHEMA_VERSION,
    product: LICENSE_PRODUCT,
    licenseId,
    customer,
    issuedAt,
    expiresAt,
    machineCode
  });
}

function canonicalLicenseBytes(payload) {
  const normalized = normalizeLicensePayload(payload);
  return Buffer.from(JSON.stringify(normalized), 'utf8');
}

function createLicensePayload({
  customer,
  expiresAt = null,
  machineCode = null,
  issuedAt = new Date().toISOString(),
  licenseId = randomUUID()
}) {
  return normalizeLicensePayload({
    schemaVersion: LICENSE_SCHEMA_VERSION,
    product: LICENSE_PRODUCT,
    licenseId,
    customer,
    issuedAt,
    expiresAt,
    machineCode
  });
}

function createLicenseToken(payload, privateKeyPem) {
  let privateKey;
  try {
    privateKey = createPrivateKey(privateKeyPem);
  } catch (error) {
    throw licenseError('LICENSE_PRIVATE_KEY_INVALID', 'A chave privada de licenciamento é inválida.', error);
  }
  if (privateKey.asymmetricKeyType !== 'ed25519') {
    throw licenseError('LICENSE_PRIVATE_KEY_INVALID', 'A chave privada de licenciamento não é Ed25519.');
  }

  const payloadBytes = canonicalLicenseBytes(payload);
  const signature = sign(null, payloadBytes, privateKey);
  return `${LICENSE_PREFIX}.${encodeBase64Url(payloadBytes)}.${encodeBase64Url(signature)}`;
}

function parseLicenseToken(rawToken) {
  if (typeof rawToken !== 'string') {
    throw licenseError('LICENSE_MALFORMED', 'Informe uma licença válida.');
  }
  const token = rawToken.trim();
  if (!token || Buffer.byteLength(token, 'utf8') > MAX_LICENSE_BYTES) {
    throw licenseError('LICENSE_MALFORMED', 'Informe uma licença válida.');
  }

  const parts = token.split('.');
  if (parts.length !== 3 || parts[0] !== LICENSE_PREFIX) {
    throw licenseError('LICENSE_MALFORMED', 'O formato da licença não é reconhecido.');
  }
  const payloadBytes = decodeBase64Url(parts[1], 'Conteúdo');
  const signature = decodeBase64Url(parts[2], 'Assinatura');
  if (signature.length !== 64 || payloadBytes.length === 0 || payloadBytes.length > MAX_LICENSE_BYTES) {
    throw licenseError('LICENSE_MALFORMED', 'O formato da licença não é reconhecido.');
  }

  let parsed;
  try {
    parsed = JSON.parse(payloadBytes.toString('utf8'));
  } catch (error) {
    throw licenseError('LICENSE_MALFORMED', 'O conteúdo da licença não contém JSON válido.', error);
  }

  return {
    token,
    payload: normalizeLicensePayload(parsed),
    payloadBytes,
    signature
  };
}

function verifyLicenseToken(rawToken, publicKeyPem, {
  machineCode,
  now = Date.now()
} = {}) {
  const parsed = parseLicenseToken(rawToken);
  let publicKey;
  try {
    publicKey = createPublicKey(publicKeyPem);
  } catch (error) {
    throw licenseError('LICENSE_PUBLIC_KEY_INVALID', 'A chave pública de licenciamento é inválida.', error);
  }
  if (publicKey.asymmetricKeyType !== 'ed25519') {
    throw licenseError('LICENSE_PUBLIC_KEY_INVALID', 'A chave pública de licenciamento não é Ed25519.');
  }
  if (!verify(null, parsed.payloadBytes, publicKey, parsed.signature)) {
    throw licenseError('LICENSE_SIGNATURE_INVALID', 'A assinatura da licença não confere.');
  }

  const nowValue = Number(now);
  if (!Number.isFinite(nowValue)) {
    throw licenseError('LICENSE_CLOCK_INVALID', 'O relógio do sistema é inválido.');
  }
  if (Date.parse(parsed.payload.issuedAt) > nowValue + CLOCK_SKEW_MS) {
    throw licenseError('LICENSE_NOT_YET_VALID', 'A licença ainda não é válida. Verifique a data e hora do computador.');
  }
  if (parsed.payload.expiresAt && nowValue >= Date.parse(parsed.payload.expiresAt)) {
    throw licenseError('LICENSE_EXPIRED', 'Esta licença expirou. Solicite uma renovação.');
  }

  const localMachineCode = normalizeMachineCode(machineCode, { nullable: false });
  if (
    parsed.payload.machineCode &&
    parsed.payload.machineCode !== localMachineCode
  ) {
    throw licenseError('LICENSE_MACHINE_MISMATCH', 'Esta licença pertence a outro computador.');
  }

  return Object.freeze({
    ...parsed.payload,
    boundToMachine: Boolean(parsed.payload.machineCode)
  });
}

function windowsMachineIdentity() {
  if (process.platform !== 'win32') return '';
  try {
    const systemRoot = process.env.SystemRoot || 'C:\\Windows';
    const regExe = path.join(systemRoot, 'System32', 'reg.exe');
    const output = execFileSync(
      regExe,
      ['query', 'HKLM\\SOFTWARE\\Microsoft\\Cryptography', '/v', 'MachineGuid', '/reg:64'],
      { encoding: 'utf8', windowsHide: true, timeout: 3000 }
    );
    const match = output.match(/MachineGuid\s+REG_SZ\s+([^\r\n]+)/i);
    return match?.[1]?.trim() || '';
  } catch {
    return '';
  }
}

function platformMachineIdentity() {
  const windowsIdentity = windowsMachineIdentity();
  if (windowsIdentity) return `windows:${windowsIdentity}`;

  for (const file of ['/etc/machine-id', '/var/lib/dbus/machine-id']) {
    try {
      const value = fs.readFileSync(file, 'utf8').trim();
      if (value) return `${process.platform}:${value}`;
    } catch {}
  }
  return `${process.platform}:${os.hostname()}`;
}

function deriveMachineCode(identity = platformMachineIdentity()) {
  const digest = createHash('sha256')
    .update(`${LICENSE_PRODUCT}:machine:v1\0${String(identity).trim().toLowerCase()}`)
    .digest('hex')
    .slice(0, 24)
    .toUpperCase();
  return `FZN-${digest.match(/.{4}/g).join('-')}`;
}

function statusFromError(error, machineCode) {
  const normalized = error instanceof LicenseError
    ? error
    : licenseError('LICENSE_INVALID', 'A licença salva não pôde ser validada.', error);
  return Object.freeze({
    valid: false,
    status: normalized.code === 'LICENSE_EXPIRED' ? 'expired' : 'invalid',
    errorCode: normalized.code,
    message: normalized.message,
    machineCode,
    licenseId: null,
    customer: null,
    issuedAt: null,
    expiresAt: null,
    boundToMachine: false
  });
}

class LicenseService {
  constructor({ app, publicKeyPath, now = () => Date.now(), machineIdentity }) {
    this.app = app;
    this.publicKeyPath = publicKeyPath;
    this.now = now;
    this.machineCode = deriveMachineCode(machineIdentity);
    this.licenseFile = path.join(app.getPath('userData'), 'license-v1.json');
    this.publicKeyPem = null;
    this.token = null;
    this.status = null;
  }

  initialize() {
    this.publicKeyPem = fs.readFileSync(this.publicKeyPath);
    try {
      const stored = JSON.parse(fs.readFileSync(this.licenseFile, 'utf8'));
      this.token = typeof stored?.license === 'string' ? stored.license.trim() : null;
    } catch {
      this.token = null;
    }
    return this.refresh();
  }

  refresh() {
    if (!this.token) {
      this.status = Object.freeze({
        valid: false,
        status: 'missing',
        errorCode: 'LICENSE_REQUIRED',
        message: 'Ative uma licença para usar o fzN Idle Hub.',
        machineCode: this.machineCode,
        licenseId: null,
        customer: null,
        issuedAt: null,
        expiresAt: null,
        boundToMachine: false
      });
      return this.status;
    }

    try {
      const payload = verifyLicenseToken(this.token, this.publicKeyPem, {
        machineCode: this.machineCode,
        now: this.now()
      });
      this.status = Object.freeze({
        valid: true,
        status: 'valid',
        errorCode: null,
        message: payload.expiresAt
          ? 'Licença ativa e verificada.'
          : 'Licença vitalícia ativa e verificada.',
        machineCode: this.machineCode,
        licenseId: payload.licenseId,
        customer: payload.customer,
        issuedAt: payload.issuedAt,
        expiresAt: payload.expiresAt,
        boundToMachine: payload.boundToMachine
      });
    } catch (error) {
      this.status = statusFromError(error, this.machineCode);
    }
    return this.status;
  }

  getStatus() {
    return this.refresh();
  }

  isValid() {
    return this.getStatus().valid;
  }

  activate(rawToken) {
    const token = String(rawToken || '').trim();
    const payload = verifyLicenseToken(token, this.publicKeyPem, {
      machineCode: this.machineCode,
      now: this.now()
    });
    fs.mkdirSync(path.dirname(this.licenseFile), { recursive: true });
    const temporary = `${this.licenseFile}.tmp`;
    fs.writeFileSync(
      temporary,
      JSON.stringify({ schemaVersion: 1, license: token }, null, 2),
      { encoding: 'utf8', flag: 'w', mode: 0o600 }
    );
    fs.renameSync(temporary, this.licenseFile);
    this.token = token;
    this.refresh();
    return { ...this.status, licenseId: payload.licenseId };
  }
}

module.exports = {
  LICENSE_PREFIX,
  LICENSE_PRODUCT,
  LICENSE_SCHEMA_VERSION,
  LicenseError,
  LicenseService,
  canonicalLicenseBytes,
  createLicensePayload,
  createLicenseToken,
  deriveMachineCode,
  normalizeLicensePayload,
  parseLicenseToken,
  verifyLicenseToken
};
