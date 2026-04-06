/**
 * Authentication Service
 * Handles all authentication-related API calls
 */

import { apiPost } from './apiClient';
import { setAccessToken, setRefreshToken, setUser, clearAuthData, getUser } from '@/lib/tokenStorage';
import type { LoginRequest, LoginResponse, User } from '@/types/api';

/**
 * Login with email and password
 */
export async function login(
  email: string,
  password: string,
  tenantId?: string
): Promise<LoginResponse> {
  const loginData: LoginRequest = {
    email: email.trim().toLowerCase(),
    password,
  };

  try {
    const response = await apiPost<LoginResponse>(
      'auth/login',
      loginData,
      { tenantId }
    );

    // Store tokens and user data securely in localStorage
    setAccessToken(response.accessToken);
    setRefreshToken(response.refreshToken);
    setUser(response.user);

    return response;
  } catch (error) {
    // Clear any existing auth data on login failure
    clearAuthData();
    throw error;
  }
}

/**
 * Logout (clears local storage)
 */
export function logout(): void {
  clearAuthData();
}

/**
 * Get current user from storage
 */
export function getCurrentUser(): User | null {
  return getUser();
}

