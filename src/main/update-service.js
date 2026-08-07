'use strict';

const fs = require('fs');
// Electron virtualiza caminhos terminados em .asar. O atualizador precisa ler o
// arquivo externo como bytes comuns para conferir seu SHA-256 antes da instalação.
const externalFs = process.versions?.electron ? require('original-fs') : fs;
const path = require('path');
const {
  createHash,
  createPublicKey,
  timingSafeEqual,
  verify
} = require('crypto');
const { inflateRaw } = require('zlib');
const {
  launchPowerShellScriptOutsideJob
} = require('./windows-process-launcher');

const RELEASE_REPOSITORY = 'fzinhoo/fznidlehub-releases';
const RELEASE_BASE_URL =
  `https://github.com/${RELEASE_REPOSITORY}/releases/latest/download`;
const MANIFEST_URL = `${RELEASE_BASE_URL}/update-manifest.json`;
const SIGNATURE_URL = `${RELEASE_BASE_URL}/update-manifest.json.sig`;
const LATEST_RELEASE_API_URL =
  `https://api.github.com/repos/${RELEASE_REPOSITORY}/releases/latest`;
const UPDATE_CHECK_INTERVAL_MS = 6 * 60 * 60 * 1000;
const UPDATE_STARTUP_DELAY_MS = 15 * 1000;
const MAX_MANIFEST_BYTES = 512 * 1024;
const MAX_SIGNATURE_BYTES = 4096;
const MAX_PACKAGE_BYTES = 1024 * 1024 * 1024;

class UpdateError extends Error {
  constructor(code, message, cause) {
    super(message, cause ? { cause } : undefined);
    this.name = 'UpdateError';
    this.code = code;
  }
}

function updateError(code, message, cause) {
  return new UpdateError(code, message, cause);
}

function parseVersion(value) {
  if (typeof value !== 'string' || !/^\d+\.\d+\.\d+$/.test(value)) {
    throw updateError('MANIFEST_INVALID', 'O manifesto contém uma versão inválida.');
  }

  const parts = value.split('.').map(Number);
  if (parts.some((part) => !Number.isSafeInteger(part) || part < 0)) {
    throw updateError('MANIFEST_INVALID', 'O manifesto contém uma versão inválida.');
  }
  return parts;
}

function compareVersions(left, right) {
  const leftParts = parseVersion(left);
  const rightParts = parseVersion(right);
  for (let index = 0; index < 3; index++) {
    if (leftParts[index] !== rightParts[index]) {
      return leftParts[index] > rightParts[index] ? 1 : -1;
    }
  }
  return 0;
}

function validSha256(value) {
  return typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
}

function positiveSafeSize(value, maximum = MAX_PACKAGE_BYTES) {
  return Number.isSafeInteger(value) && value > 0 && value <= maximum;
}

function expectedPackageName(version) {
  return `fzN-Idle-Hub-v${version}-app.asar.zip`;
}

