export interface SocketMessage {
  id: string;
  messageType: 'user' | 'assistant' | 'admin_guidance' | 'system';
  content: string;
  timestampMs?: number | null;
  createdAt: Date | string;
}

export interface MessageReceivedEvent {
  conversationId: string;
  message: SocketMessage;
}

export interface ConversationCreatedEvent {
  conversation: {
    id: string;
    claimId?: string | null;
    status: string;
  };
}

export interface ConversationUpdatedEvent {
  conversationId: string;
  conversation: {
    id: string;
    claimId?: string | null;
    status: string;
  };
}

export interface SocketErrorEvent {
  code: string;
  message: string;
}

export interface JoinConversationPayload {
  conversationId: string;
}

export interface JoinConversationResponse {
  conversationId: string;
}

