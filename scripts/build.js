const { execSync } = require('child_process');
const path = require('path');

const root = path.join(__dirname, '..');

process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0';

const command = [
  'npx electron-packager . Markdowner',
  '--platform=win32',
  '--arch=x64',
  '--out=dist',
  '--overwrite',
  '--asar',
  '--prune=true',
  '--icon=src/assets/icon.ico',
].join(' ');

console.log('SSL dogrulamasi atlaniyor (kurumsal ag)...');
execSync(command, {
  cwd: root,
  stdio: 'inherit',
  shell: true,
  env: process.env,
});
