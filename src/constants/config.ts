import { NativeModules, Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

const PRODUCTION_API_URL = 'https://cwa-backend.onrender.com/api';
const TUNNEL_LHR_URL = 'https://ce241be0529ecb.app.lhr.life/api';
const TUNNEL_LOCA_URL = 'https://little-forks-sing.loca.lt/api';
const TUNNEL_CF_URL = 'https://habits-laundry-metal-material.trycloudflare.com/api';
const TUNNEL_CF_URL_ALT = 'https://limit-electoral-photographic-ooo.trycloudflare.com/api';
const LOCAL_URL = 'http://127.0.0.1:5001/api';
const DEV_LAN_URL = 'http://172.168.4.203:5001/api';
const DEV_LAN_URL_ALT = 'http://172.168.7.186:5001/api';
const USB_URL = 'http://169.254.33.184:5001/api';
const EMULATOR_URL = 'http://10.0.2.2:5001/api';

const FASTEST_URL_KEY = '@crackwithai_fastest_api_url_v6';

// Shared production backend for Mobile and Web release builds.
export const CANDIDATE_URLS: string[] = [];

export function isDevRuntime(): boolean {
  if (typeof __DEV__ !== 'undefined') {
    return Boolean(__DEV__);
  }
  return typeof process !== 'undefined' ? process.env?.NODE_ENV !== 'production' : false;
}

export function isProductionApiUrl(url: string | null | undefined): boolean {
  return Boolean(url && url.trim().toLowerCase().includes('cwa-backend.onrender.com'));
}

export function resolveConfiguredDevUrl(overrideUrl?: string): string | null {
  const raw = (
    overrideUrl ??
    (typeof process !== 'undefined' ? process.env?.EXPO_PUBLIC_API_URL : undefined) ??
    ''
  ).trim();
  if (!raw || !/^https?:\/\/.+/i.test(raw)) {
    return null;
  }
  return raw.replace(/\/+$/, '');
}

export function getApiBaseUrlConfigError(): string | null {
  if (!isDevRuntime()) {
    return null;
  }
  const configured = resolveConfiguredDevUrl();
  if (!configured) {
    return '[Config] Development API URL is not configured. Set EXPO_PUBLIC_API_URL to an isolated local or staging backend URL (e.g. http://127.0.0.1:5001/api). Refusing to fall back to production in development.';
  }
  if (isProductionApiUrl(configured)) {
    return '[Config] Refusing to point a development build at the production API. Set EXPO_PUBLIC_API_URL to an isolated local or staging backend URL.';
  }
  return null;
}

export function getOptionalApiBaseUrl(): string {
  if (!isDevRuntime()) {
    return PRODUCTION_API_URL;
  }
  const configured = resolveConfiguredDevUrl();
  if (!configured || isProductionApiUrl(configured)) {
    return '';
  }
  return configured;
}

let dynamicApiBaseUrl: string | null = isDevRuntime() ? resolveConfiguredDevUrl() : PRODUCTION_API_URL;

export const setDynamicApiBaseUrl = (url: string | null) => {
  if (!isDevRuntime()) {
    dynamicApiBaseUrl = PRODUCTION_API_URL;
    return;
  }
  const trimmed = url ? url.trim().replace(/\/+$/, '') : '';
  dynamicApiBaseUrl = trimmed && !isProductionApiUrl(trimmed) ? trimmed : resolveConfiguredDevUrl();
};

export const probeFastestApiUrl = async (_force: boolean = false): Promise<string> => {
  return getDevApiBaseUrl();
};

export const getAlternateApiBaseUrl = (_currentUrl: string): string | null => {
  return null;
};

export const getDevApiBaseUrl = (): string => {
  if (!isDevRuntime()) {
    return PRODUCTION_API_URL;
  }

  const configError = getApiBaseUrlConfigError();
  if (configError) {
    throw new Error(configError);
  }

  return resolveConfiguredDevUrl() as string;
};

// Environment & App Configuration
export const CONFIG = {
  get API_BASE_URL(): string {
    return getDevApiBaseUrl();
  },
  TIMEOUT: 10000,
  STORAGE_KEYS: {
    AUTH_TOKEN: '@crackwithai_auth_token',
    USER_DATA: '@crackwithai_user_data',
    SUBSCRIPTION_STATUS: '@crackwithai_subscription_status',
    LANGUAGE: '@crackwithai_user_language',
    SETTINGS: '@crackwithai_settings',
    FASTEST_API_URL: FASTEST_URL_KEY,
  },
};

export const getPublicCertificateUrl = (code: string): string => {
  const base = (getOptionalApiBaseUrl() || PRODUCTION_API_URL).replace(/\/api\/?$/, '');
  return `${base}/verify/${encodeURIComponent(code)}`;
};

export const getPublicCertificatePdfUrl = (code: string): string => {
  const base = (getOptionalApiBaseUrl() || PRODUCTION_API_URL).replace(/\/api\/?$/, '');
  return `${base}/verify/${encodeURIComponent(code)}/pdf`;
};
