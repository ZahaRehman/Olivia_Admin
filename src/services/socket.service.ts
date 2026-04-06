import { io, Socket } from 'socket.io-client';
import { API_CONFIG } from '@/config/api';
import { logger } from '@/lib/logger';
import type {
  MessageReceivedEvent,
  ConversationCreatedEvent,
  ConversationUpdatedEvent,
  SocketErrorEvent,
  JoinConversationResponse,
} from '@/types/socket.types';

class SocketService {
  private socket: Socket | null = null;
  private tenantId: string | null = null;
  private authToken: string | null = null;
  private reconnectAttempts = 0;
  private maxReconnectAttempts = 5;
  private connectionChangeCallbacks: Set<(connected: boolean, socketId?: string) => void> = new Set();

  /**
   * Connect to the Socket.IO server
   * Returns a Promise that resolves when connected
   */
  connect(tenantId: string, authToken?: string): Promise<void> {
    return new Promise((resolve, reject) => {
      // If already connected with same tenant, resolve immediately
    if (this.socket?.connected && this.tenantId === tenantId) {
        logger.debug('[SocketService] Already connected with same tenant');
        resolve();
        return;
    }

    // If socket exists but not connected or different tenant, disconnect first
    if (this.socket) {
      logger.debug('[SocketService] Disconnecting existing socket before reconnecting');
      this.socket.disconnect();
      this.socket = null;
    }

    this.tenantId = tenantId;
    this.authToken = authToken || null;

      // Use API base URL for socket connection
      // Remove /api suffix if present and normalize trailing slashes
      const socketUrl = API_CONFIG.BASE_URL || 'http://localhost:3000';
      if (!socketUrl) {
        const error = new Error('Socket URL is not configured. Please set VITE_API_BASE_URL in your .env file.');
        logger.error('[SocketService]', error.message);
        reject(error);
        return;
      }

      const baseUrl = socketUrl.replace(/\/api\/?$/, '').replace(/\/$/, '');

      // Socket.IO namespace: connect to /conversations namespace
      // Format: baseUrl + /conversations (ensure no double slashes)
      // Note: Socket.IO namespaces are appended to the base URL
      const namespaceUrl = `${baseUrl}/conversations`;

      // Ensure the base URL doesn't have a trailing slash before adding namespace
      const cleanBaseUrl = baseUrl.replace(/\/$/, '');
      const cleanNamespaceUrl = `${cleanBaseUrl}/conversations`;

      const connectionInfo = {
        namespaceUrl: cleanNamespaceUrl,
        tenantId,
        baseUrl: cleanBaseUrl,
        originalSocketUrl: socketUrl,
        fullSocketUrl: `${cleanNamespaceUrl}?tenantId=${tenantId}`,
      };
      logger.debug('[SocketService] Connecting to:', connectionInfo);
      console.log('[SocketService] 🔌 Attempting socket connection:', connectionInfo);

      // Connection options - simplified for testing (no auth/headers)
      const options = {
        path: '/socket.io/',
        transports: ['polling', 'websocket'], // Try polling first as it's more reliable
        upgrade: true, // Allow upgrade from polling to websocket
        rememberUpgrade: false,
        query: {
          tenantId: tenantId,
        },
        // Removed all headers and authorization for testing
        reconnection: true,
        reconnectionDelay: 1000,
        reconnectionDelayMax: 5000,
        reconnectionAttempts: this.maxReconnectAttempts,
        timeout: 20000, // 20 second timeout
        autoConnect: true,
        forceNew: false,
        withCredentials: false,
      };

      this.socket = io(cleanNamespaceUrl, options);

      // Set up connection change listeners if any callbacks are registered
      this.setupConnectionChangeListeners();

      // Connection event handlers
      const onConnect = () => {
        const connectInfo = {
          socketId: this.socket?.id,
          namespace: '/conversations',
          namespaceUrl: cleanNamespaceUrl,
          tenantId,
        };
        logger.debug('[SocketService] ✅ Connected to Socket.IO server', connectInfo);
        console.log('[SocketService] ✅ Socket connected successfully:', connectInfo);
        this.reconnectAttempts = 0;
        this.socket?.off('connect', onConnect);
        this.socket?.off('connect_error', onConnectError);
        // Notify connection change callbacks
        this.notifyConnectionChange(true, this.socket?.id);
        resolve();
      };

      const onConnectError = (error: Error | any) => {
        // Extract more detailed error information
        const errorMessage = error?.message || error?.description || error?.toString() || 'Unknown error';
        const errorType = error?.type || error?.code || 'UNKNOWN';
        const errorData = error?.data || error?.context || null;

        const errorDetails = {
          message: errorMessage,
          type: errorType,
          data: errorData,
          namespaceUrl: cleanNamespaceUrl,
          tenantId,
          baseUrl: cleanBaseUrl,
          originalSocketUrl: socketUrl,
          reconnectAttempt: this.reconnectAttempts + 1,
          maxAttempts: this.maxReconnectAttempts,
        };

        logger.error('[SocketService] ❌ Socket.IO connection error:', errorDetails, error);
        console.error('[SocketService] ❌ Socket connection error:', errorDetails, error);
        console.error('[SocketService] Full error object:', error);

        this.reconnectAttempts++;

        if (this.reconnectAttempts >= this.maxReconnectAttempts) {
          const finalError = new Error(
            `Failed to connect to socket server after ${this.maxReconnectAttempts} attempts. ` +
            `Error: ${errorMessage} (${errorType}). ` +
            `URL: ${cleanNamespaceUrl}. ` +
            `This usually means the /conversations namespace doesn't exist on the server or there's a CORS issue.`
          );
          logger.error('[SocketService] Max reconnection attempts reached', errorDetails);
          console.error('[SocketService] ❌ Max reconnection attempts reached:', errorDetails);
          this.socket?.off('connect', onConnect);
          this.socket?.off('connect_error', onConnectError);
          reject(finalError);
        }
      };

      this.socket.on('connect', onConnect);
      this.socket.on('connect_error', onConnectError);

      // Setup other event handlers
      this.setupEventHandlers();
    });
  }

