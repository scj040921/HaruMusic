import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.haruapps.harumusic',
  appName: 'HaruMusic',
  webDir: 'out/renderer',
  server: {
    androidScheme: 'https'
  },
  android: {
    backgroundColor: '#050508',
    // The embedded Node API is loopback-only HTTP. The Android network security
    // config below keeps cleartext enabled for localhost/127.0.0.1 only.
    allowMixedContent: process.env.CAPACITOR_ALLOW_MIXED_CONTENT === '1'
  },
  plugins: {
    // HaruBack owns in-app navigation. At the root Android handles back-to-home.
    App: { disableBackButtonHandler: true },
    SystemBars: { insetsHandling: 'disable' },
    Nodejs: {
      nodeDir: 'nodejs',
      startMode: 'manual'
    },
    StatusBar: {
      overlaysWebView: true,
      backgroundColor: '#00000000'
    }
  }
};

export default config;
