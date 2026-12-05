import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "com.alexfitnesshub.app",
  appName: "ALEXFITNESSHUB",
  webDir: "dist",
  backgroundColor: "#ffffff",
  ios: {
    contentInset: "automatic",
    scrollEnabled: true,
    allowsLinkPreview: false,
    backgroundColor: "#ffffff"
  },
  android: {
    allowMixedContent: false,
    backgroundColor: "#ffffff",
    captureInput: true
  },
  plugins: {
    SplashScreen: {
      launchShowDuration: 1200,
      launchAutoHide: true,
      backgroundColor: "#090d16",
      showSpinner: false,
      splashFullScreen: true,
      splashImmersive: true
    },
    StatusBar: {
      style: "LIGHT",
      backgroundColor: "#ffffff",
      overlaysWebView: false
    },
    LocalNotifications: {
      iconColor: "#E53935"
    },
    FirebaseAuthentication: {
      skipNativeAuth: false,
      providers: ["apple.com", "google.com"]
    }
  }
};

export default config;
