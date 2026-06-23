const fs = require('fs');
const path = require('path');

const assetsDir = path.join(__dirname, '..', 'src', 'assets');
const svgPath = path.join(assetsDir, 'icon.svg');

async function main() {
  let sharp;
  let toIco;

  try {
    sharp = require('sharp');
    toIco = require('to-ico');
  } catch {
    console.error('Gerekli paketler yukleniyor... npm install sharp to-ico --save-dev');
    process.exit(1);
  }

  const svg = fs.readFileSync(svgPath);
  const sizes = [16, 32, 48, 64, 128, 256];

  const pngBuffers = await Promise.all(
    sizes.map((size) =>
      sharp(svg).resize(size, size).png().toBuffer()
    )
  );

  fs.writeFileSync(path.join(assetsDir, 'icon.png'), pngBuffers[sizes.indexOf(256)]);

  const icoBuffer = await toIco(pngBuffers);
  fs.writeFileSync(path.join(assetsDir, 'icon.ico'), icoBuffer);

  console.log('Ikonlar olusturuldu: src/assets/icon.png, src/assets/icon.ico');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
