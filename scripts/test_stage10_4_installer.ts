// ==============================================================================
// KIYIM POS — STAGE 10.4 AUTOMATED INSTALLER VALIDATION TEST SUITE
// ==============================================================================

import fs from 'fs';
import path from 'path';
import crypto from 'crypto';

interface TestResult {
  name: string;
  passed: boolean;
  details: string;
}

const results: TestResult[] = [];

function assert(condition: boolean, name: string, passMsg: string, failMsg: string) {
  results.push({
    name,
    passed: condition,
    details: condition ? passMsg : failMsg,
  });
}

function computeFileHash(filePath: string): string {
  const buffer = fs.readFileSync(filePath);
  return crypto.createHash('sha256').update(buffer).digest('hex').toUpperCase();
}

async function runTests() {
  console.log('==============================================================================');
  console.log('KIYIM POS — STAGE 10.4 INSTALLER VALIDATION TESTS');
  console.log('==============================================================================\n');

  const projectRoot = path.resolve(__dirname, '..');
  const distDir = path.join(projectRoot, 'dist');
  const installerPath = path.join(distDir, 'KiyimPOS-Setup-1.0.0.exe');
  const unpackedDir = path.join(distDir, 'win-unpacked');

  // Test 1: Installer File Existence & Correct Naming
  const installerExists = fs.existsSync(installerPath);
  assert(
    installerExists,
    'Installer File Existence',
    `Found installer at ${installerPath}`,
    `Installer NOT found at ${installerPath}`
  );

  if (installerExists) {
    const stats = fs.statSync(installerPath);
    const sizeMb = (stats.size / (1024 * 1024)).toFixed(2);
    const hash = computeFileHash(installerPath);
    console.log(`[Installer Info] Size: ${stats.size} bytes (${sizeMb} MB)`);
    console.log(`[Installer Info] SHA-256: ${hash}`);

    // Test 2: File Size Threshold (> 50 MB)
    assert(
      stats.size > 50 * 1024 * 1024,
      'Installer Size Validity',
      `Installer size is healthy: ${sizeMb} MB (> 50 MB)`,
      `Installer size suspiciously small: ${sizeMb} MB`
    );

    // Test 3: Windows PE Binary Signature Check (MZ header)
    const fd = fs.openSync(installerPath, 'r');
    const headerBuffer = Buffer.alloc(2);
    fs.readSync(fd, headerBuffer, 0, 2, 0);
    fs.closeSync(fd);
    const isPE = headerBuffer[0] === 0x4d && headerBuffer[1] === 0x5a; // 'MZ'
    assert(
      isPE,
      'Windows PE Executable Format',
      'Valid Windows PE binary format header (MZ / 0x4D5A) detected',
      `Invalid binary header: ${headerBuffer.toString('hex')}`
    );
  }

  // Test 4: Data Isolation (Zero Leaked Production Data in Dist)
  function scanForDataLeak(dir: string): string[] {
    const leaked: string[] = [];
    if (!fs.existsSync(dir)) return leaked;
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        leaked.push(...scanForDataLeak(fullPath));
      } else {
        if (
          entry.name.includes('pos_store') ||
          entry.name.endsWith('.bak') ||
          (dir.includes('standalone') && entry.name === 'pos_store.json')
        ) {
          leaked.push(fullPath);
        }
      }
    }
    return leaked;
  }

  const leakedFiles = scanForDataLeak(distDir);
  assert(
    leakedFiles.length === 0,
    'Zero Production Data Leakage in Dist',
    'Strict isolation verified: 0 customer data files or backups found in build artifacts',
    `CRITICAL: Found ${leakedFiles.length} leaked data file(s): ${leakedFiles.join(', ')}`
  );

  // Test 5: Standalone Next.js Architecture Unpacked Integrity
  const serverJsPath = path.join(unpackedDir, 'resources', 'app.asar.unpacked', '.next', 'standalone', 'server.js');
  const staticPath = path.join(unpackedDir, 'resources', 'app.asar.unpacked', '.next', 'standalone', '.next', 'static');
  const standaloneDataPath = path.join(unpackedDir, 'resources', 'app.asar.unpacked', '.next', 'standalone', 'data');

  assert(
    fs.existsSync(serverJsPath),
    'Standalone Server Entrypoint Present',
    `Found standalone server.js at: ${serverJsPath}`,
    `Missing standalone server.js at: ${serverJsPath}`
  );

  assert(
    fs.existsSync(staticPath),
    'Standalone Static Assets Present',
    `Found standalone static chunks/CSS at: ${staticPath}`,
    `Missing static assets at: ${staticPath}`
  );

  assert(
    !fs.existsSync(standaloneDataPath),
    'Standalone Data Directory Excluded',
    'Standalone data directory correctly absent from unpacked bundle',
    `CRITICAL: Standalone data directory exists at: ${standaloneDataPath}`
  );

  // Test 6: Electron-Builder & NSIS Configuration
  const ymlPath = path.join(projectRoot, 'electron-builder.yml');
  const ymlContent = fs.readFileSync(ymlPath, 'utf8');

  assert(
    ymlContent.includes('appId: uz.kiyimpos.desktop'),
    'App ID Configuration',
    'App ID configured as uz.kiyimpos.desktop',
    'Missing or invalid appId in electron-builder.yml'
  );

  assert(
    ymlContent.includes('oneClick: false') && ymlContent.includes('allowToChangeInstallationDirectory: true'),
    'Custom Install Directory Enabled',
    'oneClick: false and allowToChangeInstallationDirectory: true correctly set',
    'Custom installation directory not permitted in NSIS config'
  );

  assert(
    ymlContent.includes('deleteAppDataOnUninstall: false'),
    'Database Safe Uninstallation (deleteAppDataOnUninstall: false)',
    'User database preserved on uninstall/upgrade (deleteAppDataOnUninstall: false)',
    'CRITICAL: deleteAppDataOnUninstall is NOT false!'
  );

  assert(
    ymlContent.includes('createDesktopShortcut: true') && ymlContent.includes('createStartMenuShortcut: true'),
    'Desktop & Start Menu Shortcuts Configured',
    'Shortcuts enabled for Desktop and Start Menu',
    'Shortcuts not properly configured'
  );

  // Test 7: Electron Security Policies
  const preloadContent = fs.readFileSync(path.join(projectRoot, 'electron', 'preload.js'), 'utf8');
  const mainContent = fs.readFileSync(path.join(projectRoot, 'electron', 'main.js'), 'utf8');

  const securityVerified =
    mainContent.includes('contextIsolation: true') &&
    mainContent.includes('nodeIntegration: false') &&
    mainContent.includes('sandbox: true') &&
    preloadContent.includes('contextBridge.exposeInMainWorld');

  assert(
    securityVerified,
    'Electron Security Baseline (contextIsolation, nodeIntegration: false, sandbox: true)',
    'All Electron security flags enforced in main.js and preload.js',
    'Electron security flags missing or compromised'
  );

  // Test 8: Production Database Integrity & Immutability
  const BASELINE_HASH = 'EC2123F0C5A909624648354B32706B76DCCF0B8289FB39E756C2846E3263429F';
  const BASELINE_SIZE = 226760;
  const prodDbPath = path.join(projectRoot, 'data', 'pos_store.json');
  const prodHash = computeFileHash(prodDbPath);
  const prodStats = fs.statSync(prodDbPath);

  const dbUntouched = prodHash === BASELINE_HASH && prodStats.size === BASELINE_SIZE;
  assert(
    dbUntouched,
    'Production DB Immutability',
    `Database intact: SHA-256=${prodHash}, Size=${prodStats.size} bytes`,
    `CRITICAL DATABASE ALTERATION: Expected ${BASELINE_HASH} (${BASELINE_SIZE} bytes), got ${prodHash} (${prodStats.size} bytes)`
  );

  // Print Test Report
  console.log('\n==============================================================================');
  console.log('STAGE 10.4 TEST RESULTS SUMMARY');
  console.log('==============================================================================');

  let allPassed = true;
  for (const r of results) {
    const status = r.passed ? '[PASS]' : '[FAIL]';
    if (!r.passed) allPassed = false;
    console.log(`${status} ${r.name}`);
    console.log(`       -> ${r.details}`);
  }

  console.log('==============================================================================');
  if (allPassed) {
    console.log('ALL 8 AUTOMATED STAGE 10.4 TESTS PASSED SUCCESSFULLY!');
  } else {
    console.error('SOME TESTS FAILED! Review details above.');
    process.exit(1);
  }
}

runTests().catch((err) => {
  console.error('Test execution error:', err);
  process.exit(1);
});
