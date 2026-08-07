'use strict';

const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { generateKeyPairSync } = require('crypto');
const {
  LicenseService,
  createLicensePayload,
  createLicenseToken,
  deriveMachineCode,
  parseLicenseToken,
  verifyLicenseToken
} = require('../src/main/license-service');

const { privateKey, publicKey } = generateKeyPairSync('ed25519', {
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  publicKeyEncoding: { type: 'spki', format: 'pem' }
});

const now = Date.parse('2026-08-03T12:00:00.000Z');
const machineIdentity = 'test-machine-one';
const machineCode = deriveMachineCode(machineIdentity);
const otherMachineCode = deriveMachineCode('test-machine-two');
const payload = createLicensePayload({
  licenseId: 'test-license-0001',
  customer: 'Cliente de teste',
  issuedAt: '2026-08-01T12:00:00.000Z',
  expiresAt: '2027-08-01T12:00:00.000Z',
  machineCode
});
const token = createLicenseToken(payload, privateKey);

assert.ok(token.startsWith('FZN1.'));
assert.strictEqual(parseLicenseToken(token).payload.customer, 'Cliente de teste');

const verified = verifyLicenseToken(token, publicKey, { machineCode, now });
assert.strictEqual(verified.licenseId, 'test-license-0001');
assert.strictEqual(verified.boundToMachine, true);

assert.throws(
  () => verifyLicenseToken(token, publicKey, { machineCode: otherMachineCode, now }),
  (error) => error.code === 'LICENSE_MACHINE_MISMATCH'
);
assert.throws(
  () => verifyLicenseToken(token, publicKey, {
    machineCode,
    now: Date.parse('2027-08-01T12:00:00.000Z')
  }),
  (error) => error.code === 'LICENSE_EXPIRED'
);

const alteredParts = token.split('.');
const alteredSignature = Buffer.from(alteredParts[2], 'base64url');
alteredSignature[0] ^= 0x01;
const altered = `${alteredParts[0]}.${alteredParts[1]}.${alteredSignature.toString('base64url')}`;
assert.throws(
  () => verifyLicenseToken(altered, publicKey, { machineCode, now }),
  (error) => error.code === 'LICENSE_SIGNATURE_INVALID'
);
assert.throws(
  () => parseLicenseToken('FZN1.incompleta'),
  (error) => error.code === 'LICENSE_MALFORMED'
);

const temporaryRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'fzn-license-test-'));
try {
  const publicKeyPath = path.join(temporaryRoot, 'license-public.pem');
  fs.writeFileSync(publicKeyPath, publicKey);
  const fakeApp = { getPath: (name) => {
    assert.strictEqual(name, 'userData');
    return temporaryRoot;
  } };
  const service = new LicenseService({
    app: fakeApp,
    publicKeyPath,
    machineIdentity,
    now: () => now
  });
  assert.strictEqual(service.initialize().status, 'missing');
  assert.strictEqual(service.activate(token).valid, true);

  const reloaded = new LicenseService({
    app: fakeApp,
    publicKeyPath,
    machineIdentity,
    now: () => now
  });
  assert.strictEqual(reloaded.initialize().customer, 'Cliente de teste');
  assert.strictEqual(reloaded.isValid(), true);
  assert.ok(fs.readFileSync(path.join(temporaryRoot, 'license-v1.json'), 'utf8').includes(token));
} finally {
  fs.rmSync(temporaryRoot, { recursive: true, force: true });
}

console.log('Testes de licenciamento concluídos com sucesso.');
