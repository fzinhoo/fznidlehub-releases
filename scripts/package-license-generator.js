'use strict';

const fs = require('fs');
const path = require('path');
const { ZipArchive } = require('archiver');

const root = path.resolve(__dirname, '..');
const outputDirectory = path.join(root, 'dist', 'downloads');
const outputPath = path.join(
  outputDirectory,
  'fzN-License-Generator-v1.0.0-PRIVATE.zip'
);
const entries = Object.freeze([
  'GERAR-LICENCA.bat',
  'LICENSING.md',
  'scripts/generate-license.js',
  'src/main/license-service.js'
]);

function zipGenerator() {
  return new Promise((resolve, reject) => {
    const output = fs.createWriteStream(outputPath, { flags: 'wx' });
    const archive = new ZipArchive({ zlib: { level: 9 } });
    output.on('close', resolve);
    output.on('error', reject);
    archive.on('warning', reject);
    archive.on('error', reject);
    archive.pipe(output);
    for (const relative of entries) {
      const source = path.join(root, relative);
      if (!fs.statSync(source).isFile()) {
        throw new Error(`Arquivo do gerador ausente: ${relative}`);
      }
      archive.file(source, { name: relative.replace(/\\/g, '/') });
    }
    void archive.finalize();
  });
}

async function containsPrivateKeyMarker(file) {
  const marker = ['-----BEGIN', 'PRIVATE KEY-----'].join(' ');
  let tail = '';
  for await (const chunk of fs.createReadStream(file)) {
    const text = tail + chunk.toString('latin1');
    if (text.includes(marker)) return true;
    tail = text.slice(-(marker.length - 1));
  }
  return false;
}

async function main() {
  fs.mkdirSync(outputDirectory, { recursive: true });
  fs.rmSync(outputPath, { force: true });
  const privateKeyMarker = ['-----BEGIN', 'PRIVATE KEY-----'].join(' ');
  for (const relative of entries) {
    const source = path.join(root, relative);
    if (/private.*key|license-private\.pem/i.test(relative)) {
      throw new Error(`Arquivo privado recusado no gerador: ${relative}`);
    }
    if (fs.readFileSync(source, 'utf8').includes(privateKeyMarker)) {
      throw new Error(`Marcador de chave privada detectado em ${relative}.`);
    }
  }
  await zipGenerator();
  if (await containsPrivateKeyMarker(outputPath)) {
    fs.rmSync(outputPath, { force: true });
    throw new Error('Uma chave privada foi detectada no ZIP do gerador.');
  }
  console.log(`Gerador privado criado sem chave privada: ${outputPath}`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
