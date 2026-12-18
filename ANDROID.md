# TankForge Android app

TankForge is wrapped with Capacitor 8.7.1. The web app is bundled into the APK/AAB, so the app opens without a network connection. Cloud save still uses Supabase when the phone is online.

- App ID: `com.kfa21.tankforge`
- App name: `TankForge`
- Minimum Android: 7.0 (API 24)
- Target / compile Android: 16 (API 36)
- Web assets: `www/` (generated from `index.html`, `privacy.html`, `manifest.webmanifest`, `sw.js`, `assets/` and `src/`)

## Build on this computer (Windows, Android Studio)

1. Install Android Studio with the Android 16 (API 36) SDK and JDK 21 (Capacitor 8 compiles with Java 21; the Android Studio bundled JDK is fine).
2. In the project folder run:
   ```bash
   bun install
   bun run android:sync
   ```
3. Open the `android/` folder in Android Studio, or run from `android/`:
   ```bash
   gradlew.bat assembleDebug
   ```
   The debug APK is written to `android/app/build/outputs/apk/debug/app-debug.apk`.
4. Copy the debug APK to the phone and install it to test.

## GitHub Actions build

`.github/workflows/android.yml` runs on every push to `main` (and on manual dispatch). It installs Node 22, JDK 21 (needed by Capacitor 8's Java 21 compile options) and the Android 16 SDK packages, stages the web assets, runs `npx cap sync android`, then builds:

- `bundleRelease` — the Play Store App Bundle (AAB)
- `assembleDebug` — a debug APK for phone testing

Both are uploaded as workflow artifacts (`tankforge-aab` and `tankforge-debug-apk`).

### Add a signing key for a Play-ready AAB

Without secrets, the workflow builds an unsigned release AAB and a debug-signed APK. To produce a signed AAB, create an upload keystore once:

```bash
keytool -genkey -v -keystore tankforge-upload.jks -keyalg RSA -keysize 2048 -validity 10000 -alias tankforge
```

Base64-encode it (Git Bash):

```bash
base64 -w 0 tankforge-upload.jks > tankforge-upload.b64
```

In the GitHub repository, go to **Settings → Secrets and variables → Actions** and add four repository secrets:

| Secret | Value |
| --- | --- |
| `ANDROID_KEYSTORE_BASE64` | contents of `tankforge-upload.b64` |
| `ANDROID_KEYSTORE_PASSWORD` | keystore password |
| `ANDROID_KEY_ALIAS` | `tankforge` (or the alias you chose) |
| `ANDROID_KEY_PASSWORD` | key password (same as keystore password if you did) |

Keep the `.jks` file and passwords safe. Do not commit them. If you lose the upload key, Play Console can reset it only through the Play App Signing process.

Push to `main` or run the **Build Android App Bundle** workflow from the Actions tab. Download `tankforge-aab` from the run and upload the `.aab` to Google Play Console.

## PWA

The live site also installs as a PWA: `manifest.webmanifest` with PNG icons and `sw.js` caches the app shell for offline use. The service worker does not touch localStorage, saved projects or Supabase requests.

## Play Console checklist before upload

- Upload the signed AAB to **Internal testing** first and test on a phone.
- Set the privacy policy URL to `https://kfa21.github.io/Tanks/privacy.html`.
- Complete the Data safety form: the app stores account data (username, email) and saved projects in Supabase for app functionality; the owner can request deletion through the support link.
- Payments/billing are off. No billing library or in-app purchase is included.
