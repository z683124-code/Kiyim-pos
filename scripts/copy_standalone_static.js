// Post-build script for Next.js standalone in Electron
const fs = require('fs');
const path = require('path');

const projectRoot = path.resolve(__dirname, '..');
const srcStatic = path.join(projectRoot, '.next', 'static');
const destStatic = path.join(projectRoot, '.next', 'standalone', '.next', 'static');
const standaloneData = path.join(projectRoot, '.next', 'standalone', 'data');

const isVercel = process.env.VERCEL === '1' || process.env.VERCEL === 'true';
const standaloneDir = path.join(projectRoot, '.next', 'standalone');

if (isVercel || !fs.existsSync(standaloneDir)) {
  console.log('[PostBuild] Skipping Electron standalone static copy (Vercel or non-standalone build).');
  process.exit(0);
}

// 1. Copy static assets so chunks and CSS load properly
if (fs.existsSync(srcStatic)) {
  fs.mkdirSync(destStatic, { recursive: true });
  fs.cpSync(srcStatic, destStatic, { recursive: true });
  console.log('[PostBuild] Successfully copied .next/static to standalone build.');
} else {
  console.warn('[PostBuild] Warning: .next/static not found.');
}

// 2. CRITICAL DATA ISOLATION: Remove data directory from standalone build
// Production database and backups must NEVER be bundled into the client installer
if (fs.existsSync(standaloneData)) {
  fs.rmSync(standaloneData, { recursive: true, force: true });
  console.log('[PostBuild] CRITICAL: Removed .next/standalone/data to ensure zero data leakage in installer.');
}
