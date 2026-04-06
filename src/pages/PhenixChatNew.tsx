import React, { useEffect, useMemo, useState, useCallback, useRef } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import CallPanel from '@/components/chat/CallPanel';
import ActionDock from '@/components/chat/flow/ActionDock';

import SummaryModal from '@/components/chat/workspace/SummaryModal';
import ReplacementPhase from '@/components/chat/phases/ReplacementPhase';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import ChatHeader from '@/components/chat/ChatHeader';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Badge } from '@/components/ui/badge';
import ChatMessages from '@/components/chat/ChatMessages';
import ChatInput from '@/components/chat/ChatInput';
import PreStartPanel from '@/components/chat/PreStartPanel';
import { useConversation } from '@elevenlabs/react';
import { useChatPersistence } from '@/hooks/use-chat-persistence';
import { Image as ImageIcon, FileText } from 'lucide-react';
import { supabase as sb } from '@/integrations/supabase/client';
import { ConnectionStatus } from '@/components/ConnectionStatus';
import { useToast } from '@/hooks/use-toast';

// Test buttons have been removed - cache refresh
// Types reused from existing patterns
interface Message {
  id: string;
  type: 'assistant' | 'user';  // Changed from 'ai' to 'assistant' to match DB constraint
  content: string;
  timestamp: Date;
  isTyping?: boolean;
}

interface AuditResultItem {
  type?: string;
  requirement: string;
  status: 'accepted' | 'rejected';
  comments?: string;
  missing?: string[];
}

// Helper function to parse audit results from various backend formats
function parseAuditResult(rawResult: any): AuditResultItem[] {
  if (!rawResult) return [];
  
  // 情况1：已经是正确的数组格式
  if (Array.isArray(rawResult) && rawResult[0]?.requirement) {
    return rawResult;
  }
  
  // 情况2：Gemini API 响应格式（嵌套在数组中）
  if (Array.isArray(rawResult) && rawResult[0]?.content?.parts?.[0]?.text) {
    try {
      const textContent = rawResult[0].content.parts[0].text;
      const jsonMatch = textContent.match(/```json\s*\n([\s\S]*?)\n```/i);
      const jsonString = (jsonMatch ? jsonMatch[1] : textContent).trim();
      const parsed = JSON.parse(jsonString);
      return Array.isArray(parsed) ? parsed : [];
    } catch (e) {
      console.error('Failed to parse nested audit result:', e);
      return [];
    }
  }
  
  // 情况3：单个对象格式
  if (rawResult?.content?.parts?.[0]?.text) {
    try {
      const textContent = rawResult.content.parts[0].text;
      const jsonMatch = textContent.match(/```json\s*\n([\s\S]*?)\n```/i);
      const jsonString = (jsonMatch ? jsonMatch[1] : textContent).trim();
      const parsed = JSON.parse(jsonString);
      return Array.isArray(parsed) ? parsed : [];
    } catch (e) {
      console.error('Failed to parse single object audit result:', e);
      return [];
    }
  }
  
  return [];
}

// Helper function to build audit context message for Agent
function buildAuditContextMessage(fileName: string, status: string, auditItems: AuditResultItem[]): string {
  let message = `[AUDIT_RESULT]: Document "${fileName}" has been audited. Status: ${status.toUpperCase()}.`;
  
  // Include details for each audit item with comments
  if (auditItems && auditItems.length > 0) {
    const details = auditItems.map(item => {
      const parts = [
        `Type: ${item.type || 'unknown'}`,
        `Requirement: ${item.requirement}`,
        `Status: ${item.status}`
      ];
      if (item.comments) {
        parts.push(`Comments: ${item.comments}`);
      }
      if (item.status === 'rejected' && item.missing && item.missing.length > 0) {
        const missingStr = Array.isArray(item.missing) ? item.missing.join(', ') : item.missing;
        parts.push(`Missing: ${missingStr}`);
      }
      return parts.join(', ');
    }).join('; ');
    message += ` Details: ${details}`;
  }
  
  return message;
}

interface EvidenceFile {
  id: string;
  type: 'image' | 'document';
  name: string;
  url: string;
  uploadedAt: Date;
  itemName?: string;
  auditStatus?: string;
  auditResult?: AuditResultItem[];
}

interface ClaimItem {
  id: number;
  name: string;
  completed: boolean;
  icon: string;
  evidenceNeeded: string[];
  evidenceCollected: string[];
  initialInfo: string;
  evidenceCount: number;
  evidenceTypes: string[];
}

type ActionType = 'button' | 'voice' | 'upload';

type ConversationStageKey = 'initial' | 'followUp' | 'upload' | 'confirmation';

interface ConversationStage {
  content: string;
  actionType: ActionType;
  isPureText: boolean;
  buttonText?: string;
  mockDocuments?: string[];
  requiresUserAction: boolean;
}

interface ItemFlow {
  initial: ConversationStage;
  followUp: ConversationStage;
  upload: ConversationStage;
  confirmation: ConversationStage;
}

interface CompletionFlow {
  content: string;
  actionType: ActionType;
  isPureText: boolean;
  buttonText: string;
  requiresUserAction: boolean;
}

// New UI stage to orchestrate right-side modules (kept simple and mapped from conversationStage)
type UIStage = 'overview' | 'focus' | 'upload' | 'review' | 'final' | 'confirmation';

const PhenixChatNew: React.FC = () => {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  // SEO minimal implementation
  useEffect(() => {
    document.title = 'Phenix Chat (New) — Voice Claims Assistant';
    let meta = document.querySelector('meta[name="description"]') as HTMLMetaElement | null;
    if (!meta) {
      meta = document.createElement('meta');
      meta.setAttribute('name', 'description');
      document.head.appendChild(meta);
    }
    meta.setAttribute('content', 'Redesigned voice-first claims experience: call-style panel, dynamic blackboard, one primary action per step.');
  }, []);

  const claimId = searchParams.get('claimId') || 'PHX-2025-12345';
  const customerName = searchParams.get('name') || 'Margaret';
  const insurer = searchParams.get('insurer') || 'Apia';
  const itemsCount = Math.max(1, parseInt(searchParams.get('items') || '1', 10));
  const demoToken = searchParams.get('token') || null;

  // Create authenticated Supabase client with demo token
  const supabaseClient = useMemo(() => {
    if (demoToken) {
      const { createClient } = require('@supabase/supabase-js');
      return createClient(
        'https://hyqujtbpvmjaxkiupksd.supabase.co',
        'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imh5cXVqdGJwdm1qYXhraXVwa3NkIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NTQ5NzIxMDgsImV4cCI6MjA3MDU0ODEwOH0.dZ2LvhAX7LEERMNu5v33uWVZn2BqUxb4JSl-XJq7MoQ',
        {
          global: {
            headers: {
              'x-demo-token': demoToken
            }
          }
        }
      );
    }
    return sb;
  }, [demoToken]);

  // Items: use 1-item storyline when requested
  const initialItems: ClaimItem[] = useMemo(() => {
    if (itemsCount === 1) {
      return [
        {
          id: 1,
          name: 'Gold Necklace',
          completed: false,
          icon: 'necklace',
          evidenceNeeded: ['purchase_proof', 'ownership_photo', 'witness_statement'],
          evidenceCollected: [],
          initialInfo: 'photo of necklace, purchase approx $900 at Tiffany Melbourne ~5 years ago',
          evidenceCount: 0,
          evidenceTypes: ['Photo', 'Receipt'],
        },
      ];
    }
    return [
      {
        id: 1,
        name: 'Diamond Ring',
        completed: false,
        icon: 'ring',
        evidenceNeeded: ['ownership_photo', 'written_statement', 'third_party_doc'],
        evidenceCollected: ['ownership_photo'],
        initialInfo: 'photo of ring (ownership_photo), theft incident noted',
        evidenceCount: 1,
        evidenceTypes: ['Photo'],
      },
      {
        id: 2,
        name: 'Gold Necklace',
        completed: false,
        icon: 'necklace',
        evidenceNeeded: ['purchase_proof', 'ownership_photo', 'witness_statement'],
        evidenceCollected: ['purchase_proof'],
        initialInfo: 'partial receipt (purchase_proof), item listed',
        evidenceCount: 1,
        evidenceTypes: ['Receipt'],
      },
      {
        id: 3,
        name: 'Silver Watch',
        completed: false,
        icon: 'watch',
        evidenceNeeded: ['valuation_doc', 'ownership_photo', 'written_statement'],
        evidenceCollected: ['valuation_doc'],
        initialInfo: 'valuation report (valuation_doc)',
        evidenceCount: 1,
        evidenceTypes: ['Valuation'],
      },
    ];
  }, [itemsCount]);

  const [items, setItems] = useState<ClaimItem[]>(initialItems);

  const [currentItemIndex, setCurrentItemIndex] = useState(0);
  const [conversationStage, setConversationStage] = useState<ConversationStageKey>('initial');
  const [isAllCompleted, setIsAllCompleted] = useState(false);
  const [evidence, setEvidence] = useState<EvidenceFile[]>([]);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewItem, setPreviewItem] = useState<EvidenceFile | null>(null);
  const [pendingUploads, setPendingUploads] = useState<string[]>([]);
  const [lastUploadStatus, setLastUploadStatus] = useState<string | null>(null);
  const [muted, setMuted] = useState(false);
  const [summaryOpen, setSummaryOpen] = useState(false);
  const [claimPhase, setClaimPhase] = useState<'evidence' | 'approved' | 'replacement' | 'booked'>('evidence');
  const [callActive, setCallActive] = useState(false);
  const [commMode, setCommMode] = useState<'call' | 'chat'>('call');
  const [isTyping, setIsTyping] = useState(false);
  const [autoStartEnabled, setAutoStartEnabled] = useState(false);
  const [hasEverStarted, setHasEverStarted] = useState(false);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [connectionError, setConnectionError] = useState<string | null>(null);
  
  // Add ref for conversation access in other useEffects before conversation is declared
  const conversationRef = useRef<any>(null);
  const [claimDataJson, setClaimDataJson] = useState<string>('');
  const [claimDataError, setClaimDataError] = useState<string | null>(null);
  const [deviceId] = useState<string>(() => {
    let id = localStorage.getItem('phx_device_id');
    if (!id) { id = crypto.randomUUID(); localStorage.setItem('phx_device_id', id); }
    return id;
  });
  const { toast } = useToast();

  // Message queue for pending agent messages when not connected
  const pendingAgentMessagesRef = useRef<string[]>([]);

  // JSON validation function
  const validateClaimDataJson = useCallback((jsonString: string) => {
    if (!jsonString.trim()) {
      setClaimDataError('Claim data is required');
      return false;
    }
    
    try {
      JSON.parse(jsonString);
      setClaimDataError(null);
      return true;
    } catch (error) {
      setClaimDataError('Invalid JSON format');
      return false;
    }
  }, []);

  // Handle claim data JSON change
  const handleClaimDataChange = useCallback((value: string) => {
    setClaimDataJson(value);
    validateClaimDataJson(value);
  }, [validateClaimDataJson]);

// Persistence (cloud via Supabase with local fallback)
const { saveMessageToHistory, loadHistoryForClaim, startSessionRecord, endSessionRecord } = useChatPersistence({ claimId, deviceId });

  // ElevenLabs Conversation (public agent)
const agentId = 'agent_8501k2bfqxerecm9a7fdwd64edh4';

// Handle page unload/close to end conversation
useEffect(() => {
  const handleBeforeUnload = () => {
    const lastId = localStorage.getItem('phx_last_conversation_id');
    if (lastId) {
      // Use synchronous approach for page unload
      navigator.sendBeacon('/api/end-conversation', JSON.stringify({ conversationId: lastId }));
      endSessionRecord(lastId);
    }
  };

  // Only end conversation on actual page unload, not tab switching
  window.addEventListener('beforeunload', handleBeforeUnload);

  return () => {
    window.removeEventListener('beforeunload', handleBeforeUnload);
  };
}, [endSessionRecord]);

// Validate demo token on mount
useEffect(() => {
  if (!claimId || !demoToken) return;
  
  (async () => {
    const { data, error } = await sb
      .from('demo_links')
      .select('expires_at')
      .eq('claim_id', claimId)
      .eq('token', demoToken)
      .single();
    
    if (error || !data) {
      toast({
        title: "Invalid Access Token",
        description: "The demo link is invalid or has expired.",
        variant: "destructive",
      });
      console.error('[Demo Token] Validation failed:', error);
      return;
    }
    
    if (new Date(data.expires_at) < new Date()) {
      toast({
        title: "Token Expired",
        description: "This demo link has expired.",
        variant: "destructive",
      });
      return;
    }
    
    console.log('[Demo Token] Validated successfully');
  })();
}, [claimId, demoToken, toast]);

