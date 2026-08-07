'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { generateKeyPairSync } = require('crypto');

const root = path.resolve(__dirname, '..');
const privateKeyPath = path.join(
  os.homedir(),
  '.fzn-idle-hub',
  'licensing',
  'license-private.pem'
);
const publicKeyPath = path.join(root, 'src', 'main', 'license-public.pem');
const force = process.argv.includes('--force');

function fail(message) {
  console.error(message);
  process.exitCode = 1;
}

if (!force && (fs.existsSync(privateKeyPath) || fs.existsSync(publicKeyPath))) {
  fail(
    'As chaves de licenciamento já existem. Nada foi alterado. ' +
    'Use --force somente se deseja invalidar todas as licenças anteriores.'
  );
} else {
  const { privateKey, publicKey } = generateKeyPairSync('ed25519', {
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
    publicKeyEncoding: { type: 'spki', format: 'pem' }
  });

  fs.mkdirSync(path.dirname(privateKeyPath), { recursive: true, mode: 0o700 });
  fs.writeFileSync(privateKeyPath, privateKey, { flag: 'w', mode: 0o600 });
  fs.writeFileSync(publicKeyPath, publicKey, { flag: 'w', mode: 0o644 });

  console.log('Par Ed25519 de licenciamento criado.');
  console.log(`Chave privada (faça backup offline): ${privateKeyPath}`);
  console.log(`Chave pública incorporada ao Hub: ${publicKeyPath}`);
  console.log('O conteúdo da chave privada não foi exibido.');
}
