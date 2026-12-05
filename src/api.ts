import axios from 'axios';
import { Platform, NativeModules } from 'react-native';
import Constants from 'expo-constants';
import * as SecureStore from 'expo-secure-store';

// Dynamically determine host IP address for Expo / Mobile devices
const getHostIp = () => {
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    return window.location.hostname || 'localhost';
  }

  // 1. Try to get IP from Expo Constants (hostUri in Expo Go is typically <ip>:<port>)
  try {
    const hostUri = Constants.expoConfig?.hostUri 
      || (Constants as any)?.manifest?.debuggerHost 
      || (Constants as any)?.manifest2?.extra?.expoGo?.debuggerHost;
    if (hostUri) {
      const ip = hostUri.split(':')[0];
      if (ip) return ip;
    }
  } catch (e) {
    // ignore
  }

  // 2. Try to get IP from Expo / Metro packager script URL
  try {
    const scriptURL = NativeModules?.SourceCode?.scriptURL;
    if (scriptURL) {
      const parsed = scriptURL.split('://')[1]?.split('/')[0]?.split(':')[0];
      if (parsed) return parsed;
    }
  } catch (e) {
    // ignore
  }

  // 3. Default to current local network IP of the dev machine
  return '10.202.115.216';
};

export const HOST_IP = getHostIp();
export const API_BASE_URL = `http://${HOST_IP}:5000/api`;

console.log(`📱 [MOBILE API CONFIG] Configured API Base URL: ${API_BASE_URL} (Host: ${HOST_IP})`);

export const api = axios.create({
  baseURL: API_BASE_URL,
  timeout: 10000,
  withCredentials: true,
});

let token = '';
let activeHotelId = '';

export const setActiveHotelId = (id: string) => {
  activeHotelId = id || '';
};

export const getActiveHotelId = () => activeHotelId;
export const getAuthToken = () => token;

export const setAuthToken = (newToken: string) => {
  token = newToken;
  if (newToken) {
    SecureStore.setItemAsync('auth_token', newToken).catch(() => {});
  } else {
    SecureStore.deleteItemAsync('auth_token').catch(() => {});
  }
};

export const loadStoredToken = async (): Promise<string | null> => {
  try {
    return await SecureStore.getItemAsync('auth_token');
  } catch {
    return null;
  }
};

// Request logger interceptor
api.interceptors.request.use((config) => {
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  // Automatically scope tenant APIs to active selected hotel
  if (
    activeHotelId &&
    config.url &&
    (config.url.startsWith('/admin') || config.url.startsWith('/kitchen') || config.url.startsWith('/waiter')) &&
    !config.url.startsWith('/admin/hotels')
  ) {
    config.params = { ...(config.params || {}), hotelId: config.params?.hotelId || activeHotelId };
  }
  const fullUrl = `${config.baseURL || ''}${config.url || ''}`;
  console.log(`📤 [MOBILE REQ] ${config.method?.toUpperCase()} ${fullUrl}`, config.data || '');
  return config;
}, (error) => {
  console.error(`💥 [MOBILE REQ ERROR]`, error);
  return Promise.reject(error);
});

// Response logger interceptor
api.interceptors.response.use((response) => {
  console.log(`📥 [MOBILE RES] ${response.status} ${response.config.url}`, response.data);
  if (response.data && response.data.success === true && 'data' in response.data) {
    (response as any).meta = response.data.meta;
    response.data = response.data.data;
  }
  return response;
}, (error) => {
  if (error.response) {
    console.error(`❌ [MOBILE RES ERROR] ${error.response.status} ${error.config?.url}:`, error.response.data);
  } else if (error.request) {
    console.error(`❌ [MOBILE NETWORK ERROR] Cannot reach ${error.config?.baseURL || ''}${error.config?.url || ''}. Check if server is running and device is on same Wi-Fi!`, error.message);
  } else {
    console.error(`💥 [MOBILE UNKNOWN ERROR]`, error.message);
  }
  return Promise.reject(error);
});