function validateManifest(value, installedVersion) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw updateError('MANIFEST_INVALID', 'O manifesto de atualização é inválido.');
  }
  if (value.schemaVersion !== 1) {
    throw updateError('MANIFEST_INVALID', 'A versão do formato do manifesto não é aceita.');
  }

  parseVersion(installedVersion);
  parseVersion(value.version);
  const comparison = compareVersions(value.version, installedVersion);
  if (comparison < 0) {
    throw updateError('DOWNGRADE_REJECTED', 'Uma atualização com versão inferior foi rejeitada.');
  }

  const artifact = value.package;
  if (!artifact || typeof artifact !== 'object' || Array.isArray(artifact)) {
    throw updateError('MANIFEST_INVALID', 'O pacote descrito no manifesto é inválido.');
  }
  if (artifact.file !== expectedPackageName(value.version)) {
    throw updateError('MANIFEST_INVALID', 'O nome do pacote de atualização não é permitido.');
  }
  if (!positiveSafeSize(artifact.size) || !validSha256(artifact.sha256)) {
    throw updateError('MANIFEST_INVALID', 'O tamanho ou SHA-256 do pacote é inválido.');
  }

  const asar = artifact.asar;
  if (!asar || typeof asar !== 'object' || Array.isArray(asar)) {
    throw updateError('MANIFEST_INVALID', 'Os dados do app.asar são inválidos.');
  }
  if (
    asar.file !== 'app.asar' ||
    !positiveSafeSize(asar.size) ||
    !validSha256(asar.sha256)
  ) {
    throw updateError('MANIFEST_INVALID', 'O app.asar descrito no manifesto é inválido.');
  }
  if (
    value.releaseNotes !== undefined &&
    (typeof value.releaseNotes !== 'string' || value.releaseNotes.length > 16_000)
  ) {
    throw updateError('MANIFEST_INVALID', 'As notas do manifesto são inválidas.');
  }

  return Object.freeze({
    schemaVersion: 1,
    version: value.version,
    publishedAt: typeof value.publishedAt === 'string' ? value.publishedAt : '',
    releaseNotes: value.releaseNotes || '',
    upToDate: comparison === 0,
    package: Object.freeze({
      file: artifact.file,
      size: artifact.size,
      sha256: artifact.sha256,
      asar: Object.freeze({
        file: 'app.asar',
        size: asar.size,
        sha256: asar.sha256
      })
    })
  });
}

function decodeSignature(value) {
  const text = Buffer.from(value).toString('ascii').trim();
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(text) || text.length % 4 !== 0) {
    throw updateError('SIGNATURE_INVALID', 'A assinatura do manifesto é inválida.');
  }
  const signature = Buffer.from(text, 'base64');
  if (signature.length !== 64) {
    throw updateError('SIGNATURE_INVALID', 'A assinatura do manifesto é inválida.');
  }
  return signature;
}

function verifyManifestSignature(manifestBytes, signatureBytes, publicKeyPem) {
  let publicKey;
  try {
    publicKey = createPublicKey(publicKeyPem);
  } catch (error) {
    throw updateError('PUBLIC_KEY_INVALID', 'A chave pública incorporada é inválida.', error);
  }
  if (publicKey.asymmetricKeyType !== 'ed25519') {
    throw updateError('PUBLIC_KEY_INVALID', 'A chave pública incorporada não é Ed25519.');
  }

  const signature = decodeSignature(signatureBytes);
  if (!verify(null, Buffer.from(manifestBytes), publicKey, signature)) {
    throw updateError('SIGNATURE_INVALID', 'A assinatura do manifesto não confere.');
  }
  return true;
}

function safeEqualHex(left, right) {
  if (!validSha256(left) || !validSha256(right)) return false;
  return timingSafeEqual(Buffer.from(left, 'hex'), Buffer.from(right, 'hex'));
}

function isAllowedReleaseUrl(value) {
  try {
    const url = new URL(value);
    const hostname = url.hostname.toLowerCase();
    return url.protocol === 'https:' && (
      hostname === 'github.com' ||
      hostname === 'api.github.com' ||
      hostname === 'objects.githubusercontent.com' ||
      hostname === 'release-assets.githubusercontent.com' ||
      hostname.endsWith('.githubusercontent.com')
    );
  } catch {
    return false;
  }
}

function isAllowedResponseUrl(response, requestedUrl) {
  const reportedUrl = typeof response?.url === 'string'
    ? response.url.trim()
    : '';
  return isAllowedReleaseUrl(reportedUrl || requestedUrl);
}

async function readResponseBuffer(response, maximumBytes, requestedUrl) {
  if (!isAllowedResponseUrl(response, requestedUrl)) {
    throw updateError('NETWORK_ERROR', 'O servidor redirecionou para um endereço não permitido.');
  }
  if (!response?.ok) {
    if (response?.status === 404) {
      throw updateError('HTTP_NOT_FOUND', 'O arquivo de atualização não foi publicado.');
    }
    throw updateError(
      'NETWORK_ERROR',
      `O servidor de atualização respondeu com HTTP ${response?.status || 0}.`
    );
  }
  const declaredLength = Number(response.headers.get('content-length'));
  if (Number.isFinite(declaredLength) && declaredLength > maximumBytes) {
    throw updateError('NETWORK_ERROR', 'A resposta de atualização excede o limite permitido.');
  }

  const reader = response.body?.getReader();
  if (!reader) throw updateError('NETWORK_ERROR', 'A resposta de atualização veio vazia.');
  const chunks = [];
  let length = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    length += value.byteLength;
    if (length > maximumBytes) {
      await reader.cancel();
      throw updateError('NETWORK_ERROR', 'A resposta de atualização excede o limite permitido.');
    }
    chunks.push(Buffer.from(value));
  }
  return Buffer.concat(chunks, length);
}

