import React, { useCallback, useEffect, useState, useRef } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { MessagesSquare, ArrowLeft, Users } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { getActiveChats, getChatMessages } from "@/services/conversationsService";
import { useSocket } from "@/hooks/useSocket";
import { API_CONFIG } from "@/config/api";
import { logger } from "@/lib/logger";
import type { ActiveChat, ChatMessage } from "@/types/api";
import type { MessageReceivedEvent, ConversationCreatedEvent, ConversationUpdatedEvent } from "@/types/socket.types";

type MessageRow = {
  id: string;
  role: string;
  content: string;
  created_at: string;
  timestamp: number;
};

interface LiveProps {
  claimId?: string;
  conversationId?: string;
  onBackToClaims?: () => void;
}

const LiveSection: React.FC<LiveProps> = ({ claimId, conversationId, onBackToClaims }) => {
  const [messages, setMessages] = useState<MessageRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadingChats, setLoadingChats] = useState(false);
  const [activeChats, setActiveChats] = useState<ActiveChat[]>([]);
  const [selectedChatId, setSelectedChatId] = useState<string | null>(conversationId || null);
  const [hasJoinedConversation, setHasJoinedConversation] = useState(false);
  const { toast } = useToast();
  const messagesEndRef = useRef<HTMLDivElement>(null);

  // Initialize Socket.IO connection
  const {
    isConnected,
    socketId,
    joinConversation,
    leaveConversation,
    onMessageReceived,
    onConversationCreated,
    onConversationUpdated,
    onError,
    disconnect,
  } = useSocket({
    tenantId: API_CONFIG.TENANT_ID,
    autoConnect: true,
  });

  // Cleanup on unmount only
  useEffect(() => {
    return () => {
      if (selectedChatId && hasJoinedConversation) {
        leaveConversation(selectedChatId);
      }
      disconnect();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const loadActiveChats = useCallback(async () => {
    setLoadingChats(true);
    try {
      logger.debug('[LiveSection] Loading active chats...');
      const chats = await getActiveChats(false);
      logger.debug('[LiveSection] Loaded chats:', chats);
      setActiveChats(chats);
    } catch (e) {
      logger.error('[LiveSection] Failed to load active chats:', e);
      toast({
        title: "Error",
        description: "Failed to load active conversations",
        variant: "destructive",
      });
    } finally {
      setLoadingChats(false);
    }
  }, [toast]);

  const loadMessagesForChat = useCallback(async (chatId: string) => {
    setLoading(true);
    try {
      logger.debug('[LiveSection] Loading messages for chat:', chatId);
      const chatMessages = await getChatMessages(chatId, false);
      
      const mappedMessages: MessageRow[] = chatMessages.messages.map((msg: ChatMessage, index: number) => ({
        id: `${chatId}-${index}-${msg.timestamp}`,
        role: msg.sender === 'user' ? 'user' : 'ai',
        content: msg.message || '',
        created_at: new Date(msg.timestamp).toISOString(),
        timestamp: msg.timestamp,
      }));
      
      // Sort messages by timestamp
      mappedMessages.sort((a, b) => a.timestamp - b.timestamp);
      
      setMessages(mappedMessages);
      logger.debug('[LiveSection] Loaded and sorted messages:', mappedMessages.length);
    } catch (e) {
      logger.error('[LiveSection] Failed to load messages:', e);
      toast({
        title: "Error",
        description: e instanceof Error ? e.message : "Failed to load messages",
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  }, [toast]);

  // Load active chats on mount and when socket connects
  useEffect(() => {
    loadActiveChats();
  }, [loadActiveChats, isConnected]);

  // Listen for new conversations via Socket.IO
  useEffect(() => {
    if (!isConnected) return;
    
    const unsubscribe = onConversationCreated((data: ConversationCreatedEvent) => {
      logger.debug('[LiveSection] New conversation created:', data);
      // Reload active chats to include the new conversation
      loadActiveChats();
    });

    return unsubscribe;
  }, [isConnected, onConversationCreated, loadActiveChats]);

  // Listen for conversation updates via Socket.IO
  useEffect(() => {
    if (!isConnected) return;

    const unsubscribe = onConversationUpdated((data: ConversationUpdatedEvent) => {
      logger.debug('[LiveSection] Conversation updated:', data);
      // Update the conversation in the list if it exists
      setActiveChats((prev) =>
        prev.map((chat) =>
          chat.chatId === data.conversationId
            ? {
                ...chat,
                status: data.conversation.status as 'active' | 'ended',
              }
            : chat
        )
      );
    });

    return unsubscribe;
  }, [isConnected, onConversationUpdated]);

  // Auto-select conversation when conversationId prop changes
  useEffect(() => {
    if (conversationId && conversationId !== selectedChatId) {
      setSelectedChatId(conversationId);
      }
  }, [conversationId, selectedChatId]);

  // Join conversation via Socket.IO when selectedChatId changes
  useEffect(() => {
    if (!isConnected || !selectedChatId) {
      setHasJoinedConversation(false);
      return;
    }

    const currentChatId = selectedChatId;
    let isMounted = true;

    const joinRoom = async () => {
      // Small delay to ensure socket is fully ready
      await new Promise(resolve => setTimeout(resolve, 100));
      
      if (!isMounted || currentChatId !== selectedChatId) return;

      try {
        await joinConversation(currentChatId);
        // Only set joined if this is still the current chat and component is mounted
        if (isMounted && currentChatId === selectedChatId) {
          setHasJoinedConversation(true);
          logger.debug('[LiveSection] Joined conversation:', currentChatId);
        }
      } catch (error) {
        logger.error('[LiveSection] Error joining conversation:', error);
        if (isMounted && currentChatId === selectedChatId) {
          toast({
            title: "Error",
            description: "Failed to join conversation",
            variant: "destructive",
          });
          setHasJoinedConversation(false);
        }
      }
    };

    // Reset joined state when chat changes
    setHasJoinedConversation(false);
    joinRoom();

    return () => {
      isMounted = false;
      // Leave the conversation when component unmounts or chat changes
      if (currentChatId && isConnected) {
        try {
          leaveConversation(currentChatId);
        } catch (error) {
          logger.error('[LiveSection] Error leaving conversation:', error);
        }
      }
      setHasJoinedConversation(false);
    };
  }, [isConnected, selectedChatId, joinConversation, leaveConversation, toast]);

  // Load initial messages when conversation is selected
  useEffect(() => {
    if (selectedChatId) {
      loadMessagesForChat(selectedChatId);
    } else {
      setMessages([]);
    }
  }, [selectedChatId, loadMessagesForChat]);

  // Listen for real-time messages via Socket.IO
  useEffect(() => {
    if (!isConnected) {
      logger.debug('[LiveSection] Socket not connected, skipping message listener setup');
      return;
    }

    logger.debug('[LiveSection] Setting up message listener for conversation:', selectedChatId);

    const unsubscribe = onMessageReceived((data: MessageReceivedEvent) => {
      logger.debug('[LiveSection] Message event received - Full data:', JSON.stringify(data, null, 2));
      logger.debug('[LiveSection] Conversation ID check - Expected:', selectedChatId, 'Received:', data?.conversationId);
      
      // Validate data structure
      if (!data || !data.conversationId || !data.message) {
        logger.error('[LiveSection] Invalid message data structure:', data);
        return;
      }
      
      // Check if this message belongs to the selected conversation
      if (data.conversationId === selectedChatId) {
        logger.debug('[LiveSection] Message matches selected conversation, processing...');
        logger.debug('[LiveSection] Processing message for selected conversation');
        
        // Check if message already exists to avoid duplicates
        setMessages((prev) => {
          const msgId = data.message?.id?.toString() || String(data.message?.id || Date.now());
          const messageContent = data.message?.content || '';
          
          // More robust duplicate check
          const exists = prev.some((msg) => {
            return msg.id === msgId || 
                   msg.id === `socket-${msgId}` ||
                   (msg.content === messageContent && 
                    msg.role === (data.message?.messageType === 'user' ? 'user' : 'ai'));
          });
          
          if (exists) {
            logger.debug('[LiveSection] Message already exists, skipping:', msgId);
            return prev;
          }

          // Parse timestamp
          let timestamp: number;
          if (data.message?.timestampMs) {
            timestamp = data.message.timestampMs;
          } else if (data.message?.createdAt) {
            if (typeof data.message.createdAt === 'string') {
              timestamp = new Date(data.message.createdAt).getTime();
            } else if (data.message.createdAt instanceof Date) {
              timestamp = data.message.createdAt.getTime();
            } else {
              timestamp = Date.now();
            }
          } else {
            timestamp = Date.now();
          }

          // Parse createdAt
          let createdAt: string;
          if (data.message?.createdAt) {
            if (typeof data.message.createdAt === 'string') {
              createdAt = data.message.createdAt;
            } else if (data.message.createdAt instanceof Date) {
              createdAt = data.message.createdAt.toISOString();
            } else {
              createdAt = new Date().toISOString();
            }
          } else {
            createdAt = new Date(timestamp).toISOString();
          }

          // Determine role
          const role = data.message?.messageType === 'user' ? 'user' : 
                       data.message?.messageType === 'assistant' ? 'ai' : 
                       data.message?.messageType === 'admin_guidance' ? 'ai' :
                       'ai';

          const newMessage: MessageRow = {
            id: msgId,
            role: role,
            content: messageContent,
            created_at: createdAt,
            timestamp: timestamp,
          };

          logger.debug('[LiveSection] Adding new message to state:', {
            id: newMessage.id,
            role: newMessage.role,
            contentLength: newMessage.content.length,
            contentPreview: newMessage.content.substring(0, 50),
            timestamp: newMessage.timestamp,
          });
          
          // Add message and sort by timestamp to maintain chronological order
          const updated = [...prev, newMessage];
          updated.sort((a, b) => a.timestamp - b.timestamp);
          
          logger.debug('[LiveSection] Updated messages count:', updated.length);
          console.log('[LiveSection] Messages after update:', updated.map(m => ({ id: m.id, role: m.role, content: m.content.substring(0, 30) })));
          
          return updated;
        });
      } else {
        logger.debug('[LiveSection] Message for different conversation, ignoring. Expected:', selectedChatId, 'Got:', data.conversationId);
      }
    });

    return unsubscribe;
  }, [selectedChatId, isConnected, onMessageReceived]);

  // Handle socket errors
  useEffect(() => {
    if (!isConnected) return;

    const unsubscribe = onError((error) => {
      logger.error('[LiveSection] Socket error:', error);
      toast({
        title: "Socket Error",
        description: error.message || "Connection error occurred",
        variant: "destructive",
      });
    });

    return unsubscribe;
  }, [isConnected, onError, toast]);

  // Scroll to bottom when new messages arrive
  useEffect(() => {
    logger.debug('[LiveSection] Messages state changed, count:', messages.length);
    console.log('[LiveSection] Current messages:', messages.map(m => ({ id: m.id, role: m.role, content: m.content.substring(0, 50) })));
    if (messages.length > 0) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages]);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-base font-semibold text-foreground">
          Live Conversation Monitor
        </h2>
        <div className="flex items-center gap-2">
          {onBackToClaims && (
            <Button variant="outline" onClick={onBackToClaims}>
              <ArrowLeft className="w-4 h-4 mr-2" /> Back
            </Button>
          )}
          <div className="flex items-center gap-2">
            <div className={`w-2 h-2 rounded-full ${isConnected ? 'bg-green-500 animate-pulse' : 'bg-red-500'}`} />
            <div className="text-sm text-[hsl(var(--phenix-charcoal-light))]">
              {isConnected ? `Socket.IO Connected${socketId ? ` (${socketId.substring(0, 8)})` : ''}` : 'Socket.IO Disconnected'}
            </div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 h-[calc(100vh-16rem)]">
        <Card className="bg-white/90 border border-[hsl(var(--phenix-sage))] flex flex-col h-full">
          <CardHeader className="flex-shrink-0">
            <CardTitle className="text-foreground flex items-center gap-2">
              <Users className="w-4 h-4" />
              Active Conversations ({activeChats.length})
            </CardTitle>
          </CardHeader>
          <CardContent className="flex-1 overflow-hidden">
            <div className="space-y-2 h-full overflow-y-auto">
              {loadingChats ? (
                <div className="text-[hsl(var(--phenix-charcoal-light))]">Loading...</div>
              ) : activeChats.length === 0 ? (
                <div className="text-[hsl(var(--phenix-charcoal-light))]">No active conversations</div>
              ) : (
                activeChats.map((chat) => (
                  <div
                    key={chat.chatId}
                    className={`p-3 rounded-lg border cursor-pointer transition-all ${
                      selectedChatId === chat.chatId
                        ? 'border-[hsl(var(--phenix-primary))] bg-[hsl(var(--phenix-primary))]/10'
                        : 'border-[hsl(var(--phenix-sage))] hover:bg-[hsl(var(--phenix-sage))]/20'
                    }`}
                    onClick={() => setSelectedChatId(chat.chatId)}
                  >
                    <div className="text-sm font-medium text-foreground">
                      Chat: {chat.chatId.substring(0, 8)}...
                    </div>
                    <div className="text-xs text-[hsl(var(--phenix-charcoal-light))]">
                      User: {chat.userId}
                    </div>
                    <div className="text-xs text-[hsl(var(--phenix-charcoal-light))]">
                      Status: {chat.status}
                    </div>
                    <div className="text-xs text-[hsl(var(--phenix-charcoal-light))]">
                      Last Message: {new Date(chat.lastMessageAt).toLocaleString()}
                    </div>
                  </div>
                ))
              )}
            </div>
          </CardContent>
        </Card>

        <Card className="lg:col-span-2 bg-white/90 border border-[hsl(var(--phenix-sage))] flex flex-col h-full">
          <CardHeader className="flex-shrink-0">
            <CardTitle className="text-foreground flex items-center gap-2">
              <MessagesSquare className="w-4 h-4" />
              Conversation Transcript
              {selectedChatId && hasJoinedConversation && (
                <div className="text-xs text-[hsl(var(--phenix-charcoal-light))] ml-auto">
                  Live Updates
                </div>
              )}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4 flex-1 flex flex-col overflow-hidden">
            {!selectedChatId ? (
              <div className="text-[hsl(var(--phenix-charcoal-light))]">
                Select a conversation to view transcript
              </div>
            ) : (
              <div className="flex-1 overflow-y-auto rounded-lg border border-[hsl(var(--phenix-sage))] bg-white/60 p-3">
                {loading && <div className="text-[hsl(var(--phenix-charcoal-light))]">Loading...</div>}
                {!loading && messages.length === 0 && (
                  <div className="text-[hsl(var(--phenix-charcoal-light))]">No messages yet. Waiting for messages...</div>
                )}
                {!loading && messages.length > 0 && (
                  <div className="text-xs text-[hsl(var(--phenix-charcoal-light))] mb-2 pb-2 border-b">
                    {messages.length} message{messages.length !== 1 ? 's' : ''} • Live Updates Active
                  </div>
                )}
                {!loading &&
                  messages.map((m) => (
                    <div key={m.id} className="mb-3">
                      <div className="text-xs text-[hsl(var(--phenix-charcoal-light))] mb-1">
                        {new Date(m.timestamp).toLocaleTimeString()} • {m.role.toUpperCase()}
                      </div>
                      <div
                        className={`px-3 py-2 rounded-lg inline-block max-w-2xl break-words ${
                          m.role === "user" 
                            ? "bg-[hsl(var(--phenix-accent))] text-foreground" 
                            : "bg-[hsl(var(--phenix-sage))] text-foreground"
                        }`}
                      >
                        <div className="whitespace-pre-wrap">{m.content}</div>
                      </div>
                    </div>
                  ))}
                <div ref={messagesEndRef} />
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
};

export default LiveSection;
