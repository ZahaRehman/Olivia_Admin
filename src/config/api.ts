
// Validate required environment variables
const requiredEnvVars = {
  VITE_API_BASE_URL: import.meta.env.VITE_API_BASE_URL,
  VITE_TENANT_ID: import.meta.env.VITE_TENANT_ID,
};

// Check for missing required variables in production
if (import.meta.env.PROD) {
  const missing = Object.entries(requiredEnvVars)
    .filter(([_, value]) => !value)
    .map(([key]) => key);
  
  if (missing.length > 0) {
    console.error(`Missing required environment variables: ${missing.join(', ')}`);
  }
}

export const API_CONFIG = {
  BASE_URL: import.meta.env.VITE_API_BASE_URL || '',
  API_PREFIX: '/api',
  TENANT_ID: import.meta.env.VITE_TENANT_ID || '',
  REQUEST_TIMEOUT: 30000, // 30 seconds
  CLAIM_LINK_BASE_URL: import.meta.env.VITE_CLAIM_LINK_BASE_URL || 'http://localhost:8082',
} as const;

export const getApiUrl = (endpoint: string): string => {
  const baseUrl = API_CONFIG.BASE_URL.replace(/\/$/, '');
  const prefix = API_CONFIG.API_PREFIX.replace(/^\//, '').replace(/\/$/, '');
  const path = endpoint.replace(/^\//, '');
  return `${baseUrl}/${prefix}/${path}`;
};