async function latestReleaseExists(net) {
  let response;
  try {
    response = await net.fetch(LATEST_RELEASE_API_URL, {
      cache: 'no-store',
      redirect: 'follow',
      headers: { Accept: 'application/vnd.github+json' }
    });
  } catch (error) {
    throw updateError(
      'NETWORK_ERROR',
      'Não foi possível confirmar o estado das releases públicas.',
      error
    );
  }
  if (!isAllowedResponseUrl(response, LATEST_RELEASE_API_URL)) {
    throw updateError(
      'NETWORK_ERROR',
      'A consulta de releases foi redirecionada para um endereço não permitido.'
    );
  }
  if (response.status === 404) return false;
  if (!response.ok) {
    throw updateError(
      'NETWORK_ERROR',
      `A consulta de releases respondeu com HTTP ${response.status}.`
    );
  }
  return true;
}

async function fetchSmallFile(net, url, maximumBytes) {
  if (!isAllowedReleaseUrl(url)) {
    throw updateError('NETWORK_ERROR', 'O endereço de atualização não é permitido.');
  }
  let response;
  try {
    response = await net.fetch(url, {
      cache: 'no-store',
      redirect: 'follow'
    });
  } catch (error) {
    throw updateError('NETWORK_ERROR', 'Não foi possível acessar o servidor de atualização.', error);
  }
  return readResponseBuffer(response, maximumBytes, url);
}

async function sha256File(file) {
  const hash = createHash('sha256');
  let size = 0;
  for await (const chunk of externalFs.createReadStream(file)) {
    hash.update(chunk);
    size += chunk.length;
  }
  return { sha256: hash.digest('hex'), size };
}

async function downloadVerifiedFile(net, url, destination, expected, onProgress) {
  if (!isAllowedReleaseUrl(url)) {
    throw updateError('NETWORK_ERROR', 'O endereço do pacote não é permitido.');
  }
  await fs.promises.mkdir(path.dirname(destination), { recursive: true });
  const partial = `${destination}.partial`;
  await fs.promises.rm(partial, { force: true });

  let response;
  let descriptor;
  try {
    response = await net.fetch(url, { cache: 'no-store', redirect: 'follow' });
    if (!response.ok) {
      throw updateError('NETWORK_ERROR', `O download respondeu com HTTP ${response.status}.`);
    }
    if (!isAllowedResponseUrl(response, url)) {
      throw updateError('NETWORK_ERROR', 'O download foi redirecionado para um endereço não permitido.');
    }

    const contentLengthHeader = response.headers.get('content-length');
    const contentLength = Number(contentLengthHeader);
    if (
      contentLengthHeader !== null &&
      Number.isFinite(contentLength) &&
      contentLength !== expected.size
    ) {
      throw updateError('SIZE_MISMATCH', 'O tamanho informado pelo servidor não confere.');
    }
    const reader = response.body?.getReader();
    if (!reader) throw updateError('NETWORK_ERROR', 'O pacote de atualização veio vazio.');

    descriptor = await fs.promises.open(partial, 'wx', 0o600);
    const hash = createHash('sha256');
    let received = 0;
    let lastProgress = -1;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      const chunk = Buffer.from(value);
      received += chunk.length;
      if (received > expected.size) {
        await reader.cancel();
        throw updateError('SIZE_MISMATCH', 'O pacote recebido é maior que o manifesto.');
      }
      hash.update(chunk);
      await descriptor.write(chunk);
      const progress = Math.floor((received / expected.size) * 100);
      if (progress !== lastProgress) {
        lastProgress = progress;
        onProgress?.(progress, received, expected.size);
      }
    }
    await descriptor.sync();
    await descriptor.close();
    descriptor = null;

    if (received !== expected.size) {
      throw updateError('SIZE_MISMATCH', 'O tamanho do pacote baixado não confere.');
    }
    const actualSha256 = hash.digest('hex');
    if (!safeEqualHex(actualSha256, expected.sha256)) {
      throw updateError('CHECKSUM_INVALID', 'O SHA-256 do pacote baixado não confere.');
    }

    await fs.promises.rm(destination, { force: true });
    await fs.promises.rename(partial, destination);
    onProgress?.(100, received, expected.size);
    return destination;
  } catch (error) {
    await descriptor?.close().catch(() => {});
    await fs.promises.rm(partial, { force: true }).catch(() => {});
    if (error instanceof UpdateError) throw error;
    throw updateError('NETWORK_ERROR', 'O download da atualização falhou.', error);
  }
}

