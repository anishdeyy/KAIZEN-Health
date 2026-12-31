import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "com.kaizen.health",
  appName: "KAIZEN",
  webDir: "public",
  server: {
    url: "https://kaizen-health-six.vercel.app",
    cleartext: false,
    allowNavigation: [
      "kaizen-health-six.vercel.app",
      "ryulpiqvxmapsenqbimk.supabase.co",
    ],
  },
  plugins: {
    SplashScreen: {
      launchShowDuration: 300,
      launchAutoHide: true,
      launchFadeOutDuration: 150,
      backgroundColor: "#0B0B0C",
    },
  },
  android: {
    useLegacyBridge: true,
  },
};

export default config;
