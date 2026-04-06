/**
 * useAuth Hook
 * Provides authentication state and methods throughout the application
 */

import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { login as loginService, logout as logoutService } from '@/services/authService';
import { isAuthenticated, getUser as getStoredUser } from '@/lib/tokenStorage';
import { logger } from '@/lib/logger';
import { ERROR_MESSAGES } from '@/lib/errorMessages';
import type { User } from '@/types/api';
import { ApiClientError } from '@/services/apiClient';

export interface UseAuthReturn {
  user: User | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  login: (email: string, password: string, tenantId?: string) => Promise<void>;
  logout: () => void;
  checkAuth: () => Promise<void>;
}

/**
 * Custom hook for authentication
 */
export function useAuth(): UseAuthReturn {
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const navigate = useNavigate();

  // Initialize auth state on mount
  useEffect(() => {
    const initializeAuth = async () => {
      try {
        if (isAuthenticated()) {
          const storedUser = getStoredUser();
          if (storedUser) {
            setUser(storedUser);
          }
        }
      } catch (error) {
        logger.error('Failed to initialize auth:', error);
      } finally {
        setIsLoading(false);
      }
    };

    initializeAuth();
  }, []);

  /**
   * Login function
   */
  const login = useCallback(async (
    email: string,
    password: string,
    tenantId?: string
  ): Promise<void> => {
    try {
      setIsLoading(true);
      const response = await loginService(email, password, tenantId);
      logger.debug('[useAuth] Login successful, user:', response.user);
      setUser(response.user);
    } catch (error) {
      logger.error('[useAuth] Login error:', error);
      setUser(null);
      if (error instanceof ApiClientError) {
        throw error;
      }
      throw new Error(ERROR_MESSAGES.LOGIN_FAILED);
    } finally {
      setIsLoading(false);
    }
  }, []);

  /**
   * Logout function
   */
  const logout = useCallback(() => {
    logoutService();
    setUser(null);
    navigate('/');
  }, [navigate]);

  /**
   * Check authentication status
   */
  const checkAuth = useCallback(async () => {
    try {
      setIsLoading(true);
      if (isAuthenticated()) {
        const storedUser = getStoredUser();
        if (storedUser) {
          setUser(storedUser);
        } else {
          setUser(null);
        }
      } else {
        setUser(null);
      }
    } catch (error) {
      logger.error('Auth check failed:', error);
      setUser(null);
    } finally {
      setIsLoading(false);
    }
  }, []);

  return {
    user,
    isLoading,
    isAuthenticated: !!user && isAuthenticated(),
    login,
    logout,
    checkAuth,
  };
}

