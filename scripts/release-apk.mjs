import crypto from 'node:crypto';
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

const BUILD_GRADLE_PATH = path.join(ROOT_DIR, 'android', 'app', 'build.gradle');
const ANDROID_DIR = path.join(ROOT_DIR, 'android');
const RELEASE_APK_CANDIDATES = [
  path.join(ANDROID_DIR, 'app', 'build', 'outputs', 'apk', 'release', 'FaizanBody.apk'),
  path.join(ANDROID_DIR, 'app', 'build', 'outputs', 'apk', 'release', 'app-release.apk'),
];
const DOWNLOADS_DIR = path.join(ROOT_DIR, 'public', 'downloads');
const TARGET_APK_PATH = path.join(DOWNLOADS_DIR, 'app-latest.apk');
const VERSION_JSON_PATH = path.join(ROOT_DIR, 'public', 'version.json');
const ENV_PATH = path.join(ROOT_DIR, '.env');

function parseArgs(argv) {
  const opts = {
    noBump: false,
    versionName: null,
    notes: 'Mandatory update with latest improvements and fixes.',
    url: null,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--no-bump') {
      opts.noBump = true;
    } else if (arg === '--versionName' && argv[i + 1]) {
      opts.versionName = argv[++i];
    } else if (arg.startsWith('--versionName=')) {
      opts.versionName = arg.slice('--versionName='.length);
    } else if (arg === '--notes' && argv[i + 1]) {
      opts.notes = argv[++i];
    } else if (arg.startsWith('--notes=')) {
      opts.notes = arg.slice('--notes='.length);
    } else if (arg === '--url' && argv[i + 1]) {
      opts.url = argv[++i];
    } else if (arg.startsWith('--url=')) {
      opts.url = arg.slice('--url='.length);
    }
  }

  return opts;
}

function readEnvValue(key) {
  if (process.env[key]) return process.env[key];
  if (!fs.existsSync(ENV_PATH)) return '';

  const lines = fs.readFileSync(ENV_PATH, 'utf8').split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIndex = trimmed.indexOf('=');
    if (eqIndex === -1) continue;
    const k = trimmed.slice(0, eqIndex).trim();
    if (k !== key) continue;
    let v = trimmed.slice(eqIndex + 1).trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
      v = v.slice(1, -1);
    }
    return v;
  }
  return '';
}

function bumpVersionName(currentName) {
  const parts = String(currentName || '1.0')
    .split('.')
    .map((p) => Number.parseInt(p, 10));
  if (parts.some((n) => Number.isNaN(n))) {
    return currentName;
  }
  while (parts.length < 3) {
    parts.push(0);
  }
  parts[parts.length - 1] += 1;
  return parts.join('.');
}

function runCommand(command, cwd = ROOT_DIR) {
  console.log(`\n> ${command}`);
  execSync(command, { cwd, stdio: 'inherit', shell: true });
}

function sha256File(filePath) {
  const hash = crypto.createHash('sha256');
  const data = fs.readFileSync(filePath);
  hash.update(data);
  return hash.digest('hex').toLowerCase();
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  const gradleContent = fs.readFileSync(BUILD_GRADLE_PATH, 'utf8');

  const codeMatch = gradleContent.match(/(\bversionCode\s+)(\d+)/);
  const nameMatch = gradleContent.match(/(\bversionName\s+["'])([^"']+)(["'])/);

  if (!codeMatch || !nameMatch) {
    throw new Error('Could not find versionCode or versionName in android/app/build.gradle');
  }

  const currentVersionCode = Number.parseInt(codeMatch[2], 10);
  const currentVersionName = nameMatch[2];

  const nextVersionCode = opts.noBump ? currentVersionCode : currentVersionCode + 1;
  const nextVersionName = opts.versionName
    ? opts.versionName.trim()
    : opts.noBump
    ? currentVersionName
    : bumpVersionName(currentVersionName);

  let updatedGradle = gradleContent.replace(
    /(\bversionCode\s+)\d+/,
    `$1${nextVersionCode}`
  );
  updatedGradle = updatedGradle.replace(
    /(\bversionName\s+["'])[^"']+(["'])/,
    `$1${nextVersionName}$2`
  );

  fs.writeFileSync(BUILD_GRADLE_PATH, updatedGradle, 'utf8');
  console.log(
    `Updated build.gradle: versionCode ${currentVersionCode} -> ${nextVersionCode}, versionName ${currentVersionName} -> ${nextVersionName}`
  );

  // 1. Build frontend dist/ first so Capacitor sync packages the latest JS & .env
  runCommand('npm run build', ROOT_DIR);

  // 2. Sync Capacitor web assets & plugins into Android
  runCommand('npm run cap:sync', ROOT_DIR);

  // 3. Build signed Release APK
  const gradlew = process.platform === 'win32' ? 'gradlew.bat' : './gradlew';
  runCommand(`${gradlew} assembleRelease`, ANDROID_DIR);

  const builtApkPath = RELEASE_APK_CANDIDATES.find((candidate) => fs.existsSync(candidate));
  if (!builtApkPath) {
    throw new Error(
      `Release APK not found. Checked:\n${RELEASE_APK_CANDIDATES.join('\n')}`
    );
  }

  // 4. Calculate SHA-256 and keep only a single public/downloads/app-latest.apk
  const sha256 = sha256File(builtApkPath);
  fs.mkdirSync(DOWNLOADS_DIR, { recursive: true });

  for (const entry of fs.readdirSync(DOWNLOADS_DIR)) {
    if (entry.toLowerCase().endsWith('.apk')) {
      fs.unlinkSync(path.join(DOWNLOADS_DIR, entry));
    }
  }

  fs.copyFileSync(builtApkPath, TARGET_APK_PATH);

  const renderBaseUrl = (
    opts.url ||
    readEnvValue('VITE_RENDER_FRONTEND_URL') ||
    readEnvValue('VITE_APP_UPDATE_URL') ||
    'https://syncrobytetech-faizan.onrender.com'
  )
    .trim()
    .replace(/\/+$/, '');

  const versionManifest = {
    versionCode: nextVersionCode,
    versionName: nextVersionName,
    apkUrl: `${renderBaseUrl}/downloads/app-latest.apk?v=${nextVersionCode}`,
    sha256,
    forceUpdate: true,
    releaseNotes: opts.notes,
  };

  fs.writeFileSync(
    VERSION_JSON_PATH,
    `${JSON.stringify(versionManifest, null, 2)}\n`,
    'utf8'
  );

  // 5. Refresh dist/ static output with updated version.json and app-latest.apk
  runCommand('npm run build', ROOT_DIR);

  console.log('\nRelease APK & manifest generated successfully:');
  console.log(`- APK: ${TARGET_APK_PATH}`);
  console.log(`- Manifest: ${VERSION_JSON_PATH}`);
  console.log(`- SHA-256: ${sha256}`);
}

main();

