// Bump the app version for a store release and copy it into the iOS project.
//   npm run version:bump            → build number +1 (every upload needs a new one)
//   npm run version:bump -- patch   → 1.0.0 → 1.0.1 and build +1   (also: minor, major)
// Android reads app-version.json directly (android/app/build.gradle).
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

const root = resolve(fileURLToPath(new URL('.', import.meta.url)), '..');
const file = resolve(root, 'app-version.json');
const v = JSON.parse(readFileSync(file, 'utf8'));
const part = process.argv[2];
if (part) {
  const [major, minor, patch] = v.version.split('.').map(Number);
  v.version = part === 'major' ? `${major + 1}.0.0` : part === 'minor' ? `${major}.${minor + 1}.0` : part === 'patch' ? `${major}.${minor}.${patch + 1}` : v.version;
  if (v.version === JSON.parse(readFileSync(file, 'utf8')).version) throw new Error(`Unknown part "${part}" (use patch, minor or major)`);
}
v.build += 1;
writeFileSync(file, `${JSON.stringify(v, null, 2)}\n`);

const pbx = resolve(root, 'ios/App/App.xcodeproj/project.pbxproj');
const text = readFileSync(pbx, 'utf8')
  .replace(/MARKETING_VERSION = [^;]+;/g, `MARKETING_VERSION = ${v.version};`)
  .replace(/CURRENT_PROJECT_VERSION = [^;]+;/g, `CURRENT_PROJECT_VERSION = ${v.build};`);
writeFileSync(pbx, text);
console.log(`dorak ${v.version} (build ${v.build}) → Android + iOS`);