  private setupEventHandlers(): void {
    if (!this.socket) return;

    this.socket.on('disconnect', (reason) => {
      logger.debug('[SocketService] 🔌 Disconnected from Socket.IO:', reason);
      // Notify connection change callbacks
      this.notifyConnectionChange(false, undefined);

      if (reason === 'io server disconnect') {
        this.socket?.connect();
      }
    });

    this.socket.on('error', (error: SocketErrorEvent) => {
      logger.error('[SocketService] ❌ Socket.IO error:', error);
      this.handleError(error);
    });
  }

  private setupConnectionChangeListeners(): void {
    if (!this.socket || this.connectionChangeCallbacks.size === 0) return;

    // Set up listeners if they don't already exist
    const onConnect = () => {
      this.notifyConnectionChange(true, this.socket?.id);
    };

    const onDisconnect = () => {
      this.notifyConnectionChange(false, undefined);
    };

    // Remove existing listeners to avoid duplicates
    this.socket.off('connect', onConnect);
    this.socket.off('disconnect', onDisconnect);

    // Add new listeners
    this.socket.on('connect', onConnect);
    this.socket.on('disconnect', onDisconnect);
  }

  private notifyConnectionChange(connected: boolean, socketId?: string): void {
    this.connectionChangeCallbacks.forEach(callback => {
      try {
        callback(connected, socketId);
      } catch (error) {
        logger.error('[SocketService] Error in connection change callback:', error);
      }
    });
  }

  /**
   * Handle socket errors with specific error codes
   */
  private handleError(error: SocketErrorEvent): void {
    switch (error.code) {
      case 'TENANT_REQUIRED':
        logger.error('[SocketService] Tenant ID is required in connection query');
        break;
      case 'TENANT_NOT_FOUND':
        logger.error(`[SocketService] Tenant not found: ${this.tenantId}`);
        break;
      case 'TENANT_INACTIVE':
        logger.error(`[SocketService] Tenant is inactive: ${this.tenantId}`);
        break;
      case 'CONNECTION_ERROR':
        logger.error('[SocketService] Connection authentication failed');
        break;
      default:
        logger.error('[SocketService] Socket error:', error.message);
    }
  }

  /**
   * Join a conversation room
   * Returns a Promise that resolves when successfully joined
   */
  joinConversation(conversationId: string): Promise<void> {
    return new Promise((resolve, reject) => {
      if (!this.socket || !this.socket.connected) {
        reject(new Error('Socket not connected'));
        return;
      }

      logger.debug('[SocketService] Joining conversation:', conversationId);

      // Listen for join confirmation
      const onJoined = (data: JoinConversationResponse) => {
        if (data.conversationId === conversationId) {
          this.socket?.off('joined_conversation', onJoined);
          this.socket?.off('error', onError);
          logger.debug('[SocketService] ✅ Joined conversation:', conversationId);
          resolve();
        }
      };

      const onError = (error: SocketErrorEvent) => {
        if (error.code === 'CONVERSATION_NOT_FOUND' ||
            error.code === 'JOIN_CONVERSATION_ERROR') {
          this.socket?.off('joined_conversation', onJoined);
          this.socket?.off('error', onError);
          reject(new Error(error.message));
        }
      };

      this.socket.on('joined_conversation', onJoined);
      this.socket.on('error', onError);

      // Emit join request
      this.socket.emit('join_conversation', { conversationId });
    });
  }

