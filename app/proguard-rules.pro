# Preserve methods exposed to JavaScript through the WebView bridge.
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}
-keep class com.rohwas.vms.MainActivity$VmsNativeSecurity { *; }
