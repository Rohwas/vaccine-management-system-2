# VMS Android build setup

Android package ID: `com.rohwas.vms`

The Android app packages the current VMS HTML interface in a Capacitor 8 native Android shell. The existing Vercel website and Supabase backend are not changed.

## Build the APK and AAB

1. Open the GitHub repository and select branch `android-capacitor-v9`.
2. Open **Actions**.
3. Select **Android APK and Play Store bundle**.
4. Select **Run workflow**.
5. When the run completes, open its summary and download **VMS-Android-builds**.

The archive contains:
- `app-debug.apk`: installable test APK.
- `app-release.aab`: unsigned release bundle output.

## Before Google Play publication

The AAB must be signed with a private upload key. Do not upload an unsigned AAB. Create and back up an upload keystore, configure release signing in the generated Android project, and keep the keystore and passwords in GitHub Actions secrets only. Never commit signing files, PINs, Supabase keys, or other secrets.

Google Play Console registration, app listing, privacy policy, data safety declarations, screenshots, content rating, and testing requirements must also be completed before publication.

## Technical requirements

- Capacitor 9
- Android target / compile SDK 36
- Minimum Android API 24 (Android 7)
- Node.js 24 and Java 21 in CI
- App ID: `com.rohwas.vms`

The app uses the existing Supabase backend over HTTPS. The existing web app, authentication model, and Vercel deployment remain unchanged.
