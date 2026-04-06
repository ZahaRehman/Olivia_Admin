/**
 * Token Storage Utility
 * Handles secure storage and retrieval of authentication tokens
 * 
 * Note: For production, consider using httpOnly cookies or sessionStorage
 * for better security against XSS attacks.
 */

import { logger } from './logger';

const ACCESS_TOKEN_KEY = 'accessToken';
const REFRESH_TOKEN_KEY = 'refreshToken';
const USER_KEY = 'user';

export interface StoredUser {
  id: string;
  email: string;
  metadata?: {
    firstName?: string;
    lastName?: string;
    emailVerified?: boolean;
    syncedAt?: string;
    [key: string]: unknown;
  };
  roles: string[];
  createdAt: string;
  updatedAt: string;
}

/**
 * Store access token
 */
export const setAccessToken = (token: string): void => {
  try {
    localStorage.setItem(ACCESS_TOKEN_KEY, token);
  } catch (error) {
    logger.error('Failed to store access token:', error);
  }
};

/**
 * Get access token
 */
export const getAccessToken = (): string | null => {
  try {
    return localStorage.getItem(ACCESS_TOKEN_KEY);
  } catch (error) {
    logger.error('Failed to retrieve access token:', error);
    return null;
  }
};

/**
 * Store refresh token
 */
export const setRefreshToken = (token: string): void => {
  try {
    localStorage.setItem(REFRESH_TOKEN_KEY, token);
  } catch (error) {
    logger.error('Failed to store refresh token:', error);
  }
};

/**
 * Get refresh token
 */
export const getRefreshToken = (): string | null => {
  try {
    return localStorage.getItem(REFRESH_TOKEN_KEY);
  } catch (error) {
    logger.error('Failed to retrieve refresh token:', error);
    return null;
  }
};

/**
 * Store user data
 */
export const setUser = (user: StoredUser): void => {
  try {
    localStorage.setItem(USER_KEY, JSON.stringify(user));
  } catch (error) {
    logger.error('Failed to store user data:', error);
  }
};

/**
 * Get user data
 */
export const getUser = (): StoredUser | null => {
  try {
    const userStr = localStorage.getItem(USER_KEY);
    if (!userStr) return null;
    return JSON.parse(userStr) as StoredUser;
  } catch (error) {
    logger.error('Failed to retrieve user data:', error);
    return null;
  }
};

/**
 * Clear all authentication data
 */
export const clearAuthData = (): void => {
  try {
    localStorage.removeItem(ACCESS_TOKEN_KEY);
    localStorage.removeItem(REFRESH_TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
  } catch (error) {
    logger.error('Failed to clear auth data:', error);
  }
};

/**
 * Check if user is authenticated
 */
export const isAuthenticated = (): boolean => {
  return !!getAccessToken() && !!getUser();
};