function findZipEndOfCentralDirectory(archiveBytes) {
  const minimumOffset = Math.max(0, archiveBytes.length - 65_557);
  for (let offset = archiveBytes.length - 22; offset >= minimumOffset; offset--) {
    if (archiveBytes.readUInt32LE(offset) !== 0x06054b50) continue;
    const commentLength = archiveBytes.readUInt16LE(offset + 20);
    if (offset + 22 + commentLength === archiveBytes.length) return offset;
  }
  throw updateError('PACKAGE_INVALID', 'O diretório central do pacote ZIP é inválido.');
}

function inflateRawLimited(compressed, maximumLength) {
  return new Promise((resolve, reject) => {
    inflateRaw(compressed, { maxOutputLength: maximumLength }, (error, output) => {
      if (error) reject(error);
      else resolve(output);
    });
  });
}

async function readSingleAppAsarArchive(archive, expectedAsar) {
  const stat = await fs.promises.stat(archive);
  if (!stat.isFile() || stat.size < 22 || stat.size > MAX_PACKAGE_BYTES) {
    throw updateError('PACKAGE_INVALID', 'O pacote ZIP possui tamanho inválido.');
  }
  const bytes = await fs.promises.readFile(archive);
  const eocdOffset = findZipEndOfCentralDirectory(bytes);
  const diskNumber = bytes.readUInt16LE(eocdOffset + 4);
  const centralDisk = bytes.readUInt16LE(eocdOffset + 6);
  const entriesOnDisk = bytes.readUInt16LE(eocdOffset + 8);
  const totalEntries = bytes.readUInt16LE(eocdOffset + 10);
  const centralSize = bytes.readUInt32LE(eocdOffset + 12);
  const centralOffset = bytes.readUInt32LE(eocdOffset + 16);

  if (
    diskNumber !== 0 ||
    centralDisk !== 0 ||
    entriesOnDisk !== 1 ||
    totalEntries !== 1 ||
    centralOffset === 0xffffffff ||
    centralSize === 0xffffffff ||
    centralOffset + centralSize !== eocdOffset ||
    centralOffset + 46 > bytes.length ||
    bytes.readUInt32LE(centralOffset) !== 0x02014b50
  ) {
    throw updateError('PACKAGE_INVALID', 'O pacote deve conter exatamente um arquivo não-ZIP64.');
  }

  const flags = bytes.readUInt16LE(centralOffset + 8);
  const method = bytes.readUInt16LE(centralOffset + 10);
  const compressedSize = bytes.readUInt32LE(centralOffset + 20);
  const uncompressedSize = bytes.readUInt32LE(centralOffset + 24);
  const nameLength = bytes.readUInt16LE(centralOffset + 28);
  const extraLength = bytes.readUInt16LE(centralOffset + 30);
  const commentLength = bytes.readUInt16LE(centralOffset + 32);
  const localOffset = bytes.readUInt32LE(centralOffset + 42);
  const centralEntryEnd = centralOffset + 46 + nameLength + extraLength + commentLength;
  const entryName = bytes
    .subarray(centralOffset + 46, centralOffset + 46 + nameLength)
    .toString('utf8')
    .replace(/\\/g, '/');

  if (
    centralEntryEnd !== eocdOffset ||
    entryName !== 'app.asar' ||
    (flags & 0x0001) !== 0 ||
    ![0, 8].includes(method) ||
    compressedSize === 0xffffffff ||
    uncompressedSize !== expectedAsar.size ||
    localOffset === 0xffffffff ||
    localOffset + 30 > centralOffset ||
    bytes.readUInt32LE(localOffset) !== 0x04034b50
  ) {
    throw updateError('PACKAGE_INVALID', 'O pacote não contém somente o app.asar esperado.');
  }

  const localFlags = bytes.readUInt16LE(localOffset + 6);
  const localMethod = bytes.readUInt16LE(localOffset + 8);
  const localNameLength = bytes.readUInt16LE(localOffset + 26);
  const localExtraLength = bytes.readUInt16LE(localOffset + 28);
  const localNameStart = localOffset + 30;
  const dataStart = localNameStart + localNameLength + localExtraLength;
  const dataEnd = dataStart + compressedSize;
  const localName = bytes
    .subarray(localNameStart, localNameStart + localNameLength)
    .toString('utf8')
    .replace(/\\/g, '/');

  if (
    localFlags !== flags ||
    localMethod !== method ||
    localName !== 'app.asar' ||
    dataStart > centralOffset ||
    dataEnd > centralOffset
  ) {
    throw updateError('PACKAGE_INVALID', 'A entrada local do pacote ZIP é inválida.');
  }

  const compressed = bytes.subarray(dataStart, dataEnd);
  const output = method === 0
    ? Buffer.from(compressed)
    : await inflateRawLimited(compressed, expectedAsar.size);
  if (output.length !== expectedAsar.size) {
    throw updateError('SIZE_MISMATCH', 'O tamanho interno do app.asar não confere.');
  }
  return output;
}

