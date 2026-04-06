/**
 * API Response Types
 */

export interface LoginRequest {
  email: string;
  password: string;
}

export interface LoginResponse {
  accessToken: string;
  refreshToken: string;
  user: User;
}

export interface User {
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

export interface ApiError {
  message: string;
  statusCode?: number;
  errors?: Record<string, string[]>;
}

export interface ClaimItem {
  category: string;
  description: string;
  estimatedValue?: number;
}

export interface CreateClaimRequest {
  claimId?: string;
  claimantName?: string;
  claimantEmail?: string;
  insurerName: string;
  policyNumber: string;
  items: ClaimItem[];
  summary?: string;
  isDemo?: boolean;
  // Claim Details
  claimDescription?: string;
  numberOfClaimItems?: number;
  excess?: number;
  perItemLimit?: number;
  policyLimit?: number;
  delegatedAuthority?: boolean;
  // Insured Person
  insuredFirstName?: string;
  insuredLastName?: string;
  // Contact Person
  contactFirstName?: string;
  contactLastName?: string;
  relationshipToInsured?: string;
  contactEmail?: string;
  contactMobile?: string;
  contactHomePhone?: string;
  preferredContact?: string;
  brokerage?: string;
}

export interface ClaimItemResponse {
  id: number;
  itemNumber: number;
  category: string;
  description: string;
  estimatedValue: number | null;
  status: string;
  notes: string | null;
  createdAt: string;
  updatedAt: string | null;
}

export interface CreateClaimResponse {
  id: number;
  claimId: string;
  userId: string | null;
  claimantName: string | null;
  claimantEmail: string | null;
  insurerName: string | null;
  policyNumber: string | null;
  items: ClaimItemResponse[];
  status: string;
  summary: string | null;
  isDemo: boolean | null;
  createdAt: string;
  updatedAt: string | null;
}

export interface Claim {
  id: number;
  claimId: string;
  userId: string | null;
  claimantName: string | null;
  claimantEmail: string | null;
  insurerName: string | null;
  policyNumber: string | null;
  items: ClaimItemResponse[];
  status: string;
  summary: string | null;
  isDemo: boolean | null;
  createdAt: string;
  updatedAt: string | null;
  conversationId?: string | null;
  conversationStatus?: string | null;
}

export interface GetClaimsParams {
  page?: number;
  limit?: number;
  status?: 'ongoing' | 'approved' | 'rejected' | 'pending' | 'closed';
  claimId?: string;
  insurerName?: string;
  sortBy?: 'createdAt' | 'updatedAt' | 'claimId' | 'status' | 'insurerName';
  sortOrder?: 'asc' | 'desc';
}

export interface PaginatedClaimsResponse {
  data: Claim[];
  meta: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
    hasNext: boolean;
    hasPrevious: boolean;
  };
}

export interface SendAccessEmailResponse {
  claimId: string;
  email: string;
  message: string;
}

export interface ActiveChat {
  chatId: string;
  userId: string;
  lastMessageAt: number;
  status: 'active' | 'ended';
}

export interface ChatMessage {
  sender: 'user' | 'ai';
  message: string;
  timestamp: number;
}

export interface ChatMessages {
  chatId: string;
  messages: ChatMessage[];
}

// Email Extraction API Types
export interface ExtractEmailRequest {
  email: string;
}

export interface Claimant {
  address?: string | null;
  city?: string | null;
  email?: string | null;
  first_name?: string | null;
  full_name?: string | null;
  last_name?: string | null;
  phone?: string | null;
}

export interface Incident {
  incident_date?: string | null;
  incident_description?: string | null;
  incident_type?: string | null;
  police_report_reference?: string | null;
  report_date?: string | null;
}

export interface DescribedValue {
  amount?: number | null;
  currency?: string | null;
  source?: string | null;
}

export interface ExtractedItem {
  brand?: string | null;
  category?: string | null;
  described_value?: DescribedValue | null;
  loss_circumstances?: string | null;
  loss_city?: string | null;
  loss_date?: string | null;
  name?: string | null;
  other_item_details?: string | null;
}

export interface Policy {
  other_policy_details?: string | null;
  policy_holder_name?: string | null;
  policy_id?: string | null;
}

export interface ExtractEmailResponse {
  claim_id?: string | null;
  claimant?: Claimant | null;
  incident?: Incident | null;
  insurer?: any | null;
  items?: ExtractedItem[] | null;
  other_details?: string | null;
  policy?: Policy | null;
}

// Claim Details API Types
export interface Evidence {
  id: number;
  claimItemId: number;
  evidenceType: 'photo' | 'document' | 'video' | 'receipt' | 'appraisal' | null;
  filePath: string | null;
  gcsUrl: string | null;
  vertexAiDocId: string | null;
  auditStatus: 'pending' | 'approved' | 'rejected' | 'manual_review' | 'error';
  auditResult: any | null;
  metadata: any;
  auditTimestamp: string | null;
  signedUrl: string | null;
  signedUrlExpiresAt: string | null;
  createdAt: string;
}

export interface Valuation {
  id: number;
  claimItemId: number;
  amount: number | null;
  status: 'pending' | 'approved' | 'rejected';
  notes: string | null;
  createdAt: string;
  updatedAt: string | null;
}

export interface ItemEvaluation {
  id: number;
  claimItemId: number;
  evaluationStatus: 'pending' | 'in_progress' | 'approved' | 'rejected' | 'needs_review' | 'escalated';
  evaluationResult: string | null;
  evaluationCriteria: any;
  evaluatorId: string | null;
  evaluatorType: 'agent' | 'user' | 'system' | null;
  confidenceScore: number | null;
  reasoning: string | null;
  notes: string | null;
  metadata: any;
  createdAt: string;
  updatedAt: string | null;
  evaluatedAt: string | null;
}

export interface ClaimItemDetails {
  id: number;
  itemNumber: number;
  category: string;
  description: string;
  estimatedValue: number | null;
  status: string;
  notes: string | null;
  createdAt: string;
  updatedAt: string | null;
  evidence: Evidence[];
  valuations: Valuation[];
  evaluations: ItemEvaluation[];
}

export interface TimelineEntry {
  id: number;
  claimId: string;
  eventType: string;
  description: string | null;
  timestamp: string;
  actorId: string | null;
  actorType: 'user' | 'agent' | 'system' | null;
  metadata: any;
}

export interface ConversationMessage {
  id: string;
  conversationId: string;
  messageType: 'user' | 'assistant';
  content: string;
  timestampMs: number;
  createdAt: string;
}

export interface Conversation {
  id: string;
  claimId: string;
  elevenlabsConversationId: string | null;
  userName: string | null;
  agentId: string | null;
  status: string;
  summary: string | null;
  deviceId: string | null;
  startedAt: string;
  endedAt: string | null;
  messages: ConversationMessage[];
}

export interface ClaimDetails {
  id: number;
  claimId: string;
  userId: string | null;
  claimantName: string | null;
  claimantEmail: string | null;
  insurerName: string | null;
  policyNumber: string | null;
  items: ClaimItemDetails[];
  status: string;
  summary: string | null;
  isDemo: boolean | null;
  createdAt: string;
  updatedAt: string | null;
  timeline: TimelineEntry[];
  conversations?: Conversation[];
}

