import { Platform, NativeModules } from 'react-native';
import Constants from 'expo-constants';

/**
 * SINGLE SOURCE OF TRUTH FOR ALL MOBILE APP URLS
 * -----------------------------------------------------------
 * Update ONLY this file (or mobile/.env) if your backend/web domain changes.
 * - Release/APK builds always use LIVE URLs (unless overridden via EXPO_PUBLIC_*).
 * - In local Expo dev, keep `USE_LOCAL_IN_DEV = false` to test live Render backend,
 *   or flip to `true` to hit your PC's local server (port 5000 / 5173).
 */
export const USE_LOCAL_IN_DEV = false;

export const LIVE_API_ORIGIN = 'https://athithi-backend.onrender.com';
export const LIVE_WEB_ORIGIN = 'https://athithi.alphacomrade.in';

const getLocalHostIp = (): string => {
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    return window.location.hostname || 'localhost';
  }
  try {
    const hostUri =
      Constants.expoConfig?.hostUri ||
      (Constants as any)?.manifest?.debuggerHost ||
      (Constants as any)?.manifest2?.extra?.expoGo?.debuggerHost;
    if (hostUri) {
      const ip = String(hostUri).split(':')[0];
      if (ip) return ip;
    }
  } catch {
    // ignore
  }
  try {
    const scriptURL = NativeModules?.SourceCode?.scriptURL;
    if (scriptURL) {
      const parsed = String(scriptURL).split('://')[1]?.split('/')[0]?.split(':')[0];
      if (parsed) return parsed;
    }
  } catch {
    // ignore
  }
  return 'localhost';
};

export const HOST_IP = getLocalHostIp();

const envApi = (process.env.EXPO_PUBLIC_API_URL || '').trim().replace(/\/+$/, '').replace(/\/api$/i, '');
const envWeb = (process.env.EXPO_PUBLIC_WEB_URL || '').trim().replace(/\/+$/, '');

const useLocalNow = typeof __DEV__ !== 'undefined' && __DEV__ && USE_LOCAL_IN_DEV;

export const API_ORIGIN = envApi || (useLocalNow ? `http://${HOST_IP}:5000` : LIVE_API_ORIGIN);
export const API_BASE_URL = `${API_ORIGIN}/api`;
export const WEB_ORIGIN = envWeb || (useLocalNow ? `http://${HOST_IP}:5173` : LIVE_WEB_ORIGIN);

console.log(`🔧 [MOBILE ENV] __DEV__=${typeof __DEV__ !== 'undefined' ? __DEV__ : 'undef'} USE_LOCAL=${USE_LOCAL_IN_DEV} HOST_IP=${HOST_IP} -> ${API_ORIGIN}`);

export function getImageUrl(url?: string): string {
  if (!url) return '';
  if (url.startsWith('http://') || url.startsWith('https://') || url.startsWith('data:')) {
    return url;
  }
  return `${API_ORIGIN}${url.startsWith('/') ? '' : '/'}${url}`;
}
