/**
 * Error Messages
 * Centralized error message constants
 */

export const ERROR_MESSAGES = {
  NETWORK_ERROR: 'Network error. Please check your connection and try again.',
  UNAUTHORIZED: 'Your session has expired. Please login again.',
  FORBIDDEN: 'You do not have permission to perform this action.',
  NOT_FOUND: 'The requested resource was not found.',
  SERVER_ERROR: 'Server error. Please try again later.',
  INVALID_CREDENTIALS: 'Invalid email or password.',
  INVALID_FORMAT: 'Invalid email format or missing fields.',
  TENANT_NOT_FOUND: 'Tenant not found. Please contact support.',
  LOGIN_FAILED: 'Login failed. Please try again.',
  NO_TOKEN: 'No access token available. Please login.',
  CORS_ERROR: 'Network error. Please check your connection and try again. If this persists, check CORS settings on the backend.',
} as const;

/**
 * Get user-friendly error message based on status code
 */
export function getErrorMessage(statusCode?: number, defaultMessage?: string): string {
  if (!statusCode) {
    return defaultMessage || ERROR_MESSAGES.NETWORK_ERROR;
  }

  switch (statusCode) {
    case 400:
      return ERROR_MESSAGES.INVALID_FORMAT;
    case 401:
      return ERROR_MESSAGES.INVALID_CREDENTIALS;
    case 403:
      return ERROR_MESSAGES.FORBIDDEN;
    case 404:
      return ERROR_MESSAGES.TENANT_NOT_FOUND;
    case 500:
    case 502:
    case 503:
      return ERROR_MESSAGES.SERVER_ERROR;
    default:
      return defaultMessage || ERROR_MESSAGES.NETWORK_ERROR;
  }
}

