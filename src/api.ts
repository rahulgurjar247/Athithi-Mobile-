import axios from 'axios';
import * as SecureStore from 'expo-secure-store';
import { API_BASE_URL, API_ORIGIN, HOST_IP, WEB_ORIGIN, getImageUrl } from './config';

export { API_BASE_URL, API_ORIGIN, HOST_IP, WEB_ORIGIN, getImageUrl };

console.log(`📱 [MOBILE API CONFIG] Configured API Base URL: ${API_BASE_URL}`);

export const api = axios.create({
  baseURL: API_BASE_URL,
  timeout: 30000,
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