// Initial evidence fetch and polling fallback for audit status
useEffect(() => {
  if (!claimId) return;
  (async () => {
    // Build query with demo token header if available
    let query = supabaseClient
      .from('evidence')
      .select('id, evidence_type, details, gcs_url, signed_url, signed_url_expires_at, audit_status, audit_result, created_at, file_path')
      .eq('claim_id', claimId)
      .order('created_at', { ascending: true });
    
    // Add demo token header if present
    if (demoToken) {
      query = query.headers({ 'x-demo-token': demoToken });
    }
    
    const { data, error } = await query;
    
    if (error) {
      console.error('[Evidence] Initial fetch failed:', error);
      return;
    }
    const mapped: EvidenceFile[] = (data || []).map((row: any) => {
      const nameFromUrl = row?.gcs_url ? String(row.gcs_url).split('/').pop() : null;
      const name: string = row?.details || nameFromUrl || row?.file_path || `Evidence ${row?.id}`;
      const lower = (name || '').toLowerCase();
      const isImage = /\.(png|jpe?g|gif|webp|bmp|svg)$/.test(lower);
      const type: 'image' | 'document' = isImage ? 'image' : 'document';
      return {
        id: String(row.id),
        type,
        name,
        url: row?.signed_url || row?.gcs_url || '#',
        uploadedAt: row?.created_at ? new Date(row.created_at) : new Date(),
        auditStatus: row?.audit_status || 'pending',
        auditResult: parseAuditResult(row?.audit_result),
      } as EvidenceFile;
    });
    setEvidence((prev) => {
      const existing = new Map(prev.map((e) => [e.id, e]));
      mapped.forEach((m) => { if (!existing.has(m.id)) existing.set(m.id, m); });
      return Array.from(existing.values());
    });
  })();
}, [claimId, supabaseClient, demoToken]);

// Subscribe to evidence updates via Supabase Realtime (no polling needed)
useEffect(() => {
  if (!claimId) return;
  
  console.log('[Realtime] Subscribing to evidence updates for claim:', claimId);
  
  const channel = sb
    .channel(`evidence-updates-${claimId}`)
    .on(
      'postgres_changes',
      {
        event: 'INSERT',
        schema: 'public',
        table: 'evidence',
        filter: `claim_id=eq.${claimId}`,
      },
      (payload) => {
        console.log('[Realtime] New evidence uploaded:', payload);
        
        const rawType = (payload.new.evidence_type || '').toLowerCase();
        const mappedType: 'image' | 'document' = rawType.includes('photo') || rawType.includes('image') ? 'image' : 'document';
        const displayName = payload.new.details || (payload.new.file_path || payload.new.gcs_url || '').toString().split('/').pop() || 'Unknown';
        const newEvidence: EvidenceFile = {
          id: payload.new.id.toString(),
          type: mappedType,
          name: displayName,
          url: payload.new.signed_url || payload.new.gcs_url || '#',
          uploadedAt: payload.new.created_at ? new Date(payload.new.created_at) : new Date(),
          auditStatus: payload.new.audit_status || 'pending',
          auditResult: parseAuditResult(payload.new?.audit_result),
        };
        
        setEvidence((prev) => {
          // Avoid duplicates
          if (prev.some(e => e.id === newEvidence.id)) return prev;
          return [...prev, newEvidence];
        });
        
        toast({
          title: "File uploaded",
          description: `${newEvidence.name} - Audit in progress...`,
        });
      }
    )
    .on(
      'postgres_changes',
      {
        event: 'UPDATE',
        schema: 'public',
        table: 'evidence',
        filter: `claim_id=eq.${claimId}`,
      },
      (payload) => {
        console.log('[Realtime] Evidence updated:', payload);
        
        // Determine previous status: prefer DB 'old', fallback to local state
        const prevEvidence = evidence.find(e => e.id === payload.new.id.toString());
        const prevStatusDb = payload.old?.audit_status as string | undefined;
        const prevStatusLocal = prevEvidence?.auditStatus || 'pending';
        const prevStatus = prevStatusDb ?? prevStatusLocal;
        const newStatus = payload.new?.audit_status as string | undefined;
        
        console.log('[Audit Debug] Status change:', { 
          prevStatus, 
          newStatus, 
          conversationId, 
          callActive,
          evidenceId: payload.new?.id 
        });
        
        // Update frontend evidence state with signed URL
        setEvidence((prev) =>
          prev.map((item) =>
            item.id === payload.new.id.toString()
              ? {
                  ...item,
                  url: payload.new.signed_url || item.url,
                  auditStatus: newStatus,
                  auditResult: parseAuditResult(payload.new?.audit_result) || item.auditResult,
                }
              : item
          )
        );

        // If audit status changed from pending to final, notify Agent (guard against duplicates)
        const sentKey = `audit_sent_${payload.new.id}`;
        if (prevStatus === 'pending' && newStatus && newStatus !== 'pending' && !sessionStorage.getItem(sentKey)) {
          const fileName = prevEvidence?.name || payload.new?.details || 'File';
          const auditItems = parseAuditResult(payload.new?.audit_result);
          
          // Build detailed validation message for agent with full audit details
          let detailedMessage = `[VALIDATION_COMPLETE] Document "${fileName}" validation is complete.\n`;
          detailedMessage += `Status: ${newStatus.toUpperCase()}\n\n`;
          
          // Always include detailed audit results
          if (auditItems && auditItems.length > 0) {
            detailedMessage += 'Audit Results:\n';
            auditItems.forEach((item, index) => {
              detailedMessage += `${index + 1}. [${item.type || 'unknown'}] ${item.requirement} - ${item.status.toUpperCase()}\n`;
              if (item.comments) {
                detailedMessage += `   Comments: ${item.comments}\n`;
              }
              if (item.status === 'rejected' && item.missing && Array.isArray(item.missing) && item.missing.length > 0) {
                detailedMessage += `   Missing: ${item.missing.join(', ')}\n`;
              }
            });
          }
          
          console.log('[Audit→Agent] Preparing to send validation result:', {
            fileName,
            status: newStatus,
            auditItemsCount: auditItems.length,
            conversationStatus: conversationRef.current?.status,
            hasMethod: typeof conversationRef.current?.sendContextualUpdate === 'function',
            message: detailedMessage.substring(0, 200) + '...'
          });
          
          // Use conversation object from ref (same as admin guidance approach)
          const conv = conversationRef.current;
          if (conv?.status === 'connected') {
            try {
              // Check if sendContextualUpdate method exists
              if (typeof conv.sendContextualUpdate === 'function') {
                conv.sendContextualUpdate(detailedMessage);
                console.log('[Audit→Agent] ✅ Successfully sent validation result to agent');
                console.log('[Audit→Agent] Message content:', detailedMessage);
              } else {
                console.error('[Audit→Agent] ❌ sendContextualUpdate method not found on conversation object');
                console.log('[Audit→Agent] Available methods:', Object.keys(conv));
                // Queue message for manual inspection
                sessionStorage.setItem(`pending_audit_${payload.new.id}`, detailedMessage);
              }
            } catch (err) {
              console.error('[Audit→Agent] ❌ Failed to send validation result:', err);
            }
          } else {
            console.warn('[Audit→Agent] ⏸ Agent not connected (status:', conv?.status, '), queuing message');
            // Store message for later delivery when agent connects
            const queueKey = `pending_audit_${payload.new.id}`;
            sessionStorage.setItem(queueKey, detailedMessage);
          }
          
          // mark as sent to avoid duplicates
          sessionStorage.setItem(sentKey, '1');
          
          // Toast notification
          const statusText = 
            newStatus === 'approved' ? '✓ Verified' :
            newStatus === 'rejected' ? '✗ Needs More Info' :
            '⚠ Under Review';
          toast({
            title: `${fileName}`,
            description: `${statusText}`,
            variant: newStatus === 'rejected' ? 'destructive' : 'default'
          });
        }

        // If audit status changed from pending to final, notify Agent
        if (prevStatus === 'pending' && newStatus && newStatus !== 'pending') {
          const fileName = prevEvidence?.name || payload.new?.details || 'File';
          const auditItems = parseAuditResult(payload.new?.audit_result);
          
          // Build detailed validation message for agent with full audit details
          let detailedMessage = `[VALIDATION_COMPLETE] Document "${fileName}" validation is complete.\n`;
          detailedMessage += `Status: ${newStatus.toUpperCase()}\n\n`;
          
          // Always include detailed audit results
          if (auditItems && auditItems.length > 0) {
            detailedMessage += 'Audit Results:\n';
            auditItems.forEach((item, index) => {
              detailedMessage += `${index + 1}. [${item.type || 'unknown'}] ${item.requirement} - ${item.status.toUpperCase()}\n`;
              if (item.comments) {
                detailedMessage += `   Comments: ${item.comments}\n`;
              }
              if (item.status === 'rejected' && item.missing && Array.isArray(item.missing) && item.missing.length > 0) {
                detailedMessage += `   Missing: ${item.missing.join(', ')}\n`;
              }
            });
          }
          
          console.log('[Audit→Agent] Preparing to send validation result:', {
            fileName,
            status: newStatus,
            auditItemsCount: auditItems.length,
            conversationStatus: conversationRef.current?.status,
            hasMethod: typeof conversationRef.current?.sendContextualUpdate === 'function',
            message: detailedMessage.substring(0, 200) + '...'
          });
          
          // Use conversation object from ref (same as admin guidance approach)
          const conv = conversationRef.current;
          if (conv?.status === 'connected') {
            try {
              // Check if sendContextualUpdate method exists
              if (typeof conv.sendContextualUpdate === 'function') {
                conv.sendContextualUpdate(detailedMessage);
                console.log('[Audit→Agent] ✅ Successfully sent validation result to agent');
                console.log('[Audit→Agent] Message content:', detailedMessage);
              } else {
                console.error('[Audit→Agent] ❌ sendContextualUpdate method not found on conversation object');
                console.log('[Audit→Agent] Available methods:', Object.keys(conv));
                // Queue message for manual inspection
                sessionStorage.setItem(`pending_audit_${payload.new.id}`, detailedMessage);
              }
            } catch (err) {
              console.error('[Audit→Agent] ❌ Failed to send validation result:', err);
            }
          } else {
            console.warn('[Audit→Agent] ⏸ Agent not connected (status:', conv?.status, '), queuing message');
            // Store message for later delivery when agent connects
            const queueKey = `pending_audit_${payload.new.id}`;
            sessionStorage.setItem(queueKey, detailedMessage);
          }
          
          // Toast notification
          const statusText = 
            newStatus === 'approved' ? '✓ Verified' :
            newStatus === 'rejected' ? '✗ Needs More Info' :
            '⚠ Under Review';
          toast({
            title: `${fileName}`,
            description: `${statusText}`,
            variant: newStatus === 'rejected' ? 'destructive' : 'default'
          });
        }
      }
    )
    .subscribe();
  
  return () => {
    console.log('[Realtime] Unsubscribing from evidence updates');
    sb.removeChannel(channel);
  };
}, [claimId, toast]);

// Polling fallback: refresh audit status for pending evidence
useEffect(() => {
  if (!claimId) return;
  const pendingIdsStr = evidence.filter(e => (e.auditStatus || 'pending') === 'pending').map(e => e.id);
  const pendingIds = pendingIdsStr.map((id) => Number(id)).filter((n) => !Number.isNaN(n));
  if (pendingIds.length === 0) return;
  let cancelled = false;
  let pollCount = 0;
  const MAX_POLLS = 30; // 30 polls * 2 seconds = 60 seconds timeout
  
  const interval = setInterval(async () => {
    pollCount++;
    
    // After max polls, mark stuck items as error
    if (pollCount >= MAX_POLLS) {
      console.warn('[Evidence] Polling timeout reached, marking pending items as error');
      setEvidence(prev => prev.map(item => {
        if (pendingIdsStr.includes(item.id) && item.auditStatus === 'pending') {
          return { ...item, auditStatus: 'error' };
        }
        return item;
      }));
      clearInterval(interval);
      toast({
        title: "Verification timeout",
        description: "Document verification is taking longer than expected. Our team will review it manually.",
        variant: "destructive"
      });
      return;
    }
    
    try {
      // Build query with demo token header if available
      let query = supabaseClient
        .from('evidence')
        .select('id, audit_status, audit_result, signed_url, details')
        .in('id', pendingIds);
      
      // Add demo token header if present
      if (demoToken) {
        query = query.headers({ 'x-demo-token': demoToken });
      }
      
      const { data, error } = await query;
      if (error) {
        console.error('[Evidence] Polling failed:', error);
        return;
      }
      if (cancelled || !Array.isArray(data)) return;

      // Detect transitions from pending -> final and send contextual update (deduped)
      for (const row of data) {
        const newStatus = row.audit_status as string | undefined;
        if (newStatus && newStatus !== 'pending') {
          const sentKey = `audit_sent_${row.id}`;
          if (!sessionStorage.getItem(sentKey)) {
            const prevLocal = evidence.find(e => e.id === String(row.id));
            const fileName = prevLocal?.name || row.details || 'File';
            const auditItems = parseAuditResult(row.audit_result) || [];
            let detailedMessage = `[VALIDATION_COMPLETE] Document "${fileName}" validation is complete.\n`;
            detailedMessage += `Status: ${newStatus.toUpperCase()}\n\n`;
            
            // Always include detailed audit results
            if (auditItems && auditItems.length > 0) {
              detailedMessage += 'Audit Results:\n';
              auditItems.forEach((item: any, index: number) => {
                detailedMessage += `${index + 1}. [${item.type || 'unknown'}] ${item.requirement} - ${item.status.toUpperCase()}\n`;
                if (item.comments) {
                  detailedMessage += `   Comments: ${item.comments}\n`;
                }
                if (item.status === 'rejected' && item.missing && Array.isArray(item.missing) && item.missing.length > 0) {
                  detailedMessage += `   Missing: ${item.missing.join(', ')}\n`;
                }
              });
            }

            const conv = conversationRef.current;
            if (conv?.status === 'connected' && typeof conv.sendContextualUpdate === 'function') {
              try {
                conv.sendContextualUpdate(detailedMessage);
                console.log('[Audit→Agent] ✅ (polling) sent validation result for', row.id);
              } catch (err) {
                console.error('[Audit→Agent] ❌ (polling) failed to send contextual update', err);
              }
            } else {
              sessionStorage.setItem(`pending_audit_${row.id}`, detailedMessage);
              console.warn('[Audit→Agent] ⏸ (polling) agent not connected, queued', row.id);
            }

            sessionStorage.setItem(sentKey, '1');
          }
        }
      }

      setEvidence(prev => prev.map(item => {
        const row = data.find(r => String(r.id) === item.id);
        if (!row) return item;
        const newStatus = row.audit_status || item.auditStatus;
        return {
          ...item,
          url: row.signed_url || item.url,
          auditStatus: newStatus,
          auditResult: parseAuditResult(row.audit_result) || item.auditResult,
        };
      }));
    } catch (err) {
      console.error('[Evidence] Polling error:', err);
    }
  }, 2000);
  return () => { cancelled = true; clearInterval(interval); };
}, [claimId, evidence, supabaseClient, demoToken]);

