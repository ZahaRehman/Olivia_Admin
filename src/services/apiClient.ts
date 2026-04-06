/**
 * Base API Client
 * Provides a centralized HTTP client with error handling and token management
 */

import { API_CONFIG, getApiUrl } from '@/config/api';
import { getAccessToken, clearAuthData } from '@/lib/tokenStorage';
import { logger } from '@/lib/logger';
import { ERROR_MESSAGES, getErrorMessage } from '@/lib/errorMessages';
import { isTokenExpired } from '@/lib/jwtUtils';
import type { ApiError } from '@/types/api';

export interface RequestOptions extends RequestInit {
  requireAuth?: boolean;
  tenantId?: string;
  timeout?: number;
  signal?: AbortSignal;
}

/**
 * Handle token expiration by clearing auth data and redirecting to login
 */
function handleTokenExpiration(): void {
  logger.warn('[apiClient] Token expired or invalid, redirecting to login');
  clearAuthData();
  
  // Redirect to login page
  // Use window.location to ensure a full page reload and clear any React state
  if (window.location.pathname !== '/') {
    window.location.href = '/';
  }
}

/**
 * Custom error class for API errors
 */
export class ApiClientError extends Error {
  constructor(
    message: string,
    public statusCode?: number,
    public errors?: Record<string, string[]>
  ) {
    super(message);
    this.name = 'ApiClientError';
  }
}

/**
 * Make an API request
 */
export async function apiRequest<T = unknown>(
  endpoint: string,
  options: RequestOptions = {}
): Promise<T> {
  const {
    requireAuth = false,
    tenantId = API_CONFIG.TENANT_ID,
    timeout = API_CONFIG.REQUEST_TIMEOUT,
    signal: externalSignal,
    headers = {},
    ...fetchOptions
  } = options;

  // Validate configuration
  if (!API_CONFIG.BASE_URL) {
    throw new ApiClientError('API base URL is not configured. Please set VITE_API_BASE_URL in your .env file.');
  }

  if (!tenantId) {
    throw new ApiClientError('Tenant ID is not configured. Please set VITE_TENANT_ID in your .env file.');
  }

  const url = getApiUrl(endpoint);

  // Prepare headers
  const requestHeaders: HeadersInit = {
    'Content-Type': 'application/json',
    ...headers,
  };

  // Add tenant ID header
  requestHeaders['X-Tenant-Id'] = tenantId;

  // Add authorization header if required
  if (requireAuth) {
    const token = getAccessToken();
    if (!token) {
      handleTokenExpiration();
      throw new ApiClientError(ERROR_MESSAGES.NO_TOKEN, 401);
    }
    
    // Check if token is expired before making the request
    if (isTokenExpired()) {
      handleTokenExpiration();
      throw new ApiClientError(ERROR_MESSAGES.UNAUTHORIZED, 401);
    }
    
    requestHeaders['Authorization'] = `Bearer ${token}`;
  }

  // Create abort controller for timeout
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeout);

  // Combine external signal with timeout signal
  const combinedSignal = externalSignal
    ? (() => {
        const combined = new AbortController();
        externalSignal.addEventListener('abort', () => combined.abort());
        controller.signal.addEventListener('abort', () => combined.abort());
        return combined.signal;
      })()
    : controller.signal;

  try {
    logger.api(`Making ${fetchOptions.method || 'GET'} request to: ${url}`);

    const response = await fetch(url, {
      ...fetchOptions,
      headers: requestHeaders,
      signal: combinedSignal,
    });

    clearTimeout(timeoutId);

    logger.api(`Response status: ${response.status} ${response.statusText}`);

    // Handle non-JSON responses
    const contentType = response.headers.get('content-type');
    const isJson = contentType?.includes('application/json');

    let data: unknown;
    if (isJson) {
      data = await response.json();
      logger.debug('[apiClient] Response data:', data);
    } else {
      const text = await response.text();
      data = text ? { message: text } : {};
      logger.debug('[apiClient] Response text:', text);
    }

    // Handle error responses
    if (!response.ok) {
      const errorData = data as { message?: string; errors?: Record<string, string[]> };
      logger.error('[apiClient] Error response:', errorData);
      
      // Handle 401 Unauthorized - token expired or invalid
      if (response.status === 401) {
        handleTokenExpiration();
      }
      
      const errorMessage = errorData.message || getErrorMessage(response.status);
      throw new ApiClientError(
        errorMessage,
        response.status,
        errorData.errors
      );
    }

    return data as T;
  } catch (error) {
    clearTimeout(timeoutId);

    if (error instanceof ApiClientError) {
      throw error;
    }

    // Handle abort (timeout or cancellation)
    if (error instanceof Error && error.name === 'AbortError') {
      if (controller.signal.aborted) {
        throw new ApiClientError('Request timeout. Please try again.', 408);
      }
      throw new ApiClientError('Request was cancelled.', 0);
    }

    // Handle network errors
    if (error instanceof TypeError && error.message === 'Failed to fetch') {
      logger.error('[apiClient] Network error - CORS or connection issue');
      throw new ApiClientError(ERROR_MESSAGES.CORS_ERROR, 0);
    }

    // Re-throw unknown errors
    throw new ApiClientError(
      error instanceof Error ? error.message : ERROR_MESSAGES.NETWORK_ERROR
    );
  }
}

/**
 * POST request helper
 */
export async function apiPost<T = unknown>(
  endpoint: string,
  data?: unknown,
  options?: RequestOptions
): Promise<T> {
  return apiRequest<T>(endpoint, {
    ...options,
    method: 'POST',
    body: data ? JSON.stringify(data) : undefined,
  });
}

/**
 * GET request helper
 */
export async function apiGet<T = unknown>(
  endpoint: string,
  options?: RequestOptions
): Promise<T> {
  return apiRequest<T>(endpoint, {
    ...options,
    method: 'GET',
  });
}

/**
 * PUT request helper
 */
export async function apiPut<T = unknown>(
  endpoint: string,
  data?: unknown,
  options?: RequestOptions
): Promise<T> {
  return apiRequest<T>(endpoint, {
    ...options,
    method: 'PUT',
    body: data ? JSON.stringify(data) : undefined,
  });
}

/**
 * DELETE request helper
 */
export async function apiDelete<T = unknown>(
  endpoint: string,
  options?: RequestOptions
): Promise<T> {
  return apiRequest<T>(endpoint, {
    ...options,
    method: 'DELETE',
  });
}

