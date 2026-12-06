export const DEFAULT_API_BASE_URL =
  process.env.EXPO_PUBLIC_API_BASE_URL?.replace(/\/+$/, '') || 'http://localhost:8787';

export const DEFAULT_API_KEY = process.env.EXPO_PUBLIC_API_KEY?.trim() || '';