const conversation = useConversation({
  clientTools: {
    recordEvidence: (parameters: {evidence_type: string, description: string, claim_id?: string}) => {
      console.log('[11Labs] recordEvidence called:', parameters);
      console.log('[11Labs] Using claim_id:', parameters.claim_id || claimId);
      
      // Add the evidence to our local state
      const evidenceEntry = {
        id: crypto.randomUUID(),
        type: 'document' as const,
        name: `${parameters.evidence_type}: ${parameters.description}`,
        url: '#recorded-evidence',
        uploadedAt: new Date(),
        itemName: items[currentItemIndex].name,
        claimId: parameters.claim_id || claimId
      };
      
      setEvidence(prev => [...prev, evidenceEntry]);
      
      // Update the current item's evidence
      setItems(prev => prev.map((item, idx) => 
        idx === currentItemIndex 
          ? { 
              ...item, 
              evidenceCollected: [...item.evidenceCollected, parameters.evidence_type],
              evidenceCount: item.evidenceCount + 1 
            }
          : item
      ));
      
      console.log('[11Labs] Evidence recorded successfully for claim:', parameters.claim_id || claimId);
      return "Evidence has been recorded successfully. Thank you for providing that information.";
    },
    
    finalizeClaim: async (parameters: {status: 'sufficient' | 'insufficient', summary?: string, claim_id?: string}) => {
      console.log('[11Labs] finalizeClaim called:', parameters);
      console.log('[11Labs] Finalizing claim with claim_id:', parameters.claim_id || claimId);
      
      const finalClaimId = parameters.claim_id || claimId;
      
      try {
        if (parameters.status === 'sufficient') {
          // Update claim status in database
          const { error: claimUpdateError } = await supabaseClient
            .from('claims')
            .update({ 
              status: 'approved',
              summary: parameters.summary || 'Claim completed successfully with sufficient evidence.',
              updated_at: new Date().toISOString()
            })
            .eq('claim_id', finalClaimId);

          if (claimUpdateError) {
            console.error('[11Labs] Failed to update claim status:', claimUpdateError);
            return "There was an error finalizing your claim in our system. Please contact support.";
          }

          // Mark current item as completed
          setItems(prev => prev.map((item, idx) => 
            idx === currentItemIndex 
              ? { ...item, completed: true }
              : item
          ));
          
          // Move to next item or complete claim
          const hasNext = currentItemIndex < items.length - 1;
          if (hasNext) {
            const nextIndex = currentItemIndex + 1;
            setCurrentItemIndex(nextIndex);
            setConversationStage('initial');
            console.log('[11Labs] Moving to next item:', nextIndex);
            return `Great! I've processed your ${items[currentItemIndex].name} claim. Now let's move on to the next item.`;
          } else {
            setIsAllCompleted(true);
            setClaimPhase('approved');
            console.log('[11Labs] All items completed and claim approved in database');
            return "Perfect! All your items have been processed. Your claim has been approved and will be processed shortly.";
          }
        } else {
          // Update claim status as pending for insufficient evidence
          const { error: claimUpdateError } = await supabaseClient
            .from('claims')
            .update({ 
              status: 'pending',
              summary: parameters.summary || 'Additional evidence required for claim completion.',
              updated_at: new Date().toISOString()
            })
            .eq('claim_id', finalClaimId);

          if (claimUpdateError) {
            console.error('[11Labs] Failed to update claim status for insufficient evidence:', claimUpdateError);
            return "There was an error updating your claim status. Please contact support.";
          }

          console.log('[11Labs] Claim marked as pending - insufficient evidence');
          return "I understand you don't have additional evidence right now. I've updated your claim status and you can provide more evidence later if needed.";
        }
      } catch (error) {
        console.error('[11Labs] Error in finalizeClaim:', error);
        return "There was an unexpected error finalizing your claim. Please contact support.";
      }
    }
  },
  
  onConnect: () => {
    console.info('[11Labs] ✅ WebSocket connected successfully');
    console.info('[11Labs] Current connection status:', conversation.status);
    console.info('[11Labs] Is agent speaking:', conversation.isSpeaking);
    console.info('[11Labs] Connection established at:', new Date().toISOString());
    setCallActive(true);
    setHasEverStarted(true);
    setConnectionError(null); // Clear any previous errors
    
    // Flush pending messages after a short delay to ensure connection is fully established
    setTimeout(() => {
      if (conversation.status === 'connected') {
        flushPendingMessages();
      }
    }, 500);
  },
  onDisconnect: () => {
    console.info('[11Labs] ❌ WebSocket disconnected');
    console.info('[11Labs] Current connection status:', conversation.status);
    console.info('[11Labs] Disconnected at:', new Date().toISOString());
    
    // Log close reason if available
    if (closeReasonRef.current) {
      console.info('[11Labs] Disconnect reason:', closeReasonRef.current);
    }
    
    // Only set callActive to false if it was intentionally ended by user
    // Don't auto-disable on unexpected disconnects to allow reconnection
    if (!endingCallRef.current && !reconnectLockRef.current) {
      console.info('[11Labs] Unexpected disconnect - maintaining call state for potential reconnection');
      setConnectionError('Connection lost - attempting to reconnect...');
      
      // Try to reconnect after a short delay for unexpected disconnects
      setTimeout(() => {
        if (conversation.status === 'disconnected' && callActive && hasEverStarted && !endingCallRef.current && !reconnectLockRef.current) {
          console.log('[11Labs] Attempting auto-reconnect after unexpected disconnect...');
          handleResumeCall();
        }
      }, 2000);
    } else {
      console.info('[11Labs] Intentional disconnect - cleaning up call state');
      setAutoStartEnabled(false);
      setCallActive(false);
      setConnectionError(null);
      reconnectLockRef.current = false; // Reset lock on intentional disconnect
      try {
        const lastId = localStorage.getItem('phx_last_conversation_id');
        if (lastId) endSessionRecord(lastId);
      } catch {}
    }
  },
  onError: (e) => {
    console.error('[11Labs] *** ERROR OCCURRED ***');
    console.error('[11Labs] Error object:', e);
    console.error('[11Labs] Error type:', typeof e);
    console.error('[11Labs] Error string:', String(e));
    console.error('[11Labs] Connection status before error:', conversation.status);
    
    // Add more detailed error logging and handle recovery
    let errorObj: any = null;
    let errorMessage = 'Unknown error';
    
    if (typeof e === 'object' && e !== null && e !== undefined) {
      errorObj = e as any;
      if ('message' in errorObj) {
        errorMessage = errorObj.message;
        console.error('[11Labs] error message:', errorObj.message);
      }
      if ('code' in errorObj) {
        console.error('[11Labs] error code:', errorObj.code);
        // Store close reason for observability
        closeReasonRef.current = { code: errorObj.code, reason: errorObj.reason || errorMessage };
      }
      if ('type' in errorObj) console.error('[11Labs] error type:', errorObj.type);
      if ('reason' in errorObj) {
        errorMessage = errorObj.reason;
        console.error('[11Labs] error reason:', errorObj.reason);
        closeReasonRef.current = { ...closeReasonRef.current, reason: errorObj.reason };
      }
      if ('target' in errorObj) console.error('[11Labs] error target:', errorObj.target);
    }
    
    // Set error message for display
    setConnectionError(errorMessage);
    
    // Check if it's a close event with authorization issue
    if (errorObj && errorObj.code === 3000) {
      console.error('[11Labs] AUTHORIZATION ERROR - Code 3000 detected');
      console.error('[11Labs] This usually means the signed URL expired or is invalid');
      setConnectionError('Authorization failed - attempting to reconnect with fresh credentials...');
      setCallActive(false);
      
      // Try to reconnect with a new signed URL after a short delay
      setTimeout(() => {
        if (!endingCallRef.current && !reconnectLockRef.current) {
          console.log('[11Labs] Attempting reconnection with fresh signed URL after auth failure...');
          handleResumeCall();
        }
      }, 2000);
      
      return; // Don't attempt recovery for auth errors immediately
    }
    
    // Only end call for truly critical errors that prevent reconnection
    const isCriticalError = errorObj && (
      errorObj.code === 3000 || // Authorization errors (already handled above)
      errorObj.code === 1011 || // Server error
      (errorObj.code === 1006 && errorMessage?.includes('Authentication')) ||
      errorMessage?.includes('Invalid agent') ||
      errorMessage?.includes('Agent not found')
    );
    
    if (isCriticalError) {
      console.error('[11Labs] Critical error detected, ending call');
      setCallActive(false);
      setAutoStartEnabled(false);
      reconnectLockRef.current = false; // Reset lock on critical error
      return;
    }
    
    // For most errors, just log them but don't end the session
    // Let the user decide when to end the call
    console.warn('[11Labs] Non-critical error detected, maintaining session:', errorMessage);
    
    // If it's a connection error, try to recover after delay
    if (errorObj && (errorObj.message?.includes('connection') || errorObj.message?.includes('network') || errorObj.message?.includes('timeout'))) {
      console.log('[11Labs] Detected connection-related error, will attempt recovery');
      setTimeout(() => {
        if (conversation?.status === 'disconnected' && !callActive && hasEverStarted && !reconnectLockRef.current) {
          console.log('[11Labs] Attempting to reconnect after connection error...');
          setConnectionError('Reconnecting...');
          handleResumeCall();
        }
      }, 3000);
    }
  },
  onMessage: (evt: any) => {
    try {
      // Process messages regardless of connection status to capture all transcript data  
      console.log('[11Labs] onMessage received, status:', conversation.status, 'raw event:', JSON.stringify(evt, null, 2));

      let text = '';
      let type: 'assistant' | 'user' = 'assistant';
      let isTranscript = false;
      
      // Check for ElevenLabs specific event types
      if (evt?.type) {
        console.log('[11Labs] Event type detected:', evt.type);
        
        // Handle user speech transcript (user speaking)
        if (evt.type === 'user_transcript' || evt.type === 'user_speech_transcript' || evt.type === 'transcript') {
          text = evt.text || evt.transcript || evt.message || '';
          type = 'user';
          isTranscript = true;
          console.log('[11Labs] User transcript detected:', text);
        }
        
        // Handle agent response transcript (AI speaking)
        else if (evt.type === 'agent_response' || evt.type === 'agent_transcript' || evt.type === 'ai_response') {
          text = evt.text || evt.transcript || evt.message || evt.content || '';
          type = 'assistant';
          isTranscript = true;
          console.log('[11Labs] Agent transcript detected:', text);
        }
        
        // Handle general message events
        else if (evt.type === 'message') {
          text = evt.text || evt.content || evt.message || '';
          // Determine role from message source or role field
          const roleIndicator = (evt.role || evt.source || evt.speaker || '').toString().toLowerCase();
          type = roleIndicator.includes('user') ? 'user' : 'assistant';
          console.log('[11Labs] Message event detected, role:', type, 'text:', text);
        }
      }
      
      // Fallback: Enhanced text extraction with better logging
      if (!text) {
        if (typeof evt === 'string') {
          text = evt;
          console.log('[11Labs] extracted text from string:', text);
        }
        else if (evt?.text) {
          text = evt.text;
          console.log('[11Labs] extracted text from evt.text:', text);
        }
        else if (typeof evt?.message === 'string') {
          text = evt.message;
          console.log('[11Labs] extracted text from evt.message (string):', text);
        }
        else if (evt?.message?.text) {
          text = evt.message.text;
          console.log('[11Labs] extracted text from evt.message.text:', text);
        }
        else if (evt?.message?.content) {
          text = evt.message.content;
          console.log('[11Labs] extracted text from evt.message.content:', text);
        }
        else if (typeof evt?.content === 'string') {
          text = evt.content;
          console.log('[11Labs] extracted text from evt.content:', text);
        }
        else if (evt?.delta?.transcript) {
          text = evt.delta.transcript;
          console.log('[11Labs] extracted text from evt.delta.transcript:', text);
        }
        else if (evt?.transcript) {
          text = evt.transcript;
          console.log('[11Labs] extracted text from evt.transcript:', text);
        }
        
        // Role detection with better logging for fallback
        if (!isTranscript) {
          let roleGuess = (evt?.role || evt?.message?.role || evt?.source || evt?.type || evt?.speaker || '').toString().toLowerCase();
          if (roleGuess.includes('user') || /user|transcript/.test(roleGuess)) type = 'user';
          if (roleGuess.includes('agent') || roleGuess.includes('assistant') || roleGuess.includes('ai') || /agent|assistant|reply|response/.test(roleGuess)) type = 'assistant';
          console.log('[11Labs] Fallback role detection - detected role:', type, 'from roleGuess:', roleGuess);
        }
      }

      // Skip empty messages but log them
      if (!text || !text.trim()) {
        console.log('[11Labs] Skipping empty text, event type:', evt?.type || 'unknown', 'full event:', evt);
        return;
      }
      
      const now = new Date();
      const newMsg: Message = { id: `${now.getTime()}-${type}` , type, content: text, timestamp: now };
      console.log('[11Labs] Adding message to transcript:', { type, content: text.substring(0, 100) + '...', isTranscript });
      
      setMessages((prev) => [...prev, newMsg]);
      if (type === 'assistant') setAgentMessages((prev) => [...prev, newMsg]);
      
      // Save message to database with current conversation ID
      const currentConvId = conversationId || localStorage.getItem('phx_last_conversation_id');
      console.log('[11Labs] Saving message with conversation ID:', currentConvId);
      saveMessageToHistory({ 
        id: newMsg.id, 
        type, 
        content: text, 
        timestamp: now.getTime(), 
        sessionId: currentConvId || undefined, 
        claimId 
      });
    } catch (err) {
      console.error('[11Labs] onMessage parse failed:', err);
      console.error('[11Labs] original event that failed:', JSON.stringify(evt, null, 2));
    }
  },
});

  // Save conversation reference to window for access in other useEffects
  useEffect(() => {
    // @ts-ignore
    window.phenixConversation = conversation;
    
    // Debug: Log all available methods on conversation object
    if (conversation.status === 'connected') {
      console.log('[Audit→Agent] Conversation connected. Available methods:', Object.keys(conversation));
      console.log('[Audit→Agent] Conversation prototype:', Object.getPrototypeOf(conversation));
      console.log('[Audit→Agent] Has sendContextualUpdate?', typeof conversation.sendContextualUpdate);
      // @ts-ignore
      console.log('[Audit→Agent] All conversation properties:', Object.getOwnPropertyNames(conversation));
      
      // Check for any pending audit messages when conversation connects
      console.log('[Audit→Agent] Checking for pending messages...');
      for (let i = 0; i < sessionStorage.length; i++) {
        const key = sessionStorage.key(i);
        if (key?.startsWith('pending_audit_')) {
          const message = sessionStorage.getItem(key);
          if (message) {
            // @ts-ignore - Try accessing the method directly
            if (typeof conversation.sendContextualUpdate === 'function') {
              try {
                // @ts-ignore
                conversation.sendContextualUpdate(message);
                console.log('[Audit→Agent] ✅ Sent queued validation result:', key);
                sessionStorage.removeItem(key);
              } catch (err) {
                console.error('[Audit→Agent] ❌ Failed to send queued message:', err);
              }
            } else {
              console.warn('[Audit→Agent] ⚠️ sendContextualUpdate method not found on conversation object');
              console.warn('[Audit→Agent] Message queued but cannot be sent:', message.substring(0, 100));
              // Keep the message in sessionStorage for manual inspection
            }
          }
        }
      }
    }
    
    return () => {
      // @ts-ignore
      delete window.phenixConversation;
    };
  }, [conversation]);

  // Set up Realtime channel for admin guidance
  // Listen using ElevenLabs conversation ID for compatibility with admin panel
  useEffect(() => {
    if (!conversationId) return;
    
    console.log('[Admin Guidance] Setting up listener for conversation:', conversationId);
    const channel = sb.channel(`admin-guidance-${conversationId}`)
      .on('broadcast', { event: 'admin-guidance' }, (payload) => {
        console.log('[Admin Guidance] Received guidance:', payload);
        
        const guidanceMessage = payload.payload?.message;
        if (guidanceMessage && conversation.status === 'connected') {
          // Send contextual update to the ElevenLabs agent
          const contextualMessage = `[ADMIN_GUIDANCE] ${guidanceMessage}`;
          
          try {
            // Check if sendContextualUpdate method exists
            if (typeof conversation.sendContextualUpdate === 'function') {
              conversation.sendContextualUpdate(contextualMessage);
              console.log('[Admin Guidance] ✅ Sent to agent:', contextualMessage);
              
              // Display success in the UI
              toast({
                title: "Admin Guidance Received",
                description: guidanceMessage,
                duration: 3000,
              });
            } else {
              console.warn('[Admin Guidance] sendContextualUpdate not available');
              toast({
                title: "Guidance Warning",
                description: "Guidance received but agent is not ready",
                variant: "destructive",
              });
            }
          } catch (error) {
            console.error('[Admin Guidance] Failed to send:', error);
            toast({
              title: "Guidance Error",
              description: "Failed to send guidance to agent",
              variant: "destructive",
            });
          }
        } else {
          console.log('[Admin Guidance] ⏸ Agent not connected or no message');
        }
      })
      .subscribe((status) => {
        console.log('[Admin Guidance] Subscription status:', status);
      });
    
    return () => {
      console.log('[Admin Guidance] Cleaning up listener');
      sb.removeChannel(channel);
    };
  }, [conversationId, conversation, conversation.status, toast]);

  // Safe function to send user messages to agent with queuing support
  const safeSendUserMessage = useCallback(async (message: string): Promise<boolean> => {
    console.log('[11Labs] safeSendUserMessage called:', message);
    console.log('[11Labs] Conversation status:', conversation.status);
    
    if (conversation.status === 'connected' && typeof (conversation as any).sendUserMessage === 'function') {
      try {
        await (conversation as any).sendUserMessage(message);
        console.log('[11Labs] ✅ Message sent successfully:', message);
        return true;
      } catch (error) {
        console.error('[11Labs] ❌ Failed to send message:', error);
        // Queue the message for retry
        pendingAgentMessagesRef.current.push(message);
        console.log('[11Labs] 🔄 Message queued for retry. Queue length:', pendingAgentMessagesRef.current.length);
        return false;
      }
    } else {
      // Queue the message
      pendingAgentMessagesRef.current.push(message);
      console.log('[11Labs] 📤 Message queued (not connected). Queue length:', pendingAgentMessagesRef.current.length);
      return false;
    }
  }, [conversation]);

  // Flush pending messages when connected
  const flushPendingMessages = useCallback(async () => {
    if (pendingAgentMessagesRef.current.length === 0) return;
    
    console.log('[11Labs] 🚀 Flushing pending messages. Count:', pendingAgentMessagesRef.current.length);
    const messagesToFlush = [...pendingAgentMessagesRef.current];
    pendingAgentMessagesRef.current = []; // Clear queue immediately
    
    for (const message of messagesToFlush) {
      const success = await safeSendUserMessage(message);
      if (!success) {
        console.error('[11Labs] ❌ Failed to flush message during batch:', message);
        // Don't requeue here as safeSendUserMessage already handles that
      }
    }
  }, [safeSendUserMessage]);

  // Watch for connection status changes and flush queue when connected
  useEffect(() => {
    if (conversation.status === 'connected') {
      console.log('[11Labs] Connection status changed to connected, flushing pending messages');
      flushPendingMessages();
    }
  }, [conversation.status, flushPendingMessages]);

  // Expose admin guidance method globally for the admin panel
  useEffect(() => {
    const sendAdminGuidance = async (guidance: string) => {
      console.log('[Admin Guidance] Sending via ElevenLabs:', guidance);
      const message = `[Admin Guidance]: ${guidance}`;
      const success = await safeSendUserMessage(message);
      if (success) {
        // Also display in the UI
        const adminMsg: Message = {
          id: `admin-${Date.now()}`,
          type: 'assistant',
          content: `📢 Admin Support: ${guidance}`,
          timestamp: new Date()
        };
        setMessages(prev => [...prev, adminMsg]);
        
        // Save to history
        saveMessageToHistory({ 
          id: adminMsg.id, 
          type: 'assistant', 
          content: adminMsg.content, 
          timestamp: new Date().getTime(), 
          sessionId: conversationId || localStorage.getItem('phx_last_conversation_id') || undefined,
          claimId 
        });
      }
      return success;
    };

    // Store the current conversation ID and guidance function on the window object
    (window as any).__phenixAdminGuidance = {
      conversationId: conversationId || localStorage.getItem('phx_last_conversation_id'),
      sendGuidance: sendAdminGuidance
    };

    return () => {
      delete (window as any).__phenixAdminGuidance;
    };
  }, [safeSendUserMessage, conversationId, claimId, saveMessageToHistory]);

  // Start session only on explicit user action (see handleResumeCall)
  // Removed auto-start effect to prevent unintended restarts.


  const handleToggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      conversation.setVolume?.({ volume: next ? 0 : 1 });
      return next;
    });
  }, [conversation]);

  // Add debouncing flag for end call and reconnection lock
  const endingCallRef = useRef(false);
  const reconnectLockRef = useRef(false);
  const closeReasonRef = useRef<{ code?: number; reason?: string } | null>(null);
  
  const handleEndCall = useCallback(async () => {
    console.log('[11Labs] handleEndCall - current status:', conversation.status, 'callActive:', callActive);
    
    // Prevent duplicate calls with debouncing
    if (endingCallRef.current) {
      console.log('[11Labs] Already ending call, skipping duplicate');
      return;
    }
    
    if (!callActive && conversation.status !== 'connected') {
      console.log('[11Labs] Already disconnected, skipping endCall');
      return;
    }
    
    endingCallRef.current = true;
    setAutoStartEnabled(false);
    setCallActive(false); // Set this first to prevent duplicate calls
    
    // Only attempt to end session if WebSocket is connected or connecting
    if (conversation.status === 'connected' || conversation.status === 'connecting') {
      try {
        console.log('[11Labs] Attempting to end session...');
        await conversation.endSession?.();
        console.log('[11Labs] Session ended successfully');
      } catch (e) {
        console.error('[11Labs] end session failed:', e);
        // Don't throw - this is expected if WebSocket is already closing
      }
    } else {
      console.log('[11Labs] Skipping endSession - WebSocket not in connected state:', conversation.status);
    }
    
    try {
      const lastId = localStorage.getItem('phx_last_conversation_id');
      if (lastId) endSessionRecord(lastId);
    } catch {}
    
    // After conversation ends, compute completion based on attachments
    setItems((prev) => prev.map((it) => ({
      ...it,
      completed: (it.evidenceCount || 0) >= 2,
    })));
    
    // Reset debouncing flag after operation
    setTimeout(() => {
      endingCallRef.current = false;
    }, 1000);
  }, [conversation, endSessionRecord, callActive]);

  const conversationFlow: Record<number, ItemFlow> & { completion: CompletionFlow } = useMemo(() => {
    if (itemsCount === 1) {
      return {
        1: {
          initial: {
            content: `Hello ${customerName}! I'm Sophie, your claims assistant.\n\nI understand you've had a jewelry theft. We'll help with your Gold Necklace today.`,
            actionType: 'button',
            buttonText: 'Get Started',
            isPureText: true,
            requiresUserAction: true,
          },
          followUp: {
            content: `Please tell me about your Gold Necklace:\n1. When and where you purchased it (you mentioned Tiffany Melbourne, around $900, ~5 years ago)\n2. Material and condition\n3. Any documents you can share (receipt, certificate, or a photo of the necklace)`,
            actionType: 'voice',
            isPureText: false,
            requiresUserAction: true,
          },
          upload: {
            content: `Thanks! A clear photo of you wearing it helps prove ownership. If you have a receipt or certificate, please upload that too.`,
            actionType: 'upload',
            isPureText: false,
            mockDocuments: ['Photo - Gold Necklace.jpg'],
            requiresUserAction: true,
          },
          confirmation: {
            content: `Great! Your details look good:\n- 9-carat gold necklace\n- Good condition\n- Purchased ~5 years ago at Tiffany Melbourne for ~$900\n\nIs this correct for the Gold Necklace?`,
            actionType: 'button',
            buttonText: '✓ Confirm Gold Necklace Details',
            isPureText: false,
            requiresUserAction: true,
          },
        },
        completion: {
          content: `Thanks ${customerName}! Your Gold Necklace evidence is submitted for review. You'll receive replacement options soon.`,
          actionType: 'button',
          buttonText: 'Check My Summary',
          isPureText: false,
          requiresUserAction: true,
        },
      };
    }

    return ({
      1: {
        initial: {
          content: `Hello ${customerName}! I'm Sophie, your jewelry claims assistant. 👋\n\nI'm so sorry for your loss. We've received your claim for 3 jewelry items (Diamond Ring, Gold Necklace, Silver Watch).`,
          actionType: 'button',
          buttonText: 'Get Started',
          isPureText: true,
          requiresUserAction: true,
        },
        followUp: {
          content: `Let's start with the Diamond Ring. I can see we have a photo of you wearing it. Please tell me:
1. How did you acquire this ring?
2. What's its condition, carat, and material?
3. When and where did you purchase it?
4. Do you have any receipts or documentation?

You can speak or type your response.`,
          actionType: 'voice',
          isPureText: false,
          requiresUserAction: true,
        },
        upload: {
          content: `Thank you! The photo shows you wearing the ring, which helps prove ownership. Since there's no receipt, could you provide:
- A written statement about the purchase, or
- A police report number for the theft?`,
          actionType: 'upload',
          isPureText: false,
          mockDocuments: ['Written Statement - Diamond Ring Purchase.pdf', 'Police Report NSW-2025-9876.pdf'],
          requiresUserAction: true,
        },
        confirmation: {
          content: `Great! Your details are:
- 1-carat white gold ring
- Good condition
- Bought in 2018 for $3,000
- Police report: NSW-2025-9876

Is this information correct for the Diamond Ring?`,
          actionType: 'button',
          buttonText: '✓ Confirm Diamond Ring Details',
          isPureText: false,
          requiresUserAction: true,
        },
      },
      2: {
        initial: {
          content: `Perfect! The Diamond Ring is verified. Let's move to your Gold Necklace.`,
          actionType: 'button',
          buttonText: 'Continue with Necklace',
          isPureText: true,
          requiresUserAction: true,
        },
        followUp: {
          content: `We have a partial receipt. Please help me with:
1. Material and weight details
2. Current condition
3. When and where you bought it
4. Upload a photo of you wearing it if possible

Please share these details.`,
          actionType: 'voice',
          isPureText: false,
          requiresUserAction: true,
        },
        upload: {
          content: `Thank you for the photo and details. Could a family member provide a statement to support this? For example, mentioning when they saw you wearing it at a special occasion.`,
          actionType: 'upload',
          isPureText: true,
          mockDocuments: ['Photo - Gold Necklace Ownership.jpg', 'Witness Statement - Son.pdf'],
          requiresUserAction: true,
        },
        confirmation: {
          content: `Wonderful! Your Gold Necklace details:
- 9-carat gold, 10 grams
- Good condition
- Bought at Prouds in 2020 for $800
- Witness statement from your son

Is this correct for the Gold Necklace?`,
          actionType: 'button',
          buttonText: '✓ Confirm Gold Necklace Details',
          isPureText: false,
          requiresUserAction: true,
        },
      },
      3: {
        initial: {
          content: `Excellent! The Gold Necklace is verified. Finally, let's check the Silver Watch.`,
          actionType: 'button',
          buttonText: 'Verify Watch Information',
          isPureText: true,
          requiresUserAction: true,
        },
        followUp: {
          content: `We have a valuation report. Please confirm:
1. Material and brand details
2. Current condition
3. Purchase date and location
4. Upload a photo of you wearing it

Please verify these details match the valuation.`,
          actionType: 'voice',
          isPureText: false,
          requiresUserAction: true,
        },
        upload: {
          content: `The photo and valuation report confirm ownership. Could you provide a brief written statement for extra support about the purchase?`,
          actionType: 'upload',
          isPureText: true,
          mockDocuments: ['Photo - Silver Watch Ownership.jpg', 'Written Statement - Watch Purchase.pdf'],
          requiresUserAction: true,
        },
        confirmation: {
          content: `Wonderful! Your Silver Watch details:
- Stainless steel Rolex
- Excellent condition
- Bought in 2019 for $5,000
- Written statement provided

Is this correct for the Silver Watch?`,
          actionType: 'button',
          buttonText: '✓ Confirm Silver Watch Details',
          isPureText: false,
          requiresUserAction: true,
        },
      },
      completion: {
        content: `Congratulations, ${customerName}! All 3 items are verified! 🎉

Your evidence collection is complete:
- Diamond Ring: Photo + Police report + Written statement
- Gold Necklace: Receipt + Photo + Witness statement
- Silver Watch: Valuation + Photo + Written statement

Your claim evidence has been submitted for review. You'll receive an update about replacement options soon. We're here if you need us!`,
        actionType: 'button',
        buttonText: 'Check My Summary',
        isPureText: false,
        requiresUserAction: true,
      },
    }) as any;
  }, [customerName, itemsCount]);

  // Messages (keep minimal transcript in CallPanel by slicing there)
  const [messages, setMessages] = useState<Message[]>([]);
  const [historyLoaded, setHistoryLoaded] = useState(false);
  const [agentMessages, setAgentMessages] = useState<Message[]>([]);

  // Preload rolling chat history for this claim (paginated - initial 50 messages)
  useEffect(() => {
    (async () => {
      console.log('[Chat] Loading conversation history for claim:', claimId);
      const hist = await loadHistoryForClaim(50, 0); // Load recent 50 messages
      console.log('[Chat] Retrieved history:', hist.length, 'messages');
      
      if (hist && hist.length) {
        const mapped = hist.map((m) => ({ 
          id: m.id, 
          type: m.type, 
          content: m.content, 
          timestamp: new Date(m.timestamp) 
        } as Message));
        
        console.log('[Chat] Setting messages from history:', mapped.length);
        setMessages((prev) => {
          // Avoid duplicates by checking if we already have these messages
          const existingIds = new Set(prev.map(m => m.id));
          const newMessages = mapped.filter(m => !existingIds.has(m.id));
          return newMessages.length ? [...newMessages, ...prev] : prev;
        });
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [claimId]); // Add claimId as dependency to reload when claim changes

  // Live transcript preview (typewriter) for left panel
  const lastAi = useMemo(() => {
    const ai = agentMessages.filter((m) => m.type === 'assistant');  // Changed from 'ai' to 'assistant'
    return ai[ai.length - 1]?.content || '';
  }, [agentMessages]);
  const [typedPreview, setTypedPreview] = useState('');
  useEffect(() => {
    setTypedPreview('');
    const text = lastAi;
    if (!text) return;
    let i = 0;
    const step = Math.max(1, Math.round(text.length / 90));
    const iv = setInterval(() => {
      i += step;
      setTypedPreview(text.slice(0, i));
      if (i >= text.length) clearInterval(iv);
    }, 20);
    return () => clearInterval(iv);
  }, [lastAi]);

  // Only cleanup on actual page unload, not on component re-renders
  // Update the ref whenever conversation changes
  useEffect(() => {
    conversationRef.current = conversation;
  }, [conversation]);
  
  useEffect(() => {
    const handleBeforeUnload = () => {
      console.log('[11Labs] Page unloading, ending session...');
      if (conversationRef.current?.status === 'connected') {
        try {
          conversationRef.current.endSession?.();
        } catch (e) {
          console.warn('[11Labs] beforeunload endSession failed:', e);
        }
      }
    };
    
    // Only end session on actual page unload, not component unmount
    window.addEventListener('beforeunload', handleBeforeUnload);
    
    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
      // Reduced component unmount logging to prevent spam
    };
  }, []); // No dependencies to prevent recreation

  // Set up real-time listener for admin guidance messages via Supabase Realtime
  useEffect(() => {
    if (!conversationId) return;

    // Subscribe to admin guidance channel
    const channel = sb
      .channel(`admin-guidance-${conversationId}`)
      .on('broadcast', { event: 'admin-guidance' }, async (payload) => {
        const { message, adminId } = payload.payload;
        console.log('[Admin Guidance] Received via Realtime:', message, 'from admin:', adminId);
        
        // Send through ElevenLabs if connected
        if (conversation.status === 'connected') {
          safeSendUserMessage(message);
          console.log('[Admin Guidance] Sent to agent via ElevenLabs');
          
          // Show in UI
          setMessages(prev => [...prev, {
            id: Date.now().toString(),
            type: 'assistant' as const,
            content: `[Admin Guidance] ${message}`,
            timestamp: new Date()
          }]);
        } else {
          console.error('[Admin Guidance] No active ElevenLabs connection');
        }
      })
      .subscribe((status) => {
        console.log(`[Admin Guidance] Realtime subscription status: ${status}`);
      });

    return () => {
      console.log('[Admin Guidance] Cleaning up Realtime channel');
      sb.removeChannel(channel);
    };
  }, [conversationId, conversation.status]);

  // Derived current stage data
  const currentFlow = conversationFlow[currentItemIndex + 1];
  const currentStageData: ConversationStage = currentFlow[conversationStage];

  // UI stage mapping
  const uiStage: UIStage = useMemo(() => {
    if (isAllCompleted) return 'final';
    switch (conversationStage) {
      case 'initial':
        return 'overview';
      case 'followUp':
        return 'focus';
      case 'upload':
        return 'upload';
      case 'confirmation':
        return 'review';
      default:
        return 'overview';
    }
  }, [conversationStage, isAllCompleted]);

  // Actions
  const pushUserClick = useCallback((label: string) => {
    setMessages((prev) => [
      ...prev,
      { id: `${Date.now()}-u`, type: 'user', content: `Clicked: ${label}`, timestamp: new Date() },
    ]);
  }, []);

  const advanceFromInitial = useCallback(() => {
    pushUserClick(currentStageData.buttonText || 'Continue');
    setConversationStage('followUp');
    setMessages((prev) => [
      ...prev,
      { id: `${Date.now()}-ai1`, type: 'assistant', content: currentFlow.followUp.content, timestamp: new Date() },
    ]);
  }, [currentStageData.buttonText, currentFlow.followUp.content, pushUserClick]);

  const handleVoiceContinue = useCallback(() => {
    // Simulate voice completion and move to upload
    pushUserClick('Continue');
    setMessages((prev) => [
      ...prev,
      { id: `${Date.now()}-u-voice`, type: 'user', content: `Spoken details about ${items[currentItemIndex].name}`, timestamp: new Date() },
      { id: `${Date.now()}-ai2`, type: 'assistant', content: currentFlow.upload.content, timestamp: new Date() },
    ]);
    setConversationStage('upload');
  }, [currentFlow.upload.content, currentItemIndex, items, pushUserClick]);

  const handleUpload = useCallback(async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const names = Array.from(files).map((f) => f.name);
    setPendingUploads((prev) => [...prev, ...names]);

    // Log user action
    setMessages((prev) => [
      ...prev,
      { id: `${Date.now()}-u-up`, type: 'user', content: `Uploading ${names.length} file(s): ${names.join(', ')}...` , timestamp: new Date() },
    ]);

    const itemName = items[currentItemIndex].name;
    const uploaded: EvidenceFile[] = [];

    for (const f of Array.from(files)) {
      try {
        console.log('[upload-to-gcs] Uploading file:', f.name);
        
        // Create FormData for upload
        const formData = new FormData();
        formData.append('file', f);
        formData.append('claim_id', claimId);
        formData.append('evidence_type', f.type.startsWith('image') ? 'photo' : 'document');

        // Call the upload-to-gcs Edge Function
        const { data, error } = await supabaseClient.functions.invoke('upload-to-gcs', {
          body: formData,
        });

        if (error) {
          console.error('[upload-to-gcs] Upload error:', error);
          throw error;
        }

        console.log('[upload-to-gcs] Upload response:', data);

        if (data.success && data.evidence) {
          uploaded.push({
            id: data.evidence.id.toString(),
            type: f.type.startsWith('image') ? 'image' : 'document',
            name: f.name,
            url: data.signed_url || data.gcs_url,
            uploadedAt: new Date(),
            itemName,
            auditStatus: data.audit_status || 'pending',
            auditResult: Array.isArray(data?.audit_result) ? (data.audit_result as unknown as AuditResultItem[]) : undefined,
          });
          
          console.log('[upload-to-gcs] ✅ File uploaded successfully:', f.name, '| Audit status:', data.audit_status);
        } else {
          throw new Error(data.error || 'Upload failed');
        }
      } catch (err) {
        console.error('[upload-to-gcs] Upload failed for', f.name, err);
        setMessages((prev) => [
          ...prev,
          { 
            id: `${Date.now()}-error`, 
            type: 'assistant', 
            content: `Failed to upload ${f.name}. Please try again.`, 
            timestamp: new Date() 
          },
        ]);
      }
    }

    // Immediately update evidence state for instant UI feedback
    // Realtime will update audit status later when available
    if (uploaded.length) {
      setEvidence((prev) => {
        const newEvidence = [...prev];
        uploaded.forEach((file) => {
          // Only add if not already present (prevent duplicates)
          if (!newEvidence.some(e => e.id === file.id)) {
            newEvidence.push(file);
          }
        });
        return newEvidence;
      });
    }

    // Update item evidence count
    setItems((prev) => prev.map((it, idx) => {
      if (idx !== currentItemIndex) return it;
      const newCount = (it.evidenceCount || 0) + uploaded.length;
      return { ...it, evidenceCount: newCount };
    }));

    setPendingUploads([]);
    if (uploaded.length) {
      setLastUploadStatus(`✅ Uploaded ${uploaded.length} file${uploaded.length > 1 ? 's' : ''} successfully. Audit in progress...`);
      
      // Send message to Agent about successful upload
      try {
        const englishMsg = uploaded.length === 1
          ? `File has been uploaded and is being verified: ${uploaded[0].name}.`
          : `Files have been uploaded and are being verified: ${uploaded.map(u => u.name).join(', ')}.`;
        
        console.log('[11Labs] Attempting to send upload notification:', englishMsg);
        
        // Use safe send function which handles queuing automatically
        const success = await safeSendUserMessage(englishMsg);
        if (success) {
          console.log('[11Labs] ✅ Upload notification sent to Agent:', englishMsg);
        } else {
          console.log('[11Labs] 📤 Upload notification queued (not connected or failed)');
        }
      } catch (error) {
        console.error('[11Labs] Failed to send upload notification:', error);
      }
      
      // Add system message about audit
      setMessages((prev) => [
        ...prev,
        { 
          id: `${Date.now()}-audit`, 
          type: 'assistant', 
          content: `Your ${uploaded.length > 1 ? 'files are' : 'file is'} being verified by our automated audit system. This usually takes a few seconds.`, 
          timestamp: new Date() 
        },
      ]);
    } else {
      setLastUploadStatus('Upload failed. Please try again.');
    }

    // Stay on the upload stage
  }, [claimId, currentItemIndex, items, supabaseClient, safeSendUserMessage]);

  const handleSkipUpload = useCallback(() => {
    pushUserClick('Skip Upload');
    const mockDocs = currentFlow.upload.mockDocuments || [];
    if (mockDocs.length) {
      setMessages((prev) => [
        ...prev,
        { id: `${Date.now()}-ai6`, type: 'assistant', content: `I found these documents in your file: ${mockDocs.join(', ')}`, timestamp: new Date() },
      ]);
    }
    setTimeout(() => {
      setMessages((prev) => [
        ...prev,
        { id: `${Date.now()}-ai7`, type: 'assistant', content: currentFlow.confirmation.content, timestamp: new Date() },
      ]);
      setConversationStage('confirmation');
    }, 600);
  }, [currentFlow.confirmation.content, currentFlow.upload.mockDocuments, pushUserClick]);

  const handleConfirm = useCallback(() => {
    pushUserClick(currentStageData.buttonText || 'Confirm');
    // Mark item complete
    setItems((prev) => prev.map((it, idx) => idx === currentItemIndex ? { ...it, completed: true, evidenceCount: it.evidenceCount + pendingUploads.length } : it));

    const hasNext = currentItemIndex < items.length - 1;
    if (hasNext) {
      const nextIndex = currentItemIndex + 1;
      setCurrentItemIndex(nextIndex);
      setConversationStage('initial');
      setMessages((prev) => [
        ...prev,
        { id: `${Date.now()}-ai8`, type: 'assistant', content: conversationFlow[nextIndex + 1].initial.content, timestamp: new Date() },
      ]);
    } else {
      // All done
      setIsAllCompleted(true);
      setMessages((prev) => [
        ...prev,
        { id: `${Date.now()}-ai9`, type: 'assistant', content: conversationFlow.completion.content, timestamp: new Date() },
      ]);
      setClaimPhase('approved');
    }
  }, [conversationFlow, currentItemIndex, currentStageData.buttonText, items.length, pendingUploads.length, pushUserClick]);

  const handleCompletionPrimary = useCallback(() => {
    // Open summary modal on completion primary
    setSummaryOpen(true);
  }, []);


  // Helpers
  const stageCount = items.length * 4; // coarse dots
  const activeStage = currentItemIndex * 4 + (['initial','followUp','upload','confirmation'] as ConversationStageKey[]).indexOf(conversationStage);
  const progress = stageCount ? Math.round(((activeStage + 1) / stageCount) * 100) : 0;
  const completedCount = items.filter((i) => i.completed).length;
  const itemProgress = items.length ? Math.round((completedCount / items.length) * 100) : 0;

  const handleResumeCall = useCallback(async () => {
    console.log('[11Labs] 🎯 handleResumeCall started');
    console.log('[11Labs] 📡 Current WebSocket status:', conversation.status);
    console.log('[11Labs] 📞 callActive:', callActive);
    console.log('[11Labs] 🔒 reconnectLock:', reconnectLockRef.current);
    console.log('[11Labs] 🤖 agentId:', agentId);
    console.log('[11Labs] ⏰ Timestamp:', new Date().toISOString());
    
    // Check if already connected or locked to prevent duplicate connections
    if (conversation.status === 'connected' || conversation.status === 'connecting' || callActive || reconnectLockRef.current) {
      console.warn('[11Labs] ⚠️ WebSocket connection attempt blocked:');
      console.warn('[11Labs] - WebSocket status:', conversation.status);
      console.warn('[11Labs] - Call active:', callActive);
      console.warn('[11Labs] - Reconnect lock:', reconnectLockRef.current);
      console.warn('[11Labs] Skipping duplicate WebSocket connection attempt');
      return;
    }
    
    // Set reconnection lock
    reconnectLockRef.current = true;
    console.log('[11Labs] 🔒 Set reconnection lock, starting WebSocket call session...');
    console.log('[11Labs] 🔄 WebSocket connection process initiated');
    
    // Clear previous close reasons
    closeReasonRef.current = null;
    
    try {
      // Request microphone permissions and ensure audio context is ready
      console.log('[11Labs] Requesting microphone access...');
      await navigator.mediaDevices.getUserMedia({ 
        audio: {
          sampleRate: 24000,
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true
        }
      });
      console.log('[11Labs] Microphone access granted');
      
      // Ensure audio context is ready (resume if suspended)
      try {
        const audioContext = new AudioContext();
        if (audioContext.state === 'suspended') {
          console.log('[11Labs] Resuming suspended audio context...');
          await audioContext.resume();
          console.log('[11Labs] Audio context resumed');
        }
        await audioContext.close(); // Clean up temporary context
      } catch (audioError) {
        console.warn('[11Labs] Audio context setup warning:', audioError);
      }
      
    } catch (e) {
      console.error('[11Labs] Microphone permission failed:', e);
      setConnectionError('Microphone permission denied - please allow microphone access and try again');
      reconnectLockRef.current = false;
      return;
    }
    
    if (!agentId) {
      console.error('[11Labs] No agentId provided');
      setConnectionError('No agent ID provided');
      reconnectLockRef.current = false;
      return;
    }
    
    setCallActive(true);
    setHasEverStarted(true);
    setConnectionError(null);
    
    // Pass dynamic variables at startSession time via signed URL
    const attemptStartSession = async (retryCount = 0) => {
      try {
        console.log(`[11Labs] Getting signed URL with dynamic variables for agent: ${agentId} (attempt ${retryCount + 1})`);
        
        // Generate fresh nonce for each attempt - this ensures dynamic variables are passed at startSession time
        const nonce = Date.now();
        
        // Pass dynamic variables to Edge Function which generates signed URL
        const { data: tokenData, error: tokenError } = await sb.functions.invoke('eleven_get_signed_url', { 
          body: { 
            agentId,
            dynamicVariables: {
              claim_id: claimId,
              nonce: nonce.toString(),
              device_id: deviceId
            }
          } 
        });
        
        if (tokenError) {
          console.error('[11Labs] Token error:', tokenError);
          throw new Error('Failed to get signed URL: ' + tokenError.message);
        }
        
        const signedUrl = tokenData?.signed_url;
        if (!signedUrl) {
          console.error('[11Labs] No signed URL returned');
          throw new Error('No signed URL returned from server');
        }
        
        console.log('[11Labs] 📡 Dynamic variables passed at startSession time:', { claim_id: claimId, claim_data: claimDataJson, device_id: deviceId, nonce });
        console.log('[11Labs] 🚀 Calling startSession with signed URL and dynamic variables...');
        const id = await conversation.startSession?.({
          signedUrl,
          connectionType: "websocket",
          dynamicVariables: {
            claim_id: claimId,
            claim_data: claimDataJson
          },
        });
        console.log('[11Labs] ✅ startSession returned conversation ID:', id);
        console.log('[11Labs] 📊 Post-connection status:', conversation.status);
        
        if (id) {
          console.log('[11Labs] Session started successfully with ID:', id);
          localStorage.setItem('phx_last_conversation_id', id);
          setConversationId(id); // Make sure state is updated
          
          // Start session record will create the numeric mapping
          await startSessionRecord(id, agentId);
          
          // Log the numeric mapping for debugging
          const numericId = localStorage.getItem(`conv_mapping_${id}`);
          console.log('[11Labs] Numeric conversation ID mapped:', numericId);
        } else {
          throw new Error('No conversation ID returned from session');
        }
      } catch (authError: any) {
        console.error(`[11Labs] Session start attempt ${retryCount + 1} failed:`, authError);
        
        // Check if it's an authorization error (code 3000) and we haven't retried yet
        if (authError?.code === 3000 && retryCount === 0) {
          console.log('[11Labs] Authorization error detected, retrying with fresh signed URL...');
          // Wait a moment before retrying
          await new Promise(resolve => setTimeout(resolve, 1000));
          return attemptStartSession(1);
        }
        
        // If we've already retried or it's not an auth error, fail
        setConnectionError(`Failed to start call: ${authError instanceof Error ? authError.message : 'Unknown error'}`);
        setCallActive(false);
        throw authError;
      }
    };
    
    try {
      await attemptStartSession();
    } catch (finalError) {
      console.error('[11Labs] All connection attempts failed:', finalError);
      // Error already set in attemptSignedUrl
    } finally {
      // Always release the lock after attempt
      reconnectLockRef.current = false;
      console.log('[11Labs] Released reconnection lock');
    }
  }, [agentId, conversation, startSessionRecord, callActive, claimId, deviceId]);

// Derived speaking/listening states and agent status
  const isConnected = conversation.status === 'connected';
  const isAgentSpeaking = isConnected && !muted && !!conversation.isSpeaking;
  const isUserSpeaking = false;
  const agentStatusText = !callActive
    ? (hasEverStarted ? 'Call ended' : 'Ready')
    : muted
      ? 'Muted'
      : (commMode === 'chat'
          ? 'Chat mode'
          : (isConnected ? (isAgentSpeaking ? 'Agent speaking' : 'Talk to interrupt') : 'Connecting…'));

  // Chat send handler
  const handleSendMessage = useCallback((text: string) => {
    if (!text.trim()) return;
    
    // Allow sending messages even when not connected (for transcript purposes)
    if (conversation.status !== 'connected') {
      console.log('[11Labs] Sending message while not connected. Status:', conversation.status);
    }
    
    const now = new Date();
    const id = `${now.getTime()}-u-chat`;
    const msg: Message = { id, type: 'user', content: text, timestamp: now };
    setMessages((prev) => [...prev, msg]);
    saveMessageToHistory({ id, type: 'user', content: text, timestamp: now.getTime(), sessionId: conversationId || undefined, claimId });
    setIsTyping(true);
    setTimeout(() => {
      const aiNow = new Date();
      const aiId = `${aiNow.getTime()}-ai-chat`;
      const aiText = `Got it. I've noted: ${text}`;
      setMessages((prev) => [...prev, { id: aiId, type: 'assistant', content: aiText , timestamp: aiNow }]);
      saveMessageToHistory({ id: aiId, type: 'assistant', content: aiText, timestamp: aiNow.getTime(), sessionId: conversationId || undefined, claimId });
      setIsTyping(false);
    }, 800);
  }, [conversationId, claimId, conversation.status]);

  // Listen for admin guidance messages in real-time
  useEffect(() => {
    const conversationId = localStorage.getItem('phx_last_conversation_id');
    if (!conversationId || !callActive) return;

    // Get the numeric conversation ID from the mapping
    const numericConvIdStr = localStorage.getItem(`conv_mapping_${conversationId}`);
    if (!numericConvIdStr) {
      console.log('[Admin Guidance] No numeric mapping found for conversation:', conversationId);
      return;
    }
    
    const numericConvId = parseInt(numericConvIdStr);
    console.log('[Admin Guidance] Setting up listener for conversation:', { 
      originalId: conversationId, 
      numericId: numericConvId 
    });
    
    const channel = sb
      .channel(`admin-guidance-${numericConvId}`)
      .on(
        'postgres_changes',
        { 
          event: 'INSERT', 
          schema: 'public', 
          table: 'conversation_messages',
          filter: `conversation_id=eq.${numericConvId}`
        },
        (payload: any) => {
          if (payload.new.message_type === 'admin_guidance') {
            console.log('[Admin Guidance] Received:', payload.new.content);
            
            // Add admin guidance to the message display with special formatting
            const adminMsg: Message = {
              id: `admin-${Date.now()}`,
              type: 'assistant',
              content: `📢 Admin Support: ${payload.new.content}`,
              timestamp: new Date()
            };
            setMessages(prev => [...prev, adminMsg]);
            
            // Also save it to the conversation history
            saveMessageToHistory({ 
              id: adminMsg.id, 
              type: 'assistant', 
              content: adminMsg.content, 
              timestamp: new Date().getTime(), 
              sessionId: conversationId,
              claimId 
            });
            
            // Send the admin guidance to the agent conversation
            if (conversation.status === 'connected') {
              // The agent will receive this guidance and adjust their responses
              console.log('[Admin Guidance] Displayed in UI for agent awareness');
            }
          }
        }
      )
      .subscribe();

    return () => {
      console.log('[Admin Guidance] Cleaning up listener');
      void sb.removeChannel(channel);
    };
  }, [callActive, conversation.status, saveMessageToHistory, claimId]);

  // Test: fetch conversation history from ElevenLabs and merge into chat
  const fetchElevenHistory = useCallback(async () => {
    try {
      const id = conversationId || localStorage.getItem('phx_last_conversation_id');
      if (!id) {
        console.warn('[11Labs] No conversationId available for history fetch');
        return;
      }
      const { data, error } = await sb.functions.invoke('eleven_get_conversation', { body: { conversationId: id } });
      if (error) throw error as any;
      console.log('[11Labs] conversation details:', data);
      const transcript = (data as any)?.transcript || (data as any)?.data?.transcript || [];
      if (!Array.isArray(transcript)) return;

      const base = Date.now();
      const toAppend: Message[] = [];
      transcript.forEach((entry: any, idx: number) => {
        const role = (entry.role || entry.speaker || '').toString().toLowerCase();
        const type: 'assistant' | 'user' = role === 'user' ? 'user' : 'assistant';  // Changed from 'ai' to 'assistant'
        const content = entry.message || entry.text || entry.content || '';
        if (!content || !content.trim()) return;
        // avoid simple duplicates by content+type
        if (messages.some(m => m.type === type && m.content === content)) return;
        const ts = new Date();
        const mid = `${base + idx}-${type}-hist`;
        toAppend.push({ id: mid, type, content, timestamp: ts });
        saveMessageToHistory({ id: mid, type, content, timestamp: ts.getTime(), sessionId: id, claimId });
      });

      if (toAppend.length) setMessages(prev => [...prev, ...toAppend]);
    } catch (e) {
      console.error('[11Labs] fetch history failed', e);
    }
  }, [conversationId, messages, claimId, saveMessageToHistory]);


  // Right board modules (cards)
  const renderRightBoard = () => {
    
    return (
      <div className="h-full flex flex-col">
        {/* Header moved to top summary bar */}

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-6">
          {uiStage === 'overview' && (
            <Card className="border-[hsl(var(--phenix-sage))] bg-white/90">
              <CardHeader>
                <CardTitle className="text-[hsl(var(--phenix-charcoal))]">Overview</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3 mb-6">
                  {items.map((it, idx) => (
                    <div key={it.id} className={`p-4 rounded-xl border ${it.completed ? 'border-[hsl(var(--phenix-gold))] bg-[hsl(var(--phenix-gold))]/10' : 'border-[hsl(var(--phenix-sage))] bg-white'}`}>
                      <div className="text-sm font-medium text-[hsl(var(--phenix-charcoal))]">{it.name}</div>
                      <div className="text-xs text-[hsl(var(--phenix-charcoal-light))] mt-1">{it.completed ? 'Verified' : idx === currentItemIndex ? 'In progress' : 'Pending'}</div>
                    </div>
                  ))}
                </div>

                {/* Evidence Collection Section */}
                {evidence.length > 0 && (
                  <div className="space-y-4 border-t border-[hsl(var(--phenix-sage))] pt-6">
                    <div>
                      <h3 className="text-lg font-semibold text-[hsl(var(--phenix-charcoal))] mb-2">Evidence Collection</h3>
                      <div className="flex flex-wrap items-center gap-3 text-sm">
                        <span className="text-[hsl(var(--phenix-charcoal-light))]">
                          {evidence.filter(e => e.auditStatus === 'approved').length} verified · {evidence.filter(e => e.auditStatus === 'pending' || !e.auditStatus).length} verifying · {evidence.filter(e => e.auditStatus === 'rejected').length} rejected
                          {evidence.some(e => e.auditStatus === 'manual_review') && ` · ${evidence.filter(e => e.auditStatus === 'manual_review').length} needs review`}
                        </span>
                      </div>
                    </div>

                    <div className="space-y-3">
                      {evidence.map((ev) => {
                        const statusLabel = ev.auditStatus === 'approved' ? 'Verified' : ev.auditStatus === 'rejected' ? 'Rejected' : ev.auditStatus === 'manual_review' ? 'Needs review' : 'Verifying';
                        const badgeVariant = ev.auditStatus === 'approved' ? 'default' : ev.auditStatus === 'rejected' ? 'destructive' : ev.auditStatus === 'manual_review' ? 'secondary' : 'outline';
                        return (
                          <div key={ev.id} className="rounded-lg border border-[hsl(var(--phenix-sage))] bg-white/70 p-4">
                            <div className="flex items-center justify-between mb-3">
                              <div className="min-w-0 flex-1">
                                <div className="text-sm font-medium text-[hsl(var(--phenix-charcoal))] truncate" title={ev.name}>{ev.name}</div>
                                <div className="text-xs text-[hsl(var(--phenix-charcoal-light))] mt-0.5">{ev.type.toUpperCase()}</div>
                              </div>
                              <Badge variant={badgeVariant as any}>{statusLabel}</Badge>
                            </div>

                            {/* Thumbnail preview */}
                            <div 
                              className="mb-3 cursor-pointer rounded-lg overflow-hidden bg-[hsl(var(--phenix-sage))]/5 hover:opacity-90 transition-opacity"
                              onClick={() => { setPreviewItem(ev); setPreviewOpen(true); }}
                            >
                              {ev.type === 'image' ? (
                                <img 
                                  src={ev.url} 
                                  alt={ev.name}
                                  className="w-full max-h-[200px] object-contain hover:scale-105 transition-transform cursor-pointer rounded-lg"
                                  loading="lazy"
                                  onError={(e) => {
                                    console.error('[Image] Failed to load:', ev.url);
                                    e.currentTarget.src = '/placeholder.svg';
                                    e.currentTarget.alt = 'Image failed to load';
                                  }}
                                />
                              ) : (
                                <div className="flex items-center justify-center h-[120px] text-[hsl(var(--phenix-charcoal-light))]">
                                  <FileText className="w-12 h-12" />
                                  <span className="ml-2 text-sm">Click to view document</span>
                                </div>
                              )}
                            </div>

                            {/* Detailed audit result */}
                            {(() => {
                              const parsedResults = parseAuditResult(ev.auditResult);
                              return parsedResults.length > 0 ? (
                                <div className="space-y-2">
                                  {parsedResults.map((r, idx) => (
                                    <div key={idx} className={`rounded-md border p-2 text-xs ${r.status === 'accepted' ? 'border-[hsl(var(--phenix-sage))] bg-[hsl(var(--phenix-sage))]/10 text-[hsl(var(--phenix-charcoal))]' : 'border-destructive/30 bg-destructive/5 text-destructive'}`}>
                                      <div className="font-medium">
                                        {r.status === 'accepted' ? '✓' : '✗'} {r.type && `[${r.type}] `}{r.requirement}
                                      </div>
                                      {r.comments && (
                                        <div className="mt-1">{r.comments}</div>
                                      )}
                                      {r.missing && Array.isArray(r.missing) && r.missing.length > 0 && (
                                        <div className="mt-1">Missing: {r.missing.join(', ')}</div>
                                      )}
                                    </div>
                                  ))}
                                </div>
                              ) : (
                                ev.auditStatus === 'manual_review' ? (
                                  <div className="text-xs text-[hsl(var(--phenix-charcoal-light))]">Awaiting manual review by our team.</div>
                                ) : ev.auditStatus === 'pending' || !ev.auditStatus ? (
                                  <div className="flex items-center gap-2 text-xs text-[hsl(var(--phenix-charcoal-light))]">
                                    <div className="animate-spin h-3 w-3 border-2 border-[hsl(var(--phenix-sage))] border-t-[hsl(var(--phenix-charcoal))] rounded-full" />
                                    <span>Verifying document...</span>
                                  </div>
                                ) : null
                              );
                            })()}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

              </CardContent>
            </Card>
          )}

          {uiStage === 'focus' && (
            <Card className="border-[hsl(var(--phenix-sage))] bg-white/90">
              <CardHeader>
                <CardTitle className="text-[hsl(var(--phenix-charcoal))]">{items[currentItemIndex].name}</CardTitle>
              </CardHeader>
              <CardContent>
                <p className="whitespace-pre-wrap text-[hsl(var(--phenix-charcoal))] leading-relaxed">{currentFlow.followUp.content}</p>
              </CardContent>
            </Card>
          )}

          {uiStage === 'upload' && (
            <Card className="border-[hsl(var(--phenix-sage))] bg-white/90">
              <CardHeader>
                <CardTitle className="text-[hsl(var(--phenix-charcoal))]">Provide Documents</CardTitle>
              </CardHeader>
              <CardContent>
                <p className="whitespace-pre-wrap text-[hsl(var(--phenix-charcoal))] leading-relaxed mb-3">{currentFlow.upload.content}</p>
                {pendingUploads.length > 0 && (
                  <div className="text-sm text-[hsl(var(--phenix-charcoal))]">Pending: {pendingUploads.join(', ')}</div>
                )}

                {/* Evidence Audit - inline on page */}
                {evidence.length > 0 && (
                  <div className="mt-4 space-y-3">
                    <div className="flex flex-wrap items-center gap-3 text-sm text-[hsl(var(--phenix-charcoal))]">
                      <span className="font-medium">Evidence Audit</span>
                      <span className="text-[hsl(var(--phenix-charcoal-light))]">
                        {evidence.filter(e => e.auditStatus === 'approved').length} verified · {evidence.filter(e => e.auditStatus === 'pending' || !e.auditStatus).length} verifying · {evidence.filter(e => e.auditStatus === 'rejected').length} rejected
                        {evidence.some(e => e.auditStatus === 'manual_review') && ` · ${evidence.filter(e => e.auditStatus === 'manual_review').length} needs review`}
                      </span>
                    </div>

                    <div className="space-y-3">
                      {evidence.map((ev) => {
                        const statusLabel = ev.auditStatus === 'approved' ? 'Verified' : ev.auditStatus === 'rejected' ? 'Rejected' : ev.auditStatus === 'manual_review' ? 'Needs review' : 'Verifying';
                        const badgeVariant = ev.auditStatus === 'approved' ? 'default' : ev.auditStatus === 'rejected' ? 'destructive' : ev.auditStatus === 'manual_review' ? 'secondary' : 'outline';
                        return (
                          <div key={ev.id} className="rounded-lg border border-[hsl(var(--phenix-sage))] bg-white/70 p-4">
                            <div className="flex items-center justify-between mb-3">
                              <div className="min-w-0">
                                <div className="text-sm font-medium text-[hsl(var(--phenix-charcoal))] truncate" title={ev.name}>{ev.name}</div>
                                <div className="text-xs text-[hsl(var(--phenix-charcoal-light))] mt-0.5">{ev.type.toUpperCase()}</div>
                              </div>
                              <Badge variant={badgeVariant as any}>{statusLabel}</Badge>
                            </div>

                            {/* Large image preview */}
                            <div 
                              className="mb-3 cursor-pointer rounded-lg overflow-hidden bg-[hsl(var(--phenix-sage))]/5 hover:opacity-90 transition-opacity"
                              onClick={() => { setPreviewItem(ev); setPreviewOpen(true); }}
                            >
                              {ev.type === 'image' ? (
                                <img 
                                  src={ev.url} 
                                  alt={ev.name}
                                  className="w-full max-h-[300px] object-contain hover:scale-105 transition-transform cursor-pointer rounded-lg"
                                  loading="lazy"
                                  onError={(e) => {
                                    console.error('[Image] Failed to load:', ev.url);
                                    e.currentTarget.src = '/placeholder.svg';
                                    e.currentTarget.alt = 'Image failed to load';
                                  }}
                                />
                              ) : null}
                              {ev.type === 'image' && (
                                <div className="hidden flex items-center justify-center h-[200px] text-[hsl(var(--phenix-charcoal-light))]">
                                  <ImageIcon className="w-12 h-12" />
                                </div>
                              )}
                              {ev.type === 'document' && (
                                <div className="flex items-center justify-center h-[200px] text-[hsl(var(--phenix-charcoal-light))]">
                                  <FileText className="w-12 h-12" />
                                  <span className="ml-2 text-sm">Click to view PDF</span>
                                </div>
                              )}
                            </div>

                            {/* Detailed audit result */}
                            {(() => {
                              const parsedResults = parseAuditResult(ev.auditResult);
                              return parsedResults.length > 0 ? (
                                <div className="space-y-2">
                                  {parsedResults.map((r, idx) => (
                                    <div key={idx} className={`rounded-md border p-2 text-xs ${r.status === 'accepted' ? 'border-[hsl(var(--phenix-sage))] bg-[hsl(var(--phenix-sage))]/10 text-[hsl(var(--phenix-charcoal))]' : 'border-destructive/30 bg-destructive/5 text-destructive'}`}>
                                      <div className="font-medium">
                                        {r.status === 'accepted' ? '✓' : '✗'} {r.type && `[${r.type}] `}{r.requirement}
                                      </div>
                                      {r.comments && (
                                        <div className="mt-1">{r.comments}</div>
                                      )}
                                      {r.missing && Array.isArray(r.missing) && r.missing.length > 0 && (
                                        <div className="mt-1">Missing: {r.missing.join(', ')}</div>
                                      )}
                                    </div>
                                  ))}
                                </div>
                              ) : (
                                ev.auditStatus === 'manual_review' ? (
                                  <div className="text-xs text-[hsl(var(--phenix-charcoal-light))]">Awaiting manual review by our team.</div>
                                ) : null
                              );
                            })()}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>
          )}

          {/* Review & Confirm intentionally hidden in real-time flow */}

          {uiStage === 'final' && (
            <Card className="border-[hsl(var(--phenix-sage))] bg-white/90">
              <CardHeader>
                <CardTitle className="text-[hsl(var(--phenix-charcoal))]">All Items Verified</CardTitle>
              </CardHeader>
              <CardContent>
                <p className="whitespace-pre-wrap text-[hsl(var(--phenix-charcoal))] leading-relaxed">{conversationFlow.completion.content}</p>
              </CardContent>
            </Card>
          )}
        </div>

        {/* Compact attachments strip above actions during speaking/upload */}
        {(conversationStage !== 'initial' && evidence.length > 0) && (
          <div className="px-6 pb-2">
            <div className="flex items-start justify-between">
              <div className="flex items-center gap-3">
                <span className="text-sm font-medium text-[hsl(var(--phenix-charcoal))]">Overview</span>
                <div className="flex flex-wrap gap-3">
                  {evidence.map((ev) => {
                    const displayName = ev.name.length > 14 ? ev.name.slice(0, 14) + '…' : ev.name;
                    const isImage = ev.type === 'image' || /\.(png|jpe?g|gif|webp|bmp|svg)$/i.test(ev.name);
                    const isPdf = ev.type === 'document' || /\.pdf$/i.test(ev.name);
                    return (
                      <button
                        key={ev.id}
                        onClick={() => { setPreviewItem(ev); setPreviewOpen(true); }}
                        className="w-16 flex flex-col items-center gap-1 group"
                        title={ev.name}
                        aria-label={`Open attachment ${ev.name}`}
                      >
                        <div className="w-12 h-12 rounded-lg border border-[hsl(var(--phenix-sage))] bg-[hsl(var(--phenix-sage))]/20 overflow-hidden grid place-items-center group-hover:shadow-sm relative">
                          {isImage ? (
                            <img
                              src={ev.url}
                              alt={ev.name}
                              loading="lazy"
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <div className="text-[hsl(var(--phenix-charcoal))] flex items-center justify-center">
                              <FileText className="w-6 h-6" />
                            </div>
                          )}
                          {/* Audit Status Badge */}
                          <div className={`absolute top-0.5 right-0.5 w-2.5 h-2.5 rounded-full border border-white shadow-sm ${
                            ev.auditStatus === 'approved' ? 'bg-primary' :
                            ev.auditStatus === 'rejected' ? 'bg-destructive' :
                            ev.auditStatus === 'manual_review' ? 'bg-secondary' : 'bg-muted'
                          }`} />
                        </div>
                        <div className="w-full text-center text-[10px] leading-tight text-[hsl(var(--phenix-charcoal))] truncate">
                          {isPdf ? 'PDF · ' : ''}{displayName}
                        </div>
                        <div className="w-full text-center text-[10px] text-[hsl(var(--phenix-charcoal-light))]">
                          {ev.auditStatus === 'approved' ? 'Verified' : ev.auditStatus === 'rejected' ? 'Rejected' : ev.auditStatus === 'manual_review' ? 'Needs review' : 'Verifying'}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Action Dock */}
        <div>
          {!isAllCompleted ? (
            <ActionDock
              actionType={currentStageData.actionType}
              buttonText={currentStageData.buttonText || 'Continue'}
              onPrimary={conversationStage === 'initial' ? advanceFromInitial : conversationStage === 'confirmation' ? handleConfirm : undefined}
              onVoiceContinue={handleVoiceContinue}
              onUpload={handleUpload}
              onSkipUpload={handleSkipUpload}
              alwaysShowUpload={true}
            />
          ) : (
            <ActionDock
              actionType={'button'}
              buttonText={'Check My Summary'}
              onPrimary={handleCompletionPrimary}
            />
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="min-h-screen flex flex-col">
      <ChatHeader
        claimId={claimId}
        itemCount={items.length}
        currentStep={completedCount}
        totalSteps={items.length}
        customerName={customerName}
        currentItem={items[currentItemIndex]}
        claimPhase={claimPhase}
        completedItems={completedCount}
        onBack={() => navigate(-1)}
        onOpenSummary={() => setSummaryOpen(true)}
      />

      <div className="flex-1 grid grid-cols-1 md:grid-cols-[2fr,1fr]">
        {/* Left: Main content */}
        <main className="min-h-[calc(100vh-96px)] overflow-hidden bg-gradient-to-br from-[hsl(var(--phenix-cream))] via-white to-[hsl(var(--phenix-accent))] flex flex-col">
          {/* Accessible H1 for SEO */}
          <h1 className="sr-only">Phenix Chat New — Voice-First Claims Assistant</h1>

          {/* Mobile: inline call panel */}
          <section className="md:hidden p-4">
            <div className="rounded-2xl border border-[hsl(var(--phenix-sage))] bg-white/80 backdrop-blur-md shadow-xl overflow-hidden">
              <CallPanel
                messages={messages}
                isConnected={isConnected}
                muted={muted}
                onToggleMute={handleToggleMute}
                onEndCall={handleEndCall}
                stageCount={stageCount}
                activeStage={activeStage}
                mode={commMode}
                isActive={callActive}
                isAgentSpeaking={isAgentSpeaking}
                isUserSpeaking={isUserSpeaking}
                hasEverStarted={hasEverStarted}
                onSwitchToChat={() => setCommMode('chat')}
                onSwitchToCall={() => setCommMode('call')}
                onResumeCall={handleResumeCall}
              />
            </div>
          </section>

          {/* Content area */}
          {commMode === 'chat' ? (
            <section className="p-4 md:p-6 flex-1 flex flex-col">
              <div className="flex-1 overflow-y-auto rounded-2xl border border-[hsl(var(--phenix-sage))] bg-white/80 backdrop-blur-md p-4">
                <ChatMessages messages={messages} isTyping={isTyping} customerName={customerName} />
              </div>
              <div className="mt-3">
                <ChatInput
                  onSendMessage={handleSendMessage}
                  onFileUpload={(files) => handleUpload(files)}
                  isVoiceActive={false}
                  onToggleVoice={() => setCommMode('call')}
                />
              </div>
            </section>
          ) : (!callActive) ? (
            hasEverStarted ? (
            <section className="p-4 md:p-6">
              <div className="rounded-2xl border border-[hsl(var(--phenix-sage))] bg-white/80 backdrop-blur-md p-6 animate-fade-in">
                <h2 className="text-lg font-semibold text-[hsl(var(--phenix-charcoal))] mb-2">Claim Summary</h2>
                <div className="flex items-center gap-3 mb-4">
                  <div className="w-48 md:w-64 h-2 rounded-full bg-[hsl(var(--phenix-sage))]/30 overflow-hidden">
                    <div className="h-full bg-[hsl(var(--phenix-gold))] transition-[width] duration-500" style={{ width: `${itemProgress}%` }} />
                  </div>
                  <div className="text-xs text-[hsl(var(--phenix-charcoal-light))]">{completedCount}/{items.length} items · {itemProgress}%</div>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  {items.map((it, idx) => (
                    <div key={it.id} className={`p-4 rounded-xl border ${it.completed ? 'border-[hsl(var(--phenix-gold))] bg-[hsl(var(--phenix-gold))]/10' : 'border-[hsl(var(--phenix-sage))] bg-white'}`}>
                      <div className="text-sm font-medium text-[hsl(var(--phenix-charcoal))]">{it.name}</div>
                      <div className="text-xs text-[hsl(var(--phenix-charcoal-light))] mt-1">{it.completed ? 'Verified' : idx === currentItemIndex ? 'In progress' : 'Pending'}</div>
                    </div>
                  ))}
                </div>
                <div className="mt-4">
                  <button className="text-sm underline story-link" onClick={() => setSummaryOpen(true)}>Open detailed summary</button>
                </div>
              </div>
            </section>
            ) : (
              <section className="p-4 md:p-6">
                <PreStartPanel
                  claimId={claimId}
                  customerName={customerName}
                  insurer={insurer}
                  items={items}
                  evidence={evidence}
                  claimDataJson={claimDataJson}
                  claimDataError={claimDataError}
                  onClaimDataChange={handleClaimDataChange}
                  onStart={handleResumeCall}
                />
              </section>
            )
          ) : (
            <>
              {/* Live transcript preview (left upper area) */}
              <section className="p-4 md:p-6">
                <div className="rounded-2xl border border-[hsl(var(--phenix-sage))] bg-white/80 backdrop-blur-md p-6 animate-fade-in">
                  <div className="text-2xl md:text-3xl leading-relaxed text-[hsl(var(--phenix-charcoal))] whitespace-pre-wrap min-h-[72px]">
                    {typedPreview || '…'}
                  </div>
                  <div className="mt-2 text-xs text-[hsl(var(--phenix-charcoal-light))]">Live agent transcript preview</div>
                </div>
              </section>


              {/* Dynamic board + ActionDock */}
              <div className="flex-1">
                {claimPhase === 'replacement' ? (
                  <div className="h-full overflow-y-auto p-4">
                    <ReplacementPhase
                      items={items}
                      customerName={customerName}
                      onBookConsultation={(date, time) => setClaimPhase('booked')}
                    />
                  </div>
                ) : (
                  renderRightBoard()
                )}
              </div>
            </>
          )}
        </main>

        {/* Right: Fixed Call Panel column */}
        <aside className="hidden md:block h-[calc(100vh-96px)] sticky top-[96px] border-l border-[hsl(var(--phenix-sage))] bg-white/50 backdrop-blur">
          <div className="h-full p-4">
            <div className="h-full rounded-[28px] border border-[hsl(var(--phenix-sage))] bg-white/80 backdrop-blur-xl shadow-2xl overflow-hidden">
              <CallPanel
                messages={messages}
                isConnected={isConnected}
                muted={muted}
                onToggleMute={handleToggleMute}
                onEndCall={handleEndCall}
                stageCount={stageCount}
                activeStage={activeStage}
                mode={commMode}
                isActive={callActive}
                isAgentSpeaking={isAgentSpeaking}
                isUserSpeaking={isUserSpeaking}
                hasEverStarted={hasEverStarted}
                onSwitchToChat={() => setCommMode('chat')}
                onSwitchToCall={() => setCommMode('call')}
                onResumeCall={handleResumeCall}
              />
            </div>
          </div>
        </aside>

        {/* Summary Modal */}
        <SummaryModal
          open={summaryOpen}
          onOpenChange={(o) => setSummaryOpen(o)}
          claimId={claimId}
          customerName={customerName}
          insurer={insurer}
          items={items}
          evidence={evidence}
          communications={[]}
        />

        {/* Attachment Preview Dialog */}
        <Dialog open={previewOpen} onOpenChange={setPreviewOpen}>
          <DialogContent className="max-w-3xl">
            <DialogHeader>
              <DialogTitle className="text-[hsl(var(--phenix-charcoal))]">{previewItem?.name || 'Preview'}</DialogTitle>
            </DialogHeader>
            <div className="mt-2 space-y-4">
              {previewItem?.type === 'image' ? (
                <img src={previewItem.url} alt={previewItem.name} className="max-h-[70vh] w-full object-contain rounded-xl" loading="lazy" />
              ) : previewItem ? (
                <>
                  <iframe src={previewItem.url} className="w-full h-[70vh] rounded-xl" title={previewItem.name} />
                  <div className="text-xs text-[hsl(var(--phenix-charcoal-light))]">
                    If the preview is blocked by your browser, you can
                    <a className="underline ml-1 story-link" href={previewItem.url} target="_blank" rel="noopener noreferrer">open it in a new tab</a>.
                  </div>
                </>
              ) : null}

              {/* Audit Result Section */}
              {previewItem?.auditStatus && (
                <div className="border-t border-[hsl(var(--phenix-sage))] pt-4 space-y-3">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-medium text-[hsl(var(--phenix-charcoal))]">Audit Result</span>
                    <Badge variant={
                      previewItem.auditStatus === 'approved' ? 'default' :
                      previewItem.auditStatus === 'rejected' ? 'destructive' :
                      'secondary'
                    }>
                      {previewItem.auditStatus === 'approved' ? 'Approved' :
                       previewItem.auditStatus === 'rejected' ? 'Rejected' :
                       previewItem.auditStatus === 'manual_review' ? 'Manual Review' :
                       'Verifying'}
                    </Badge>
                  </div>

                  {(() => {
                    const parsedResults = parseAuditResult(previewItem.auditResult);
                    return parsedResults.length > 0 ? (
                      <div className="space-y-2">
                        {parsedResults.map((item, idx) => (
                          <div
                            key={idx}
                            className={`p-3 rounded-lg border ${
                              item.status === 'accepted'
                                ? 'bg-green-50 border-green-200'
                                : 'bg-red-50 border-red-200'
                            }`}
                          >
                          <div className="flex items-start gap-2">
                            <span className="text-lg">
                              {item.status === 'accepted' ? '✓' : '✗'}
                            </span>
                            <div className="flex-1 space-y-1">
                              <p className="text-sm font-medium text-[hsl(var(--phenix-charcoal))]">
                                {item.type && `[${item.type}] `}{item.requirement}
                              </p>
                              {item.comments && (
                                <p className="text-xs text-[hsl(var(--phenix-charcoal-light))]">
                                  {item.comments}
                                </p>
                              )}
                              {item.missing && Array.isArray(item.missing) && item.missing.length > 0 && (
                                <div className="text-xs text-[hsl(var(--phenix-charcoal-light))]">
                                  Missing: {item.missing.join(', ')}
                                </div>
                              )}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : previewItem.auditStatus === 'manual_review' ? (
                    <div className="p-3 rounded-lg bg-blue-50 border border-blue-200">
                      <p className="text-sm text-[hsl(var(--phenix-charcoal))]">
                        此文件需要人工复核，审核人员将尽快处理。
                      </p>
                    </div>
                  ) : null;
                  })()}
                </div>
              )}
            </div>
          </DialogContent>
        </Dialog>

        {/* Connection Status Display */}
        <ConnectionStatus 
          status={conversation.status || 'disconnected'}
          error={connectionError}
          conversationId={conversationId}
          callActive={callActive}
        />

      </div>
    </div>
  );
};

export default PhenixChatNew;
