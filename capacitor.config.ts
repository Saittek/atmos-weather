import type { CapacitorConfig } from '@capacitor/cli'

/**
 * Solara iOS / native shell config.
 * App Store bundle ID — change before shipping if you own a different domain/org.
 */
const config: CapacitorConfig = {
  appId: 'com.solara.weather',
  appName: 'Solara',
  webDir: 'dist',
  server: {
    // Production: app loads from bundled dist/
    // For live reload on device (Mac only):
    // androidScheme: 'https',
    // url: 'http://YOUR_LAN_IP:5173',
    androidScheme: 'https',
    iosScheme: 'https',
    cleartext: false,
  },
  plugins: {
    SplashScreen: {
      // Hand off quickly to the in-app launch animation (src/redesign/IntroSplash)
      launchShowDuration: 400,
      launchAutoHide: true,
      backgroundColor: '#060a22',
      showSpinner: false,
      androidSplashResourceName: 'splash',
      splashFullScreen: true,
      splashImmersive: true,
    },
    StatusBar: {
      style: 'DARK',
      backgroundColor: '#0b1220',
    },
    Keyboard: {
      resize: 'body',
      resizeOnFullScreen: true,
    },
    Geolocation: {
      // iOS permission strings are also set in Info.plist via config below
    },
  },
  ios: {
    // never: WebView fills the screen; CSS env(safe-area-inset-*) places chrome below the cutout
    contentInset: 'never',
    preferredContentMode: 'mobile',
    backgroundColor: '#060a22',
    scheme: 'Solara',
  },
}

export default config
