/**
 * JWT Utility Functions
 * Helper functions to decode and extract data from JWT tokens
 */

import { getAccessToken } from './tokenStorage';

interface JWTPayload {
  groups?: string[];
  roles?: string[];
  exp?: number; // JWT expiration timestamp
  [key: string]: unknown;
}

/**
 * Decode JWT token (base64 decode without verification)
 * Note: This does NOT verify the token signature - only decodes it
 */
function decodeJWT(token: string): JWTPayload | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) {
      return null;
    }

    const payload = parts[1];
    const decoded = atob(payload.replace(/-/g, '+').replace(/_/g, '/'));
    return JSON.parse(decoded) as JWTPayload;
  } catch (error) {
    console.error('Failed to decode JWT:', error);
    return null;
  }
}

/**
 * Check if user has admin role from JWT token
 * Checks both roles and groups arrays in the token payload
 */
export function hasAdminRole(): boolean {
  const token = getAccessToken();
  if (!token) {
    return false;
  }

  const payload = decodeJWT(token);
  if (!payload) {
    return false;
  }

  // Check groups array for admin
  if (payload.groups) {
    const hasAdminInGroups = payload.groups.some(
      (group: string) => 
        group === 'admin' || 
        group === 'ADMIN' ||
        group.includes('admin') ||
        group.includes('ADMIN')
    );
    if (hasAdminInGroups) {
      return true;
    }
  }

  // Check roles array for admin
  if (payload.roles) {
    const hasAdminInRoles = payload.roles.some(
      (role: string) => 
        role === 'admin' || 
        role === 'ADMIN' ||
        role.includes('admin') ||
        role.includes('ADMIN')
    );
    if (hasAdminInRoles) {
      return true;
    }
  }

  return false;
}

/**
 * Get groups from JWT token
 */
export function getGroupsFromToken(): string[] {
  const token = getAccessToken();
  if (!token) {
    return [];
  }

  const payload = decodeJWT(token);
  return payload?.groups || [];
}

/**
 * Check if JWT token is expired
 * Returns true if token is expired or invalid, false otherwise
 */
export function isTokenExpired(): boolean {
  const token = getAccessToken();
  if (!token) {
    return true;
  }

  const payload = decodeJWT(token);
  if (!payload) {
    return true;
  }

  // Check if token has expiration claim
  if (payload.exp) {
    // exp is in seconds, convert to milliseconds
    const expirationTime = payload.exp * 1000;
    const currentTime = Date.now();
    
    // Add a small buffer (5 seconds) to account for clock skew
    return currentTime >= (expirationTime - 5000);
  }

  // If no expiration claim, assume token is valid (but this is unusual)
  return false;
}