async function extractProtectedPackage(archive, destination, expectedAsar) {
  await externalFs.promises.rm(destination, {
    recursive: true,
    force: true,
    maxRetries: 10,
    retryDelay: 100
  });
  await externalFs.promises.mkdir(destination, { recursive: true });
  const asarPath = path.join(destination, 'app.asar');

  try {
    const asarBytes = await readSingleAppAsarArchive(archive, expectedAsar);
    await externalFs.promises.writeFile(asarPath, asarBytes, {
      flag: 'wx',
      mode: 0o600
    });
    const actual = await sha256File(asarPath);
    if (actual.size !== expectedAsar.size) {
      throw updateError('SIZE_MISMATCH', 'O tamanho interno do app.asar não confere.');
    }
    if (!safeEqualHex(actual.sha256, expectedAsar.sha256)) {
      throw updateError('CHECKSUM_INVALID', 'O SHA-256 interno do app.asar não confere.');
    }
    return asarPath;
  } catch (error) {
    await externalFs.promises.rm(destination, {
      recursive: true,
      force: true,
      maxRetries: 10,
      retryDelay: 100
    }).catch(() => {});
    if (error instanceof UpdateError) throw error;
    throw updateError('PACKAGE_INVALID', 'Não foi possível extrair o pacote protegido.', error);
  }
}

function publicStatus(state) {
  return {
    installedVersion: state.installedVersion,
    status: state.status,
    availableVersion: state.availableVersion,
    progress: state.progress,
    downloaded: state.downloaded,
    canInstall: state.canInstall,
    errorCode: state.errorCode,
    message: state.message,
    releaseNotes: state.releaseNotes,
    lastCheckedAt: state.lastCheckedAt
  };
}

function consumeInstallResult(resultPath) {
  let payload;
  try {
    const stat = fs.statSync(resultPath);
    if (!stat.isFile() || stat.size <= 0 || stat.size > 16 * 1024) return null;
    payload = JSON.parse(fs.readFileSync(resultPath, 'utf8').replace(/^\uFEFF/, ''));
  } catch {
    return null;
  } finally {
    try { fs.rmSync(resultPath, { force: true }); } catch {}
  }

  if (
    !payload ||
    typeof payload !== 'object' ||
    typeof payload.success !== 'boolean' ||
    typeof payload.message !== 'string' ||
    payload.message.length === 0 ||
    payload.message.length > 4_000
  ) {
    return null;
  }
  return {
    success: payload.success,
    message: payload.message,
    rolledBack: payload.rolledBack === true,
    timestamp: typeof payload.timestamp === 'string' ? payload.timestamp : ''
  };
}

