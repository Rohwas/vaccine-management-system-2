# Android APK

The Android project builds the Vaccine Management System as an Android WebView app.

## Build

GitHub Actions runs **Build VMS Android Debug APK** on every push to `main`, or manually from the Actions tab using **Run workflow**.

The APK output is uploaded as the workflow artifact named `VMS-debug-apk` and is available for 30 days.

## Install

1. Download the `VMS-debug-apk` artifact ZIP from the successful GitHub Actions run.
2. Extract `app-debug.apk` from the ZIP.
3. Transfer the APK to the Android phone and open it.
4. If Android asks, allow installation from that file manager/browser, then install.

The app loads the live VMS website at https://vaccine-management-system-2.vercel.app/ and uses its existing online Supabase database. Internet access is required; this APK does not contain an offline copy of the database or application website.
