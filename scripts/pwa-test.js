// PWA, privacy page, phone layout and Android wrapper checks.
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
let passed = 0;
function check(cond, msg) {
  if (!cond) throw new Error(`PWA check failed: ${msg}`);
  passed += 1;
}
const read = (p) => readFileSync(join(ROOT, p), 'utf8');
const pngSize = (p) => {
  const b = readFileSync(join(ROOT, p));
  check(b.slice(0, 8).toString('hex') === '89504e470d0a1a0a', `${p} PNG signature`);
  return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
};

/* ------------------------------------------------------------------ PWA */
const manifest = JSON.parse(read('manifest.webmanifest'));
check(manifest.name === 'TankForge', 'manifest name');
check(manifest.short_name === 'TankForge', 'manifest short_name');
check(manifest.display === 'standalone', 'manifest standalone');
check(/^#[0-9a-f]{6}$/i.test(manifest.theme_color), 'manifest theme colour');
check(/^#[0-9a-f]{6}$/i.test(manifest.background_color), 'manifest background colour');
check(manifest.start_url && manifest.start_url.length > 0, 'manifest start_url');
check(Array.isArray(manifest.icons) && manifest.icons.length === 3, 'three manifest icons');
const sizes = manifest.icons.map((i) => `${i.sizes}:${i.purpose}`);
check(sizes.includes('192x192:any'), 'manifest 192 icon');
check(sizes.includes('512x512:any'), 'manifest 512 icon');
check(sizes.includes('512x512:maskable'), 'manifest maskable icon');
for (const icon of manifest.icons) {
  const { w, h } = pngSize(icon.src);
  const [want] = icon.sizes.split('x').map(Number);
  check(w === want && h === want && icon.type === 'image/png', `${icon.src} is ${want}x${want} PNG`);
}
const apple = pngSize('assets/icons/apple-touch-icon.png');
check(apple.w === 180 && apple.h === 180, 'apple touch icon 180');

const index = read('index.html');
check(index.includes('<link rel="manifest" href="manifest.webmanifest">'), 'index links manifest');
check(index.includes('name="theme-color"'), 'index theme-color');
check(index.includes('rel="apple-touch-icon"'), 'index apple touch icon');
check(index.includes('class="app-footer"'), 'app footer present');
check((index.match(/href="privacy\.html"/g) || []).length >= 3, 'privacy links in banner, sidebar and footer');

const sw = read('sw.js');
check(/const CACHE = 'tankforge-shell-v\d+';/.test(sw), 'sw cache name');
const shellMatch = sw.match(/const SHELL = \[([\s\S]*?)\];/);
check(!!shellMatch, 'sw shell list');
const shell = [...shellMatch[1].matchAll(/'\.\/([^']*)'/g)].map((m) => m[1]);
check(shell.includes('index.html') && shell.includes('privacy.html') && shell.includes('manifest.webmanifest'), 'sw caches pages');
check(shell.includes('src/ui/app.js') && shell.includes('src/engine/core.js') && shell.includes('assets/styles.css'), 'sw caches app shell');
check(shell.includes('src/vendor/xlsx.mjs') && shell.includes('src/ai/model.json'), 'sw caches vendor and AI files');
for (const rel of shell) {
  if (!rel) continue;
  check(existsSync(join(ROOT, rel)), `sw shell file exists: ${rel}`);
}
// Every src JS/JSON and CSS file is in the manifest of cached files.
function walk(dir, ext) {
  const out = [];
  for (const f of readdirSync(join(ROOT, dir))) {
    const p = `${dir}/${f}`;
    if (statSync(join(ROOT, p)).isDirectory()) out.push(...walk(p, ext));
    else if (ext.some((e) => f.endsWith(e)) && !f.endsWith('.png')) out.push(p);
  }
  return out;
}
for (const f of walk('src', ['.js', '.mjs', '.json'])) check(shell.includes(f), `sw caches ${f}`);
check(sw.includes("if (url.origin !== self.location.origin) return;"), 'sw ignores cross-origin (Supabase) requests');
check(sw.includes("if (req.method !== 'GET') return;"), 'sw ignores non-GET requests');
check(sw.includes("caches.match('./index.html')"), 'sw offline fallback to index');
check(read('src/ui/app.js').includes("navigator.serviceWorker.register('./sw.js'"), 'app registers service worker');
// SW must not touch persistent app storage (comments may mention it).
const swCode = sw.replace(/^\s*\/\/.*$/gm, '');
check(!/localStorage|indexedDB/i.test(swCode), 'sw does not touch app storage');

/* --------------------------------------------------------- privacy page */
const privacy = read('privacy.html');
for (const phrase of ['Farhan Kazi', 'username', 'email', 'saved projects', 'Supabase', 'sdwwwsnozhkmxzoxxrns', 'not sell or share', 'deletion', 'estimating and proposal aid', 'not a design of record']) {
  check(privacy.toLowerCase().includes(phrase.toLowerCase()), `privacy page mentions ${phrase}`);
}
check(privacy.includes('href="./"') && privacy.includes('Back to TankForge'), 'privacy page links back to app');

/* --------------------------------------------------------- phone layout */
const css = read('assets/styles.css');
check(!/\.top-actions\s+\.ghost\s*\{\s*display:\s*none/.test(css), 'sign-in button is not hidden on phone');
check(css.includes('@media (max-width: 600px)'), 'phone media query present');
const phoneCss = css.slice(css.indexOf('@media (max-width: 600px)'));
for (const rule of ['.topbar-main', '.topbar-sub', '.tb-actions', '.kpis', '.tbl-wrap', '.view-head', '.field input', '.app-footer']) {
  check(phoneCss.includes(rule), `phone CSS covers ${rule}`);
}
check(css.includes('.app-footer') && css.includes('@media print') && css.includes('.app-footer { display: none !important; }'), 'footer hidden in print');
check(read('tools/serve.js').includes("'.webmanifest': 'application/manifest+json"), 'dev server serves manifest MIME');

/* ------------------------------------------------------------- Android */
const cap = JSON.parse(read('capacitor.config.json'));
check(cap.appId === 'com.kfa21.tankforge', 'capacitor appId');
check(cap.appName === 'TankForge', 'capacitor appName');
check(cap.webDir === 'www', 'capacitor webDir');
const vars = read('android/variables.gradle');
check(/minSdkVersion\s*=\s*24/.test(vars), 'android minSdk 24');
check(/compileSdkVersion\s*=\s*36/.test(vars), 'android compileSdk 36');
check(/targetSdkVersion\s*=\s*36/.test(vars), 'android targetSdk 36');
const gradle = read('android/app/build.gradle');
check(gradle.includes('namespace = "com.kfa21.tankforge"') && gradle.includes('applicationId "com.kfa21.tankforge"'), 'android application id');
check(gradle.includes('ANDROID_KEYSTORE_PATH') && gradle.includes('signingConfigs'), 'android signing config from secrets');
check(read('android/app/src/main/res/values/strings.xml').includes('<string name="app_name">TankForge</string>'), 'android app name');
check(read('android/app/src/main/AndroidManifest.xml').includes('android:icon="@mipmap/ic_launcher"'), 'android icon');
check(read('android/app/src/main/res/values/ic_launcher_background.xml').includes('#0b1220'), 'adaptive icon background');
check(existsSync(join(ROOT, 'android/app/src/main/java/com/kfa21/tankforge/MainActivity.java')), 'MainActivity exists');
check(existsSync(join(ROOT, 'android/gradlew')) && existsSync(join(ROOT, 'android/gradle/wrapper/gradle-wrapper.jar')), 'gradle wrapper present');
check(read('android/gradle/wrapper/gradle-wrapper.properties').includes('gradle-8.14.3'), 'gradle wrapper 8.14.3');
for (const [size, dir] of [[48, 'mdpi'], [72, 'hdpi'], [96, 'xhdpi'], [144, 'xxhdpi'], [192, 'xxxhdpi']]) {
  const { w, h } = pngSize(`android/app/src/main/res/mipmap-${dir}/ic_launcher.png`);
  check(w === size && h === size, `android icon ${dir}`);
  const fg = pngSize(`android/app/src/main/res/mipmap-${dir}/ic_launcher_foreground.png`);
  check(fg.w === Math.round(size * 2.25) && fg.h === Math.round(size * 2.25), `android foreground ${dir}`);
}
const sp = pngSize('android/app/src/main/res/drawable-port-xxhdpi/splash.png');
check(sp.w === 960 && sp.h === 1600, 'android splash portrait xxhdpi');
const sl = pngSize('android/app/src/main/res/drawable-land-xxhdpi/splash.png');
check(sl.w === 1600 && sl.h === 960, 'android splash landscape xxhdpi');

const flow = read('.github/workflows/android.yml');
for (const token of ['branches: [main]', "node-version: '22'", "java-version: '17'", 'android-actions/setup-android@v3', 'platforms;android-36', 'npx cap sync android', './gradlew bundleRelease assembleDebug', 'tankforge-aab', 'tankforge-debug-apk', 'ANDROID_KEYSTORE_BASE64', 'ANDROID_KEYSTORE_PASSWORD', 'ANDROID_KEY_ALIAS', 'ANDROID_KEY_PASSWORD']) {
  check(flow.includes(token), `android workflow has ${token}`);
}
const pages = read('.github/workflows/pages.yml');
check(pages.includes('privacy.html') && pages.includes('manifest.webmanifest') && pages.includes('sw.js'), 'Pages workflow stages PWA files');
check(read('scripts/android-web.js').includes("'privacy.html'") && read('scripts/android-web.js').includes("'manifest.webmanifest'"), 'android web stage includes PWA files');

/* --------------------------------------------- build output and docs */
check(existsSync(join(ROOT, 'ANDROID.md')), 'ANDROID.md exists');
check(read('package.json').includes('"test:pwa"') || read('package.json').includes('scripts/pwa-test.js'), 'pwa test in package scripts');

console.log(`PWA / privacy / Android checks passed: ${passed}`);
console.log('ALL PWA AND ANDROID CHECKS PASSED');