class UpdateService {
  constructor({ app, net, currentVersion, publicKeyPath, helperSourcePath, onStatus }) {
    this.app = app;
    this.net = net;
    this.publicKeyPath = publicKeyPath;
    this.helperSourcePath = helperSourcePath;
    this.onStatus = onStatus;
    this.updateRoot = path.join(app.getPath('userData'), 'updates');
    const installResult = consumeInstallResult(
      path.join(this.updateRoot, 'last-install-result.json')
    );
    this.state = {
      installedVersion: currentVersion,
      status: installResult?.success ? 'up-to-date' : installResult ? 'error' : 'idle',
      availableVersion: null,
      progress: 0,
      downloaded: false,
      canInstall: process.platform === 'win32' && app.isPackaged,
      errorCode: installResult && !installResult.success ? 'INSTALL_FAILED' : null,
      message: installResult
        ? installResult.success
          ? 'A atualização foi instalada com sucesso.'
          : `A atualização não foi instalada: ${installResult.message}${
              installResult.rolledBack ? ' O backup anterior foi restaurado.' : ''
            }`
        : 'Nenhuma verificação realizada.',
      releaseNotes: '',
      lastCheckedAt: 0
    };
    this.manifest = null;
    this.packagePath = null;
    this.stagedAsarPath = null;
    this.startupTimer = null;
    this.intervalTimer = null;
    this.activeOperation = null;
  }

  getStatus() {
    return publicStatus(this.state);
  }

  emit(patch) {
    Object.assign(this.state, patch);
    this.onStatus?.(this.getStatus());
    return this.getStatus();
  }

  start() {
    if (this.startupTimer || this.intervalTimer) return;
    this.startupTimer = setTimeout(() => {
      this.startupTimer = null;
      void this.check(false)
        .catch(() => {})
        .finally(() => this.scheduleNextCheck());
    }, UPDATE_STARTUP_DELAY_MS);
    this.startupTimer.unref?.();
  }

  scheduleNextCheck() {
    if (this.intervalTimer) clearTimeout(this.intervalTimer);
    this.intervalTimer = setTimeout(() => {
      this.intervalTimer = null;
      void this.check(false)
        .catch(() => {})
        .finally(() => this.scheduleNextCheck());
    }, UPDATE_CHECK_INTERVAL_MS);
    this.intervalTimer.unref?.();
  }

  stop() {
    if (this.startupTimer) clearTimeout(this.startupTimer);
    if (this.intervalTimer) clearTimeout(this.intervalTimer);
    this.startupTimer = null;
    this.intervalTimer = null;
  }

  async check(manual = true) {
    if (this.activeOperation) return this.activeOperation;
    this.activeOperation = this.checkInternal(manual).finally(() => {
      this.activeOperation = null;
    });
    return this.activeOperation;
  }

