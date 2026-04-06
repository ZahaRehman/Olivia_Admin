import { apiGet } from './apiClient';
import type { ActiveChat, ChatMessages } from '@/types/api';

export async function getActiveChats(
  requireAuth: boolean = false
): Promise<ActiveChat[]> {
  return apiGet<ActiveChat[]>(
    'conversations/active',
    { requireAuth }
  );
}

export async function getChatMessages(
  chatId: string,
  requireAuth: boolean = false
): Promise<ChatMessages> {
  return apiGet<ChatMessages>(
    `conversations/${chatId}/messages`,
    { requireAuth }
  );
}

