'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { generateKeyPairSync, createPrivateKey, createPublicKey } = require('crypto');

const project = path.resolve(__dirname, '..');
const signingDirectory = path.join(os.homedir(), '.fzn-idle-hub', 'signing');
const privateKeyPath = process.env.FZN_UPDATE_PRIVATE_KEY ||
  path.join(signingDirectory, 'update-private.pem');
const publicKeyPath = path.join(project, 'src', 'main', 'update-public.pem');

function writePrivateKeyOnce(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  const descriptor = fs.openSync(file, 'wx', 0o600);
  try {
    fs.writeFileSync(descriptor, value, { encoding: 'utf8' });
  } finally {
    fs.closeSync(descriptor);
  }
}

let privateKey;
let created = false;

if (fs.existsSync(privateKeyPath)) {
  privateKey = createPrivateKey(fs.readFileSync(privateKeyPath));
  if (privateKey.asymmetricKeyType !== 'ed25519') {
    throw new Error('A chave existente não é uma chave privada Ed25519.');
  }
} else {
  const pair = generateKeyPairSync('ed25519');
  privateKey = pair.privateKey;
  writePrivateKeyOnce(
    privateKeyPath,
    privateKey.export({ type: 'pkcs8', format: 'pem' })
  );
  created = true;
}

const publicKey = createPublicKey(privateKey).export({
  type: 'spki',
  format: 'pem'
});
fs.mkdirSync(path.dirname(publicKeyPath), { recursive: true });
fs.writeFileSync(publicKeyPath, publicKey, 'utf8');

console.log(created
  ? `Par Ed25519 criado. Chave privada protegida fora do repositório em: ${privateKeyPath}`
  : `Chave pública sincronizada com a chave privada existente em: ${privateKeyPath}`);
console.log('A chave privada não foi exibida. Faça uma cópia offline criptografada antes de publicar atualizações.');
