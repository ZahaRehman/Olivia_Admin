import { apiPost, apiGet } from './apiClient';
import type { CreateClaimRequest, CreateClaimResponse, GetClaimsParams, PaginatedClaimsResponse, ExtractEmailRequest, ExtractEmailResponse, ClaimDetails, SendAccessEmailResponse } from '@/types/api';

export async function createClaim(
  data: CreateClaimRequest
): Promise<CreateClaimResponse> {
  return apiPost<CreateClaimResponse>(
    'claims',
    data,
    { requireAuth: true }
  );
}

export async function extractEmailDetails(
  data: ExtractEmailRequest
): Promise<ExtractEmailResponse> {
  return apiPost<ExtractEmailResponse>(
    'claims/extract-email',
    data,
    { requireAuth: true }
  );
}

function buildQueryParams(params: GetClaimsParams): string {
  const queryParams = new URLSearchParams();
  
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') {
      queryParams.append(key, String(value));
    }
  });
  
  return queryParams.toString();
}

export async function getAllClaims(
  params: GetClaimsParams = {},
  options?: { signal?: AbortSignal }
): Promise<PaginatedClaimsResponse> {
  const queryString = buildQueryParams(params);
  const endpoint = queryString ? `claims?${queryString}` : 'claims';
  
  return apiGet<PaginatedClaimsResponse>(
    endpoint,
    { 
      requireAuth: true,
      signal: options?.signal
    }
  );
}

export async function sendClaimAccessEmail(
  claimId: string
): Promise<SendAccessEmailResponse> {
  return apiPost<SendAccessEmailResponse>(
    `claims/${encodeURIComponent(claimId)}/send-access-email`,
    undefined,
    { requireAuth: true }
  );
}

/**
 * Get comprehensive claim details (Public endpoint - no auth required)
 * @param claimId - The claim ID (e.g., 'PHX-2025-313')
 * @returns Complete claim details with all related data
 */
export async function getClaimDetails(
  claimId: string
): Promise<ClaimDetails> {
  return apiGet<ClaimDetails>(
    `claims/${claimId}/details`,
    { requireAuth: false }
  );
}