  async checkInternal(manual) {
    this.emit({
      status: 'checking',
      errorCode: null,
      message: manual ? 'Verificando atualizações...' : 'Verificação automática em andamento.'
    });
    try {
      let manifestBytes;
      try {
        manifestBytes = await fetchSmallFile(
          this.net,
          MANIFEST_URL,
          MAX_MANIFEST_BYTES
        );
      } catch (error) {
        if (!(error instanceof UpdateError) || error.code !== 'HTTP_NOT_FOUND') {
          throw error;
        }
        if (await latestReleaseExists(this.net)) {
          throw updateError(
            'UPDATE_FEED_MISCONFIGURED',
            'Existe uma release pública, mas ela não contém update-manifest.json.'
          );
        }

        this.manifest = null;
        return this.emit({
          status: 'unpublished',
          availableVersion: null,
          progress: 0,
          downloaded: false,
          errorCode: null,
          message: 'Nenhuma atualização foi publicada ainda. Esta instalação continua utilizável.',
          releaseNotes: '',
          lastCheckedAt: Date.now()
        });
      }

      const [signatureBytes, publicKeyPem] = await Promise.all([
        fetchSmallFile(this.net, SIGNATURE_URL, MAX_SIGNATURE_BYTES),
        fs.promises.readFile(this.publicKeyPath)
      ]);
      verifyManifestSignature(manifestBytes, signatureBytes, publicKeyPem);

      let parsed;
      try {
        parsed = JSON.parse(manifestBytes.toString('utf8').replace(/^\uFEFF/, ''));
      } catch (error) {
        throw updateError('MANIFEST_INVALID', 'O manifesto assinado não contém JSON válido.', error);
      }
      const manifest = validateManifest(parsed, this.state.installedVersion);
      this.manifest = manifest.upToDate ? null : manifest;
      return this.emit({
        status: manifest.upToDate ? 'up-to-date' : 'available',
        availableVersion: manifest.version,
        progress: 0,
        downloaded: false,
        errorCode: null,
        message: manifest.upToDate
          ? 'Você já está usando a versão mais recente.'
          : `Versão ${manifest.version} disponível.`,
        releaseNotes: manifest.releaseNotes,
        lastCheckedAt: Date.now()
      });
    } catch (error) {
      const normalized = error instanceof UpdateError
        ? error
        : updateError('UPDATE_CHECK_FAILED', 'A verificação de atualização falhou.', error);
      const effective = normalized.code === 'HTTP_NOT_FOUND'
        ? updateError(
            'UPDATE_FEED_MISCONFIGURED',
            'A release pública não contém a assinatura update-manifest.json.sig.'
          )
        : normalized;
      this.manifest = null;
      this.emit({
        status: 'error',
        errorCode: effective.code,
        message: effective.message,
        lastCheckedAt: Date.now()
      });
      throw effective;
    }
  }

  async download() {
    if (this.activeOperation) return this.activeOperation;
    if (!this.manifest) {
      throw updateError('UPDATE_NOT_AVAILABLE', 'Verifique as atualizações antes de baixar.');
    }
    this.activeOperation = this.downloadInternal().finally(() => {
      this.activeOperation = null;
    });
    return this.activeOperation;
  }

  async downloadInternal() {
    const manifest = this.manifest;
    const versionRoot = path.join(this.updateRoot, `v${manifest.version}`);
    const packagePath = path.join(versionRoot, manifest.package.file);
    const stagePath = path.join(versionRoot, 'staged');
    const packageUrl = `${RELEASE_BASE_URL}/${encodeURIComponent(manifest.package.file)}`;
    this.emit({
      status: 'downloading',
      progress: 0,
      downloaded: false,
      errorCode: null,
      message: 'Baixando pacote protegido...'
    });

    try {
      await downloadVerifiedFile(
        this.net,
        packageUrl,
        packagePath,
        manifest.package,
        (progress) => this.emit({
          progress,
          message: `Baixando atualização... ${progress}%`
        })
      );
      const stagedAsarPath = await extractProtectedPackage(
        packagePath,
        stagePath,
        manifest.package.asar
      );
      this.packagePath = packagePath;
      this.stagedAsarPath = stagedAsarPath;
      return this.emit({
        status: 'ready',
        progress: 100,
        downloaded: true,
        errorCode: null,
        message: 'Pacote verificado e pronto para instalar.'
      });
    } catch (error) {
      const normalized = error instanceof UpdateError
        ? error
        : updateError('DOWNLOAD_FAILED', 'Não foi possível preparar a atualização.', error);
      this.packagePath = null;
      this.stagedAsarPath = null;
      this.emit({
        status: 'error',
        downloaded: false,
        errorCode: normalized.code,
        message: normalized.message
      });
      throw normalized;
    }
  }

