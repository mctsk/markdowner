const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const version = require(path.join(root, 'package.json')).version;
const sourceDir = path.join(root, 'dist', 'Markdowner-win32-x64');
const zipPath = path.join(root, 'dist', `Markdowner-${version}-win-x64.zip`);

function run(command) {
  console.log(`\n> ${command}`);
  execSync(command, {
    cwd: root,
    stdio: 'inherit',
    shell: true,
    env: { ...process.env, NODE_TLS_REJECT_UNAUTHORIZED: '0' },
  });
}

function zipDist() {
  const exePath = path.join(sourceDir, 'Markdowner.exe');
  if (!fs.existsSync(exePath)) {
    throw new Error(`Markdowner.exe bulunamadi: ${sourceDir}`);
  }

  fs.mkdirSync(path.dirname(zipPath), { recursive: true });
  if (fs.existsSync(zipPath)) {
    fs.unlinkSync(zipPath);
  }

  const isWindows = process.platform === 'win32';
  if (isWindows) {
    run(`tar -a -c -f "${zipPath}" -C "${sourceDir}" .`);
  } else {
    run(`tar -czf "${zipPath}" -C "${sourceDir}" .`);
  }

  console.log(`\nZip: ${zipPath}`);
}

try {
  console.log('Markdowner derleniyor...');
  run('npm run icons:generate');
  run('npm run build');
  zipDist();
  console.log(`\nDerleme tamamlandi.`);
  console.log(`Uygulama: ${path.join(sourceDir, 'Markdowner.exe')}`);
} catch (err) {
  console.error('\nDerleme basarisiz.');
  process.exit(1);
}
