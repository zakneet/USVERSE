import type { ExpoConfig } from 'expo/config';

const config: ExpoConfig = {
  name: 'USVERSE',
  slug: 'usverse',
  version: '1.0.0',
  orientation: 'default',
  icon: './assets/images/icon.png',
  scheme: 'usverse',
  userInterfaceStyle: 'automatic',
  ios: {
    bundleIdentifier: process.env.IOS_BUNDLE_ID ?? 'app.usverse',
    supportsTablet: true,
    infoPlist: {
      NSLocationWhenInUseUsageDescription: 'USVERSE uses your location only when you choose to pin a memory folder to the place you are visiting.',
      NSPhotoLibraryUsageDescription: 'Choose photos and videos to keep in your shared memory folders.',
      NSCameraUsageDescription: 'Capture photos and videos for your memory folders.',
      NSMicrophoneUsageDescription: 'Record voice notes and video sound for your memories.',
    },
  },
  android: {
    package: process.env.ANDROID_PACKAGE ?? 'app.usverse',
    adaptiveIcon: {
      backgroundColor: '#FFF6EC',
      foregroundImage: './assets/images/android-icon-foreground.png',
      backgroundImage: './assets/images/android-icon-background.png',
      monochromeImage: './assets/images/android-icon-monochrome.png',
    },
    permissions: ['ACCESS_COARSE_LOCATION', 'ACCESS_FINE_LOCATION', 'POST_NOTIFICATIONS'],
    blockedPermissions: ['ACCESS_BACKGROUND_LOCATION'],
    config: { googleMaps: { apiKey: process.env.GOOGLE_MAPS_ANDROID_KEY } },
    predictiveBackGestureEnabled: false,
  },
  web: { output: 'single', favicon: './assets/images/favicon.png', bundler: 'metro' },
  plugins: [
    'expo-router',
    ['expo-splash-screen', { backgroundColor: '#FFFBF6', image: './assets/images/splash-icon.png', imageWidth: 96, dark: { backgroundColor: '#160E1A' } }],
    'expo-localization',
    'expo-secure-store',
    ['expo-location', { locationWhenInUsePermission: 'USVERSE uses your location only when you pin a memory to a place.' }],
    ['expo-image-picker', { photosPermission: 'Choose photos and videos for your memory folders.', cameraPermission: 'Capture photos and videos for your memories.' }],
    ['expo-notifications', { color: '#B4386A' }],
    ['expo-audio', { microphonePermission: 'Record voice notes for your letters and memory folders, only when you tap the microphone.', enableBackgroundPlayback: false }],
    'expo-video',
    'expo-sharing',
  ],
  // EXPO_BASE_URL is set when the web build is served from a sub-path, such as GitHub Pages (/USVERSE).
  experiments: { typedRoutes: true, reactCompiler: true, ...(process.env.EXPO_BASE_URL ? { baseUrl: process.env.EXPO_BASE_URL } : {}) },
  extra: { router: {}, eas: { projectId: process.env.EAS_PROJECT_ID } },
};

export default config;