  /**
   * Leave a conversation room
   * Returns a Promise that resolves when successfully left
   */
  leaveConversation(conversationId: string): Promise<void> {
    return new Promise((resolve, reject) => {
      if (!this.socket || !this.socket.connected) {
        reject(new Error('Socket not connected'));
        return;
      }

      logger.debug('[SocketService] Leaving conversation:', conversationId);

      const onLeft = (data: { conversationId: string }) => {
        if (data.conversationId === conversationId) {
          this.socket?.off('left_conversation', onLeft);
          this.socket?.off('error', onError);
          logger.debug('[SocketService] 👋 Left conversation:', conversationId);
          resolve();
        }
      };

      const onError = (error: SocketErrorEvent) => {
        if (error.code === 'LEAVE_CONVERSATION_ERROR') {
          this.socket?.off('left_conversation', onLeft);
          this.socket?.off('error', onError);
          reject(new Error(error.message));
        }
      };

      this.socket.on('left_conversation', onLeft);
      this.socket.on('error', onError);

      this.socket.emit('leave_conversation', { conversationId });
    });
  }

  /**
   * Listen for new messages in a conversation
   */
  onMessageReceived(callback: (data: MessageReceivedEvent) => void): void {
    if (!this.socket) {
      logger.warn('[SocketService] Cannot set up message listener: socket not initialized');
      return;
    }

    logger.debug('[SocketService] Setting up message_received listener');

    this.socket.on('message_received', (event: MessageReceivedEvent) => {
      logger.debug('[SocketService] 📨 Message received:', event);
      callback(event);
    });
  }

  /**
   * Listen for conversation creation
   */
  onConversationCreated(
    callback: (event: ConversationCreatedEvent) => void
  ): void {
    if (!this.socket) {
      throw new Error('Socket not initialized');
    }
    this.socket.on('conversation_created', (event) => {
      logger.debug('[SocketService] 💬 Conversation created:', event);
      callback(event);
    });
  }

  onConversationUpdated(callback: (data: ConversationUpdatedEvent) => void): void {
    if (!this.socket) return;
    this.socket.on('conversation_updated', callback);
  }

  onError(callback: (error: SocketErrorEvent) => void): void {
    if (!this.socket) return;
    this.socket.on('error', callback);
  }

  onJoinedConversation(callback: (data: JoinConversationResponse) => void): void {
    if (!this.socket) return;
    this.socket.on('joined_conversation', callback);
  }

  onLeftConversation(callback: (data: { conversationId: string }) => void): void {
    if (!this.socket) return;
    this.socket.on('left_conversation', callback);
  }

  off(event: string, callback?: (...args: any[]) => void): void {
    if (!this.socket) return;
    this.socket.off(event, callback);
  }

  /**
   * Remove all event listeners
   */
  removeAllListeners(): void {
    this.socket?.removeAllListeners();
  }

  disconnect(): void {
    if (this.socket) {
      logger.debug('[SocketService] Disconnecting socket, connected:', this.socket.connected);
      try {
        // Only disconnect if connected
        if (this.socket.connected) {
          this.socket.disconnect();
        }
      } catch (error) {
        logger.error('[SocketService] Error disconnecting socket:', error);
      } finally {
        this.socket = null;
        this.tenantId = null;
        this.authToken = null;
        // Notify callbacks that we're disconnected
        this.notifyConnectionChange(false, undefined);
      }
    }
  }

  isConnected(): boolean {
    return this.socket?.connected || false;
  }

  getSocketId(): string | undefined {
    return this.socket?.id;
  }

  /**
   * Get the underlying socket instance (for event listeners)
   */
  getSocket(): Socket | null {
    return this.socket;
  }

  /**
   * Register a callback for connection events
   * Works even if socket is created later
   */
  onConnectionChange(callback: (connected: boolean, socketId?: string) => void): () => void {
    // Add callback to set
    this.connectionChangeCallbacks.add(callback);

    // If socket exists, set up listeners immediately
    if (this.socket) {
      this.setupConnectionChangeListeners();
      // Call immediately with current state
      callback(this.socket.connected, this.socket.id);
    }

    // Return cleanup function
    return () => {
      this.connectionChangeCallbacks.delete(callback);
    };
  }
}

export const socketService = new SocketService();
