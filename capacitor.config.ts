import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "com.alexfitnesshub.app",
  appName: "ALEXFITNESSHUB",
  webDir: "dist",
  backgroundColor: "#080808",
  ios: {
    contentInset: "automatic",
    scrollEnabled: true,
    allowsLinkPreview: false,
    backgroundColor: "#080808"
  },
  android: {
    allowMixedContent: false,
    backgroundColor: "#080808",
    captureInput: true
  },
  plugins: {
    SplashScreen: {
      launchShowDuration: 1200,
      launchAutoHide: true,
      backgroundColor: "#080808",
      showSpinner: false,
      splashFullScreen: true,
      splashImmersive: true
    },
    StatusBar: {
      style: "DARK",
      backgroundColor: "#080808",
      overlaysWebView: false
    },
    Keyboard: {
      resize: "body",
      style: "DARK",
      resizeOnFullScreen: true
    },
    LocalNotifications: {
      iconColor: "#E10600"
    },
    FirebaseMessaging: {
      presentationOptions: ["badge", "sound", "alert"]
    },
    FirebaseAuthentication: {
      skipNativeAuth: false,
      providers: ["apple.com", "google.com"]
    }
  }
};

export default config;
