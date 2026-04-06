/**
 * Logger Utility
 * Provides environment-aware logging functionality
 */

const isDevelopment = import.meta.env.DEV;
const enableLogging = import.meta.env.VITE_ENABLE_LOGGING === 'true' || isDevelopment;

/**
 * Logger utility for development and production
 */
export const logger = {
  /**
   * Log informational messages (only in development)
   */
  log: (...args: unknown[]): void => {
    if (enableLogging) {
      console.log(...args);
    }
  },

  /**
   * Log error messages (always in development, configurable in production)
   */
  error: (...args: unknown[]): void => {
    if (enableLogging || isDevelopment) {
      console.error(...args);
    }
  },

  /**
   * Log warning messages (always in development, configurable in production)
   */
  warn: (...args: unknown[]): void => {
    if (enableLogging || isDevelopment) {
      console.warn(...args);
    }
  },

  /**
   * Log debug messages (only in development)
   */
  debug: (...args: unknown[]): void => {
    if (isDevelopment) {
      console.debug(...args);
    }
  },

  /**
   * Log API requests/responses (only in development)
   */
  api: (message: string, data?: unknown): void => {
    if (isDevelopment) {
      console.log(`[API] ${message}`, data || '');
    }
  },
};

