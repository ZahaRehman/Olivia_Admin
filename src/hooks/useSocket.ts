import { useEffect, useRef, useState, useCallback } from 'react';
import { socketService } from '../services/socket.service';
import { API_CONFIG } from '@/config/api';
import { getAccessToken } from '@/lib/tokenStorage';
import { logger } from '@/lib/logger';
import {
  MessageReceivedEvent,
  ConversationCreatedEvent,
  ConversationUpdatedEvent,
  SocketErrorEvent,
  JoinConversationResponse,
} from '../types/socket.types';

interface UseSocketOptions {
  tenantId?: string;
  authToken?: string;
  autoConnect?: boolean;
}

export const useSocket = (options: UseSocketOptions = {}) => {
  const { tenantId, authToken, autoConnect = true } = options;
  const [isConnected, setIsConnected] = useState(false);
  const [socketId, setSocketId] = useState<string | undefined>();
  const [error, setError] = useState<SocketErrorEvent | null>(null);
  const socketRef = useRef(socketService);

  useEffect(() => {
    if (!autoConnect) return;

    const token = authToken || getAccessToken();
    const targetTenantId = tenantId || API_CONFIG.TENANT_ID;

    if (!targetTenantId) {
      logger.warn('[useSocket] No tenant ID provided, cannot connect');
      setError({
        code: 'CONNECTION_ERROR',
        message: 'Tenant ID is required to connect to socket server',
      });
      setIsConnected(false);
      return;
    }

    logger.debug('[useSocket] Attempting to connect with tenant:', targetTenantId);

    // Set up connection change listener (will work once socket is created)
    const unsubscribe = socketRef.current.onConnectionChange((connected, socketId) => {
      logger.debug('[useSocket] Connection status changed:', { connected, socketId });
      setIsConnected(connected);
      setSocketId(socketId);
      if (connected) {
        setError(null);
      }
    });

    // Connect using Promise-based API
    socketRef.current
      .connect(targetTenantId, token || undefined)
      .then(() => {
        const connected = socketRef.current.isConnected();
        const id = socketRef.current.getSocketId();
        logger.debug('[useSocket] Connection successful:', { connected, socketId: id });
        setIsConnected(connected);
        setSocketId(id);
        setError(null);
      })
      .catch((err) => {
        logger.error('[useSocket] Connection error:', err);
        console.error('[useSocket] Connection failed:', err);
        setError({
          code: 'CONNECTION_ERROR',
          message: err.message || 'Failed to connect to socket server',
        });
        setIsConnected(false);
        setSocketId(undefined);
      });

    // Also update connection status periodically (for reconnections and initial state)
    const updateConnectionStatus = () => {
      const connected = socketRef.current.isConnected();
      const id = socketRef.current.getSocketId();
      setIsConnected(connected);
      setSocketId(id);
    };

    // Update immediately
    updateConnectionStatus();

    const interval = setInterval(updateConnectionStatus, 1000);

    return () => {
      clearInterval(interval);
      unsubscribe();
    };
  }, [tenantId, authToken, autoConnect]);

  const joinConversation = useCallback(async (conversationId: string) => {
    try {
      await socketRef.current.joinConversation(conversationId);
      return { conversationId } as JoinConversationResponse;
    } catch (err) {
      const error = err instanceof Error ? err : new Error('Failed to join conversation');
      throw error;
    }
  }, []);

  const leaveConversation = useCallback(async (conversationId: string) => {
    try {
      await socketRef.current.leaveConversation(conversationId);
    } catch (err) {
      logger.error('[useSocket] Failed to leave conversation:', err);
      // Don't throw - leaving is best effort
    }
  }, []);

  const onMessageReceived = useCallback((callback: (data: MessageReceivedEvent) => void) => {
    socketRef.current.onMessageReceived(callback);
    return () => {
      socketRef.current.off('message_received', callback);
    };
  }, []);

  const onConversationCreated = useCallback((callback: (data: ConversationCreatedEvent) => void) => {
    socketRef.current.onConversationCreated(callback);
    return () => {
      socketRef.current.off('conversation_created', callback);
    };
  }, []);

  const onConversationUpdated = useCallback((callback: (data: ConversationUpdatedEvent) => void) => {
    socketRef.current.onConversationUpdated(callback);
    return () => {
      socketRef.current.off('conversation_updated', callback);
    };
  }, []);

  const onError = useCallback((callback: (error: SocketErrorEvent) => void) => {
    socketRef.current.onError(callback);
    return () => {
      socketRef.current.off('error', callback);
    };
  }, []);

  useEffect(() => {
    const unsubscribe = socketRef.current.onError((error) => {
      setError(error);
    });

    return unsubscribe;
  }, []);

  return {
    isConnected,
    socketId,
    error,
    joinConversation,
    leaveConversation,
    onMessageReceived,
    onConversationCreated,
    onConversationUpdated,
    onError,
    disconnect: () => socketRef.current.disconnect(),
  };
};
