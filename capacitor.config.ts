import { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'it.bionicco.refezione',
  appName: 'Refezione Scolastica',
  webDir: 'www',
  server: {
    androidScheme: 'https'
  },
  plugins: {
    LocalNotifications: {
      smallIcon: "ic_stat_school_menu",
      iconColor: "#963D38",
      sound: "bubble.wav",
    },
    SplashScreen: {
      "launchShowDuration": 1000,
      "launchAutoHide": true,
      "androidScaleType": "CENTER_CROP",
      "splashImmersive": true,
      "backgroundColor": "#F5DFC6"
    }
  }
};

export default config;