  verifyInstallPaths() {
    if (!this.state.canInstall) {
      throw updateError(
        'INSTALL_UNAVAILABLE',
        'A instalação automática está disponível somente no pacote portátil do Windows.'
      );
    }
    if (!this.manifest || !this.stagedAsarPath || this.state.status !== 'ready') {
      throw updateError('UPDATE_NOT_READY', 'Baixe e valide a atualização antes de instalar.');
    }

    const resourcesPath = path.resolve(process.resourcesPath);
    const targetPath = path.resolve(resourcesPath, 'app.asar');
    if (path.dirname(targetPath) !== resourcesPath || path.basename(targetPath) !== 'app.asar') {
      throw updateError('INSTALL_PATH_INVALID', 'O caminho do app.asar instalado é inválido.');
    }
    const targetStat = (() => {
      try { return externalFs.statSync(targetPath); } catch { return null; }
    })();
    if (!targetStat?.isFile()) {
      throw updateError('INSTALL_PATH_INVALID', 'O app.asar instalado não foi encontrado.');
    }

    const stageRoot = path.resolve(this.updateRoot);
    const stagedAsarPath = path.resolve(this.stagedAsarPath);
    if (!stagedAsarPath.startsWith(`${stageRoot}${path.sep}`)) {
      throw updateError('INSTALL_PATH_INVALID', 'O pacote preparado está fora da pasta permitida.');
    }

    const probe = path.join(resourcesPath, `.fzn-update-write-test-${process.pid}`);
    try {
      const descriptor = fs.openSync(probe, 'wx', 0o600);
      fs.closeSync(descriptor);
      fs.rmSync(probe, { force: true });
    } catch (error) {
      try { fs.rmSync(probe, { force: true }); } catch {}
      throw updateError(
        'PERMISSION_DENIED',
        'A pasta do Hub não permite gravação. Mova o portátil para uma pasta do seu usuário ou execute com permissão adequada.',
        error
      );
    }
    return { resourcesPath, targetPath, stagedAsarPath };
  }

  async installAndRestart() {
    const paths = this.verifyInstallPaths();
    const helperPath = path.join(this.updateRoot, 'apply-update.ps1');
    const resultPath = path.join(this.updateRoot, 'last-install-result.json');
    const backupPath = path.join(
      paths.resourcesPath,
      `app.asar.backup-v${this.state.installedVersion}-${Date.now()}`
    );
    const executablePath = path.resolve(this.app.getPath('exe'));
    if (path.dirname(executablePath) !== path.dirname(paths.resourcesPath)) {
      throw updateError('INSTALL_PATH_INVALID', 'O executável portátil está em um caminho inesperado.');
    }

    await fs.promises.mkdir(this.updateRoot, { recursive: true });
    await fs.promises.copyFile(this.helperSourcePath, helperPath);
    await fs.promises.rm(resultPath, { force: true });

    try {
      await launchPowerShellScriptOutsideJob(helperPath, {
        ProcessId: String(process.pid),
        ResourcesPath: paths.resourcesPath,
        UpdateRoot: this.updateRoot,
        StagedAsarPath: paths.stagedAsarPath,
        ExpectedSha256: this.manifest.package.asar.sha256,
        BackupPath: backupPath,
        ExecutablePath: executablePath,
        ResultPath: resultPath
      });
    } catch (error) {
      throw updateError(
        'INSTALL_HELPER_FAILED',
        'Não foi possível iniciar o atualizador externo do Windows.',
        error
      );
    }
    this.emit({ status: 'installing', message: 'Fechando o Hub para aplicar a atualização...' });
    return true;
  }
}

module.exports = {
  LATEST_RELEASE_API_URL,
  MANIFEST_URL,
  RELEASE_REPOSITORY,
  SIGNATURE_URL,
  UPDATE_CHECK_INTERVAL_MS,
  UPDATE_STARTUP_DELAY_MS,
  UpdateError,
  UpdateService,
  compareVersions,
  consumeInstallResult,
  decodeSignature,
  downloadVerifiedFile,
  expectedPackageName,
  extractProtectedPackage,
  isAllowedReleaseUrl,
  isAllowedResponseUrl,
  latestReleaseExists,
  safeEqualHex,
  sha256File,
  validateManifest,
  verifyManifestSignature
};
