import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.rohwas.vms',
  appName: 'Vaccine Management System',
  webDir: 'android-web',
  android: {
    allowMixedContent: false
  }
};

export default config;
