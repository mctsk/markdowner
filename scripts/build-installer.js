const { execSync } = require('child_process');
const path = require('path');

const root = path.join(__dirname, '..');

process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0';

console.log('SSL dogrulamasi atlaniyor (kurumsal ag)...');
execSync('npx electron-builder --win', {
  cwd: root,
  stdio: 'inherit',
  shell: true,
  env: process.env,
});
