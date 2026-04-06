import React, { useCallback, useEffect, useState, useRef } from "react";
import { useSearchParams } from "react-router-dom";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Copy, RefreshCw, List, MessagesSquare, Plus, ArrowLeft, Mail, X, Eye, User, Building, Calendar, Package } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { Badge } from "@/components/ui/badge";
import { createClaim, getAllClaims, extractEmailDetails, sendClaimAccessEmail } from "@/services/claimsService";
import { ApiClientError } from "@/services/apiClient";
import { getErrorMessage } from "@/lib/errorMessages";
import { logger } from "@/lib/logger";
import { API_CONFIG } from "@/config/api";
import type { ClaimItem, CreateClaimRequest, Claim, GetClaimsParams, PaginatedClaimsResponse } from "@/types/api";
import ClaimDetailsModal from "./ClaimDetailsModal";
import { CopyableInput } from "../CopyableInput";

interface ClaimsSectionProps {
  onOpenLive: (claimId: string, conversationId?: string) => void;
}

function generateClaimId() {
  const year = new Date().getFullYear();
  const rand = Math.floor(Math.random() * 1000)
    .toString()
    .padStart(3, "0");
  return `PHX-${year}-${rand}`;
}

type ClaimListItem = Claim & {
  claim_id?: string;
  token?: string | null;
  link_expires_at?: string | null;
};

const ClaimsSection: React.FC<ClaimsSectionProps> = ({ onOpenLive }) => {
  const { toast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const [view, setView] = useState<"list" | "create">("list");
  const [emailText, setEmailText] = useState("");
  const [extracting, setExtracting] = useState(false);

  // Confidence level type
  type ConfidenceLevel = 'high' | 'medium' | 'low' | null;

  // Original claim fields (keep as-is)
  const [claimId, setClaimId] = useState("");
  const [claimantName, setClaimantName] = useState("");
  const [claimantEmail, setClaimantEmail] = useState("");
  const [insurerName, setInsurerName] = useState("");
  const [policyNumber, setPolicyNumber] = useState("");
  const [summary, setSummary] = useState("");
  const [items, setItems] = useState<ClaimItem[]>([{ category: "", description: "", estimatedValue: undefined }]);
  const [creating, setCreating] = useState(false);
  const [showItemsForm, setShowItemsForm] = useState(false);
  const [sendingEmailId, setSendingEmailId] = useState<string | null>(null);

  // NEW additional fields from image
  const [claimDescription, setClaimDescription] = useState("");
  const [numberOfClaimItems, setNumberOfClaimItems] = useState<number | undefined>(undefined);
  const [excess, setExcess] = useState<number | undefined>(undefined);
  const [perItemLimit, setPerItemLimit] = useState<number | undefined>(undefined);
  const [policyLimit, setPolicyLimit] = useState<number | undefined>(undefined);
  const [delegatedAuthority, setDelegatedAuthority] = useState(false);
  // NEW: Insured person details
  const [insuredFirstName, setInsuredFirstName] = useState("");
  const [insuredLastName, setInsuredLastName] = useState("");
  // NEW: Account field
  const [account, setAccount] = useState("");
  
  const [contactFirstName, setContactFirstName] = useState("");
  const [contactLastName, setContactLastName] = useState("");
  const [relationshipToInsured, setRelationshipToInsured] = useState("");
  const [contactEmail, setContactEmail] = useState("");
  const [contactMobile, setContactMobile] = useState("");
  const [contactHomePhone, setContactHomePhone] = useState("");
  const [preferredContact, setPreferredContact] = useState("");
  const [brokerage, setBrokerage] = useState("");

  // Suggested values for dropdowns (highlighted but not selected)
  const [suggestedPreferredContact, setSuggestedPreferredContact] = useState<string | null>(null);

  // Confidence levels for each field (for AI extraction highlighting)
  const [fieldConfidence, setFieldConfidence] = useState<Record<string, ConfidenceLevel>>({});

  // Helper function to get confidence-based styling (border only)
  const getConfidenceClass = (fieldName: string): string => {
    const confidence = fieldConfidence[fieldName];
    if (!confidence) return "";
    switch (confidence) {
      case 'high': return "ring-2 ring-green-500";
      case 'medium': return "ring-2 ring-amber-500";
      case 'low': return "ring-2 ring-red-500";
      default: return "";
    }
  };

  // Helper to clear confidence when user edits a field
  const clearConfidence = (fieldName: string) => {
    setFieldConfidence(prev => {
      const next = { ...prev };
      delete next[fieldName];
      return next;
    });
  };

  const [claims, setClaims] = useState<ClaimListItem[]>([]);
  const [loadingClaims, setLoadingClaims] = useState(false);
  const [pagination, setPagination] = useState({
    page: 1,
    limit: 20,
    total: 0,
    totalPages: 0,
    hasNext: false,
    hasPrevious: false,
  });
  const [filters, setFilters] = useState<GetClaimsParams>({
    status: undefined,
    claimId: undefined,
    insurerName: undefined,
    sortBy: "createdAt",
    sortOrder: "desc",
  });
  const [selectedClaimId, setSelectedClaimId] = useState<string | null>(null);
  const [isDetailsModalOpen, setIsDetailsModalOpen] = useState(false);
  const [detailsModalInitialTab, setDetailsModalInitialTab] = useState<string>('overview');
  const abortControllerRef = useRef<AbortController | null>(null);
  const requestIdRef = useRef<number>(0);

  const resetForm = useCallback(() => {
    // Original fields
    setClaimId("");
    setClaimantName("");
    setClaimantEmail("");
    setInsurerName("");
    setPolicyNumber("");
    setSummary("");
    setItems([{ category: "", description: "", estimatedValue: undefined }]);
    setEmailText("");
    setShowItemsForm(false);
    
    // Additional fields
    setClaimDescription("");
    setNumberOfClaimItems(undefined);
    setExcess(undefined);
    setPerItemLimit(undefined);
    setPolicyLimit(undefined);
    setDelegatedAuthority(false);
    
    // Customer details
    setInsuredFirstName("");
    setInsuredLastName("");
    setAccount("");
    
    setContactFirstName("");
    setContactLastName("");
    setRelationshipToInsured("");
    setContactEmail("");
    setContactMobile("");
    setContactHomePhone("");
    setPreferredContact("");
    setBrokerage("");
    
    // Clear suggested dropdown values
    setSuggestedPreferredContact(null);
    
    // Clear confidence levels
    setFieldConfidence({});
  }, []);

  const extractClaimDetails = async () => {
    if (!emailText.trim()) {
      toast({
        title: "Email required",
        description: "Please paste an email to extract details from.",
        variant: "destructive",
      });
      return;
    }

    setExtracting(true);
    try {
      const response = await extractEmailDetails({ email: emailText });
      
      // Helper to extract value and confidence from new format
      const extractField = (data: any): { value: any; confidence: ConfidenceLevel } => {
        if (data && typeof data === 'object' && 'value' in data) {
          return { 
            value: data.value, 
            confidence: (data.confidence as ConfidenceLevel) || null 
          };
        }
        return { value: data, confidence: null };
      };

      const confidenceMap: Record<string, ConfidenceLevel> = {};

      // Map new_claim_details section
      const newClaimDetails = (response as any).new_claim_details;
      if (newClaimDetails) {
        const claimIdField = extractField(newClaimDetails.claim_id);
        if (claimIdField.value) {
          setClaimId(claimIdField.value);
          if (claimIdField.confidence) confidenceMap['claimId'] = claimIdField.confidence;
        }

        const claimantNameField = extractField(newClaimDetails.claimant_name);
        if (claimantNameField.value) {
          setClaimantName(claimantNameField.value);
          if (claimantNameField.confidence) confidenceMap['claimantName'] = claimantNameField.confidence;
        }

        const claimantEmailField = extractField(newClaimDetails.claimant_email);
        if (claimantEmailField.value) {
          setClaimantEmail(claimantEmailField.value);
          if (claimantEmailField.confidence) confidenceMap['claimantEmail'] = claimantEmailField.confidence;
        }

        const insurerField = extractField(newClaimDetails.insurer_name);
        if (insurerField.value) {
          setInsurerName(insurerField.value);
          if (insurerField.confidence) confidenceMap['insurerName'] = insurerField.confidence;
        }

        const policyField = extractField(newClaimDetails.policy_number);
        if (policyField.value) {
          setPolicyNumber(policyField.value);
          if (policyField.confidence) confidenceMap['policyNumber'] = policyField.confidence;
        }

        const summaryField = extractField(newClaimDetails.summary);
        if (summaryField.value) {
          setSummary(summaryField.value);
          if (summaryField.confidence) confidenceMap['summary'] = summaryField.confidence;
        }
      }

      // Map claim_details section
      const claimDetails = (response as any).claim_details;
      if (claimDetails) {
        const descField = extractField(claimDetails.claim_description);
        if (descField.value) {
          setClaimDescription(descField.value);
          if (descField.confidence) confidenceMap['claimDescription'] = descField.confidence;
        }

        const numItemsField = extractField(claimDetails.number_of_claim_items);
        if (numItemsField.value !== undefined) {
          setNumberOfClaimItems(parseInt(numItemsField.value) || undefined);
          if (numItemsField.confidence) confidenceMap['numberOfClaimItems'] = numItemsField.confidence;
        }

        const excessField = extractField(claimDetails.excess);
        if (excessField.value !== undefined) {
          setExcess(parseFloat(excessField.value) || undefined);
          if (excessField.confidence) confidenceMap['excess'] = excessField.confidence;
        }

        const perItemField = extractField(claimDetails.per_item_limit);
        if (perItemField.value !== undefined) {
          setPerItemLimit(parseFloat(perItemField.value) || undefined);
          if (perItemField.confidence) confidenceMap['perItemLimit'] = perItemField.confidence;
        }

        const policyLimitField = extractField(claimDetails.policy_limit);
        if (policyLimitField.value !== undefined) {
          setPolicyLimit(parseFloat(policyLimitField.value) || undefined);
          if (policyLimitField.confidence) confidenceMap['policyLimit'] = policyLimitField.confidence;
        }

        const delegatedField = extractField(claimDetails.delegated_authority);
        if (delegatedField.value !== undefined) {
          const val = delegatedField.value;
          setDelegatedAuthority(val === true || val === 'Yes' || val === 'yes');
          if (delegatedField.confidence) confidenceMap['delegatedAuthority'] = delegatedField.confidence;
        }
      }

      // Map customer_details section
      const customerDetails = (response as any).customer_details;
      if (customerDetails) {
        const accountField = extractField(customerDetails.account);
        if (accountField.value) {
          setAccount(accountField.value);
          if (accountField.confidence) confidenceMap['account'] = accountField.confidence;
        }

        const insuredFirstField = extractField(customerDetails.insured_first_name);
        if (insuredFirstField.value) {
          setInsuredFirstName(insuredFirstField.value);
          if (insuredFirstField.confidence) confidenceMap['insuredFirstName'] = insuredFirstField.confidence;
        }

        const insuredLastField = extractField(customerDetails.insured_last_name);
        if (insuredLastField.value) {
          setInsuredLastName(insuredLastField.value);
          if (insuredLastField.confidence) confidenceMap['insuredLastName'] = insuredLastField.confidence;
        }

        const contactFirstField = extractField(customerDetails.contact_first_name);
        if (contactFirstField.value) {
          setContactFirstName(contactFirstField.value);
          if (contactFirstField.confidence) confidenceMap['contactFirstName'] = contactFirstField.confidence;
        }

        const contactLastField = extractField(customerDetails.contact_last_name);
        if (contactLastField.value) {
          setContactLastName(contactLastField.value);
          if (contactLastField.confidence) confidenceMap['contactLastName'] = contactLastField.confidence;
        }

        const relationshipField = extractField(customerDetails.relationship_to_insured);
        if (relationshipField.value) {
          setRelationshipToInsured(relationshipField.value);
          if (relationshipField.confidence) confidenceMap['relationshipToInsured'] = relationshipField.confidence;
        }

        const contactEmailField = extractField(customerDetails.contact_email);
        if (contactEmailField.value) {
          setContactEmail(contactEmailField.value);
          if (contactEmailField.confidence) confidenceMap['contactEmail'] = contactEmailField.confidence;
        }

        const mobileField = extractField(customerDetails.contact_mobile);
        if (mobileField.value) {
          setContactMobile(mobileField.value);
          if (mobileField.confidence) confidenceMap['contactMobile'] = mobileField.confidence;
        }

        const homePhoneField = extractField(customerDetails.contact_home_phone);
        if (homePhoneField.value) {
          setContactHomePhone(homePhoneField.value);
          if (homePhoneField.confidence) confidenceMap['contactHomePhone'] = homePhoneField.confidence;
        }

        const brokerageField = extractField(customerDetails.brokerage);
        if (brokerageField.value) {
          setBrokerage(brokerageField.value);
          if (brokerageField.confidence) confidenceMap['brokerage'] = brokerageField.confidence;
        }

        // Preferred contact - suggest but don't select
        const preferredField = extractField(customerDetails.preferred_contact);
        if (preferredField.value) {
          setSuggestedPreferredContact(preferredField.value.toLowerCase());
          if (preferredField.confidence) confidenceMap['preferredContact'] = preferredField.confidence;
        }
      }

      // Map items array
      const itemsArray = (response as any).items;
      if (itemsArray && Array.isArray(itemsArray) && itemsArray.length > 0) {
        const mappedItems = itemsArray.map((item: any, idx: number) => {
          const categoryField = extractField(item.category);
          const descField = extractField(item.description);
          const valueField = extractField(item.estimated_value);

          if (categoryField.confidence) confidenceMap[`item_${idx}_category`] = categoryField.confidence;
          if (descField.confidence) confidenceMap[`item_${idx}_description`] = descField.confidence;
          if (valueField.confidence) confidenceMap[`item_${idx}_value`] = valueField.confidence;

          return {
            category: categoryField.value || "",
            description: descField.value || "",
            estimatedValue: valueField.value ? parseFloat(String(valueField.value).replace(/[^0-9.]/g, '')) : undefined
          };
        });
        setItems(mappedItems);
        setShowItemsForm(true);
      }

      // Set all confidence levels
      setFieldConfidence(confidenceMap);

      toast({ 
        title: "Details extracted", 
        description: "Review the highlighted fields - colors indicate AI confidence levels." 
      });
    } catch (e: any) {
      logger.error("[ClaimsSection] extraction failed", e);
      toast({ 
        title: "Extraction failed", 
        description: e?.message || "Failed to extract details from email",
        variant: "destructive" 
      });
    } finally {
      setExtracting(false);
    }
  };

  const handleCreateClaim = async () => {
    // Validate all required fields
    const missingFields: string[] = [];
    
    if (!claimId.trim()) {
      missingFields.push("Claim ID");
    }
    if (!claimantName.trim()) {
      missingFields.push("Claimant Name");
    }
    if (!claimantEmail.trim()) {
      missingFields.push("Claimant Email");
    } else {
      // Validate email format
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!emailRegex.test(claimantEmail.trim())) {
        toast({
          title: "Invalid email format",
          description: "Please enter a valid email address.",
          variant: "destructive",
        });
        return;
      }
    }
    if (!insurerName.trim()) {
      missingFields.push("Insurer Name");
    }
    if (!policyNumber.trim()) {
      missingFields.push("Policy Number");
    }
    
    if (missingFields.length > 0) {
      toast({
        title: "Required fields missing",
        description: `Please fill in the following required fields: ${missingFields.join(", ")}.`,
        variant: "destructive",
      });
      return;
    }

    const validItems = items.filter((item) => item.category.trim() && item.description.trim());

    if (validItems.length === 0) {
      toast({
        title: "Items required",
        description: "At least one item with category and description is required.",
        variant: "destructive",
      });
      return;
    }

    setCreating(true);
    try {
      const payload: CreateClaimRequest = {
        claimId: claimId.trim(),
        claimantName: claimantName,
        claimantEmail: claimantEmail.trim(),
        insurerName: insurerName.trim(),
        policyNumber: policyNumber.trim(),
        items: validItems.map((item) => ({
          category: item.category.trim(),
          description: item.description.trim(),
          estimatedValue: item.estimatedValue || undefined,
        })),
        summary: summary.trim() || undefined,
        // Claim Details
        claimDescription: claimDescription.trim() || undefined,
        numberOfClaimItems: numberOfClaimItems || undefined,
        excess: excess || undefined,
        perItemLimit: perItemLimit || undefined,
        policyLimit: policyLimit || undefined,
        delegatedAuthority: delegatedAuthority,
        // Insured Person
        insuredFirstName: insuredFirstName.trim() || undefined,
        insuredLastName: insuredLastName.trim() || undefined,
        // Contact Person
        contactFirstName: contactFirstName.trim() || undefined,
        contactLastName: contactLastName.trim() || undefined,
        relationshipToInsured: relationshipToInsured.trim() || undefined,
        contactEmail: contactEmail.trim() || undefined,
        contactMobile: contactMobile.trim() || undefined,
        contactHomePhone: contactHomePhone.trim() || undefined,
        preferredContact: preferredContact || undefined,
        brokerage: brokerage.trim() || undefined,
      };

      const response = await createClaim(payload);

      toast({
        title: "Claim created",
        description: `Claim ${response.claimId} has been created successfully.`,
      });

      setView("list");
      resetForm();
      reloadClaims();
    } catch (err) {
      logger.error("[ClaimsSection] create failed", err);
      
      let errorMessage = "Failed to create claim";
      let errorTitle = "Creation failed";
      
      if (err instanceof ApiClientError) {
        // Check if there are field-specific errors
        if (err.errors && Object.keys(err.errors).length > 0) {
          const fieldErrors = Object.entries(err.errors)
            .map(([field, messages]) => {
              // Map backend field names to user-friendly names
              const fieldMap: Record<string, string> = {
                claimId: "Claim ID",
                claimantName: "Claimant Name",
                claimantEmail: "Claimant Email",
                insurerName: "Insurer Name",
                policyNumber: "Policy Number",
              };
              const friendlyName = fieldMap[field] || field;
              return `${friendlyName}: ${messages.join(", ")}`;
            })
            .join("\n");
          
          errorTitle = "Validation Error";
          errorMessage = fieldErrors || err.message || getErrorMessage(err.statusCode);
        } else {
          errorMessage = err.message || getErrorMessage(err.statusCode);
        }
      } else if (err instanceof Error) {
        errorMessage = err.message;
      }

      toast({
        title: errorTitle,
        description: errorMessage,
        variant: "destructive",
      });
    } finally {
      setCreating(false);
    }
  };

  const reloadClaims = useCallback(async () => {
    // Cancel any pending request
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }

    // Create new abort controller for this request
    const abortController = new AbortController();
    abortControllerRef.current = abortController;

    // Generate unique request ID to track the latest request
    const currentRequestId = ++requestIdRef.current;

    setLoadingClaims(true);
    // Clear claims immediately when starting a new load to prevent showing stale data
    setClaims([]);
    
    try {
      const params: GetClaimsParams = {
        page: pagination.page,
        limit: pagination.limit,
        ...filters,
      };

      // Check if request was aborted before making the call
      if (abortController.signal.aborted) {
        return;
      }

      const response = await getAllClaims(params, { signal: abortController.signal });

      // Check if this is still the latest request (not aborted and request ID matches)
      if (abortController.signal.aborted || currentRequestId !== requestIdRef.current) {
        logger.debug("[ClaimsSection] Ignoring stale response, request was cancelled or superseded");
        return;
      }

      const claimsList: ClaimListItem[] = (response.data || []).map((claim) => ({
        ...claim,
        claim_id: claim.claimId,
      }));

      // Only update state if this is still the latest request
      if (currentRequestId === requestIdRef.current && !abortController.signal.aborted) {
      setClaims(claimsList);
      setPagination((prev) => ({
        ...prev,
          total: response.meta?.total || 0,
          totalPages: response.meta?.totalPages || 0,
          hasNext: response.meta?.hasNext || false,
          hasPrevious: response.meta?.hasPrevious || false,
      }));
      }
    } catch (e) {
      // Ignore abort errors - check for both AbortError and ApiClientError with cancellation
      const isAbortError = e instanceof Error && e.name === 'AbortError';
      const isCancelledRequest = e instanceof ApiClientError && 
        (e.statusCode === 0 || e.message.toLowerCase().includes('cancelled') || e.message.toLowerCase().includes('canceled'));
      const isAborted = abortController.signal.aborted;
      
      if (isAbortError || isCancelledRequest || isAborted) {
        logger.debug("[ClaimsSection] Request was aborted or cancelled");
        return;
      }

      // Only handle error if this is still the latest request
      if (currentRequestId === requestIdRef.current) {
      logger.error("[ClaimsSection] load claims failed", e);
        // Clear claims on error to prevent showing stale data
        setClaims([]);
        setPagination((prev) => ({
          ...prev,
          total: 0,
          totalPages: 0,
          hasNext: false,
          hasPrevious: false,
        }));
      toast({
        title: "Failed to load claims",
        description: e instanceof Error ? e.message : "Please try again later",
        variant: "destructive",
      });
      }
    } finally {
      // Only update loading state if this is still the latest request
      if (currentRequestId === requestIdRef.current) {
      setLoadingClaims(false);
      }
    }
  }, [pagination.page, pagination.limit, filters, toast]);

  useEffect(() => {
    reloadClaims();
    
    // Cleanup: cancel any pending requests when component unmounts or dependencies change
    return () => {
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
        abortControllerRef.current = null;
      }
    };
  }, [reloadClaims]);

  const handlePageChange = (newPage: number) => {
    setPagination((prev) => ({ ...prev, page: newPage }));
  };

  const handleFilterChange = (key: keyof GetClaimsParams, value: string | undefined) => {
    // Clear claims immediately when filter changes to prevent showing stale data
    setClaims([]);
    setFilters((prev) => ({ ...prev, [key]: value || undefined }));
    setPagination((prev) => ({ ...prev, page: 1 }));
  };

  const getStatusBadge = (claim: ClaimListItem) => {
    // Check if link is expired first
    if (claim.link_expires_at && new Date(claim.link_expires_at) < new Date()) {
      return <Badge variant="destructive">Link Expired</Badge>;
    }
    
    const statusLower = claim.status?.toLowerCase() || '';
    
    // Status badges matching the image
    if (statusLower === "sufficient") {
      return <Badge className="bg-green-500 hover:bg-green-600">Sufficient</Badge>;
    }
    if (statusLower === "insufficient") {
      return <Badge className="bg-orange-500 hover:bg-orange-600">Insufficient</Badge>;
    }
    if (statusLower === "pending") {
      return <Badge className="bg-blue-500 hover:bg-blue-600">Pending</Badge>;
    }
    if (statusLower === "new") {
      return <Badge variant="secondary">New</Badge>;
    }
    if (statusLower === "approved" || statusLower === "accepted") {
      return <Badge className="bg-green-500 hover:bg-green-600">Approved</Badge>;
    }
    if (statusLower === "ongoing" || statusLower === "in_progress") {
      return <Badge className="bg-blue-500 hover:bg-blue-600">Ongoing</Badge>;
    }
    if (statusLower === "rejected") {
      return <Badge variant="destructive">Rejected</Badge>;
    }
    if (statusLower === "closed") {
      return <Badge variant="outline">Closed</Badge>;
    }
    
    // Default fallback
    return <Badge variant="outline">{claim.status || 'Unknown'}</Badge>;
  };

  const formatDate = (date: string) => {
    try {
      const d = new Date(date);
      if (isNaN(d.getTime())) return 'Invalid Date';
      const day = String(d.getDate()).padStart(2, '0');
      const month = String(d.getMonth() + 1).padStart(2, '0');
      const year = d.getFullYear();
      const hours = String(d.getHours()).padStart(2, '0');
      const minutes = String(d.getMinutes()).padStart(2, '0');
      const seconds = String(d.getSeconds()).padStart(2, '0');
      return `${day}/${month}/${year} at ${hours}:${minutes}:${seconds}`;
    } catch {
      return 'Invalid Date';
    }
  };

  const copyClaimLink = (claim: ClaimListItem) => {
    const baseUrl = API_CONFIG.CLAIM_LINK_BASE_URL.replace(/\/$/, '');
    const claimId = claim.claimId || claim.claim_id || '';
    
    // Extract first name from claimantName (split by space and take first part)
    const claimantName = claim.claimantName || '';
    const fname = claimantName.split(' ')[0] || '';
    
    // Build the dynamic link with claimId and fname as query parameters
    const link = `${baseUrl}/chat-new?claimId=${encodeURIComponent(claimId)}&fname=${encodeURIComponent(fname)}`;
    
    navigator.clipboard.writeText(link);
    toast({ title: "Link copied", description: "Link with claim ID and first name has been copied to clipboard." });
  };

  const addItem = () => {
    setItems([...items, { category: "", description: "", estimatedValue: undefined }]);
  };

  const removeItem = (index: number) => {
    if (items.length > 1) {
      setItems(items.filter((_, i) => i !== index));
    }
  };

  const updateItem = (index: number, field: keyof ClaimItem, value: string | number | undefined) => {
    const updated = [...items];
    updated[index] = { ...updated[index], [field]: value };
    setItems(updated);
  };

  const handleSendAccessEmail = async (claimId?: string | null) => {
    if (!claimId) {
      toast({
        title: "Missing claim ID",
        description: "Cannot send email because the claim ID is unavailable.",
        variant: "destructive",
      });
      return;
    }

    try {
      setSendingEmailId(claimId);
      const response = await sendClaimAccessEmail(claimId);
      toast({
        title: "Email sent",
        description: response.message || `Access email sent to ${response.email || "claimant"}.`,
      });
    } catch (e: unknown) {
      logger.error("[ClaimsSection] send access email failed", e);
      const message =
        e instanceof ApiClientError
          ? e.message
          : e instanceof Error
            ? e.message
            : "Failed to send email";
      toast({
        title: "Failed to send email",
        description: message,
        variant: "destructive",
      });
    } finally {
      setSendingEmailId(null);
    }
  };

  if (view === "list") {
    return (
      <div className="space-y-6 h-full">
        <Card className="bg-white/90 border border-[hsl(var(--phenix-sage))] h-[calc(100vh-12rem)] flex flex-col">
          <CardHeader className="flex-shrink-0">
            <div className="flex items-center justify-between">
              <CardTitle className="flex items-center gap-2 text-foreground">
                <List className="w-5 h-5" /> All Claims
              </CardTitle>
              <div className="flex gap-2">
                <Button variant="outline" onClick={reloadClaims} size="sm">
                  <RefreshCw className="w-4 h-4 mr-2" /> Refresh
                </Button>
                <Button
                  onClick={() => {
                    resetForm();
                    setView("create");
                  }}
                  className="bg-[hsl(var(--phenix-gold))] text-[hsl(var(--phenix-charcoal))] hover:bg-[hsl(var(--phenix-gold-dark))]"
                >
                  <Plus className="w-4 h-4 mr-2" /> New Claim
                </Button>
              </div>
            </div>
          </CardHeader>
          <CardContent className="flex-1 overflow-hidden flex flex-col">
            <div className="space-y-4 mb-4 pb-4 border-b">
              <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                <div>
                  <Label htmlFor="filter-status">Status</Label>
                  <select
                    id="filter-status"
                    value={filters.status || ""}
                    onChange={(e) => handleFilterChange("status", e.target.value || undefined)}
                    className="w-full h-10 px-3 rounded-md border border-input bg-background"
                  >
                    <option value="">All Statuses</option>
                    <option value="ongoing">Ongoing</option>
                    <option value="approved">Approved</option>
                    <option value="rejected">Rejected</option>
                    <option value="pending">Pending</option>
                    <option value="closed">Closed</option>
                  </select>
                </div>
                <div>
                  <Label htmlFor="filter-claimId">Claim ID</Label>
                  <Input
                    id="filter-claimId"
                    value={filters.claimId || ""}
                    onChange={(e) => handleFilterChange("claimId", e.target.value || undefined)}
                    placeholder="Search by Claim ID"
                  />
                </div>
                <div>
                  <Label htmlFor="filter-insurer">Insurer</Label>
                  <Input
                    id="filter-insurer"
                    value={filters.insurerName || ""}
                    onChange={(e) => handleFilterChange("insurerName", e.target.value || undefined)}
                    placeholder="Search by Insurer"
                  />
                </div>
                <div>
                  <Label htmlFor="filter-sort">Sort By</Label>
                  <select
                    id="filter-sort"
                    value={`${filters.sortBy}-${filters.sortOrder}`}
                    onChange={(e) => {
                      const [sortBy, sortOrder] = e.target.value.split("-");
                      setFilters((prev) => ({ ...prev, sortBy: sortBy as any, sortOrder: sortOrder as any }));
                      setPagination((prev) => ({ ...prev, page: 1 }));
                    }}
                    className="w-full h-10 px-3 rounded-md border border-input bg-background"
                  >
                    <option value="createdAt-desc">Newest First</option>
                    <option value="createdAt-asc">Oldest First</option>
                    <option value="updatedAt-desc">Recently Updated</option>
                    <option value="updatedAt-asc">Least Recently Updated</option>
                    <option value="claimId-asc">Claim ID (A-Z)</option>
                    <option value="claimId-desc">Claim ID (Z-A)</option>
                    <option value="status-asc">Status (A-Z)</option>
                    <option value="status-desc">Status (Z-A)</option>
                    <option value="insurerName-asc">Insurer (A-Z)</option>
                    <option value="insurerName-desc">Insurer (Z-A)</option>
                  </select>
                </div>
              </div>
            </div>
            <div className="space-y-3 flex-1 overflow-y-auto">
              {loadingClaims && (
                <div className="text-[hsl(var(--phenix-charcoal-light))] text-center py-8">Loading claims...</div>
              )}
              {!loadingClaims && claims.length === 0 && (
                <div className="text-[hsl(var(--phenix-charcoal-light))] text-center py-8">
                  No claims found.{" "}
                  {pagination.total === 0 ? "Create your first claim to get started." : "Try adjusting your filters."}
                </div>
              )}
              {!loadingClaims &&
                claims.map((c) => (
                  <div
                    key={c.id}
                    className="p-4 rounded-lg border border-[hsl(var(--phenix-sage))] bg-white/80 hover:bg-white/90 transition-colors"
                  >
                    <div className="flex items-start justify-between gap-4">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 mb-1">
                          <div className="font-semibold text-foreground">{c.claim_id || c.claimId}</div>
                          {getStatusBadge(c)}
                          <Button
                            variant="outline"
                            size="sm"
                            className="h-7 px-2"
                            onClick={() => handleSendAccessEmail(c.claimId || c.claim_id)}
                            disabled={sendingEmailId === (c.claimId || c.claim_id)}
                          >
                            {sendingEmailId === (c.claimId || c.claim_id) ? (
                              <span className="flex items-center">
                                <RefreshCw className="w-3 h-3 mr-1.5 animate-spin" /> Sending
                              </span>
                            ) : (
                              <>
                                <Mail className="w-3 h-3 mr-1.5" /> Send Email
                              </>
                            )}
                          </Button>
                        </div>
                        <div className="text-sm text-foreground mb-1">{c.summary || "No summary"}</div>
                        <div className="text-xs text-[hsl(var(--phenix-charcoal-light))] space-y-1">
                          {c.claimantName && (
                            <div className="flex items-center gap-1">
                              <User className="w-3 h-3" />
                              {c.claimantName}
                            </div>
                          )}
                          {c.insurerName && (
                            <div className="flex items-center gap-1">
                              <Building className="w-3 h-3" />
                              {c.insurerName}
                            </div>
                          )}
                          <div className="flex items-center gap-1">
                            <Calendar className="w-3 h-3" />
                            {formatDate(c.createdAt)}
                          </div>
                        </div>
                      </div>
                      <div className="flex flex-col gap-2">
                        <Button 
                          variant="default" 
                          size="sm"
                          onClick={() => {
                            setSelectedClaimId(c.claimId);
                            setDetailsModalInitialTab('overview');
                            setIsDetailsModalOpen(true);
                          }}
                        >
                          <Eye className="w-4 h-4 mr-2" /> View Details
                        </Button>
                        <Button 
                          variant={c.conversationStatus === 'active' ? "secondary" : "outline"}
                          size="sm" 
                          onClick={() => {
                            if (c.conversationStatus === 'active' && c.conversationId) {
                              onOpenLive(c.claimId, c.conversationId);
                            } else {
                              setSelectedClaimId(c.claimId);
                              setDetailsModalInitialTab('chat');
                              setIsDetailsModalOpen(true);
                            }
                          }}
                          className={c.conversationStatus === 'active' ? "" : "opacity-60"}
                        >
                          <div className="flex items-center gap-2">
                            {c.conversationStatus === 'active' && (
                              <div className="w-2 h-2 bg-green-500 rounded-full animate-pulse" />
                            )}
                            <MessagesSquare className="w-4 h-4" />
                            <span>{c.conversationStatus === 'active' ? "Live Chat" : "Chat History"}</span>
                          </div>
                        </Button>
                        <Button variant="outline" size="sm" onClick={() => copyClaimLink(c)}>
                          <Copy className="w-4 h-4 mr-2" /> Copy Link
                        </Button>
                      </div>
                    </div>
                  </div>
                ))}
            </div>
            {pagination.totalPages > 1 && (
              <div className="flex items-center justify-between pt-4 border-t mt-4">
                <div className="text-sm text-muted-foreground">
                  Page {pagination.page} of {pagination.totalPages} ({pagination.total} total)
                </div>
                <div className="flex gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => handlePageChange(pagination.page - 1)}
                    disabled={!pagination.hasPrevious}
                  >
                    Previous
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => handlePageChange(pagination.page + 1)}
                    disabled={!pagination.hasNext}
                  >
                    Next
                  </Button>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
        {selectedClaimId && (
          <ClaimDetailsModal
            open={isDetailsModalOpen}
            onOpenChange={setIsDetailsModalOpen}
            claimId={selectedClaimId}
            initialTab={detailsModalInitialTab}
          />
        )}
      </div>
    );
  }

  return (
    <div className="space-y-6 h-full overflow-y-auto">
      {/* Header with Back Button */}
      <div className="flex items-center justify-between">
        <h2 className="text-xl font-semibold text-foreground">Create New Claim</h2>
        <Button
          variant="ghost"
          size="sm"
          onClick={() => {
            resetForm();
            setView("list");
          }}
        >
          <ArrowLeft className="w-4 h-4 mr-2" /> Back to List
        </Button>
      </div>

      {/* Email Content Section */}
      <Card className="bg-white/90 border border-[hsl(var(--phenix-sage))]">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-foreground">
            <Mail className="w-5 h-5" /> Email Content
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="emailText">Paste Email Content</Label>
            <Textarea
              id="emailText"
              value={emailText}
              onChange={(e) => setEmailText(e.target.value)}
              placeholder="Paste the email content here to extract claim details automatically..."
              className="min-h-[200px] font-mono text-sm"
            />
          </div>
          <Button
            onClick={extractClaimDetails}
            disabled={extracting || !emailText.trim()}
            className="w-full bg-[hsl(var(--phenix-gold))] text-[hsl(var(--phenix-charcoal))] hover:bg-[hsl(var(--phenix-gold-dark))]"
          >
            {extracting ? "Extracting Details..." : "Extract Details"}
          </Button>
        </CardContent>
      </Card>

      {/* New Claim Details Form */}
      <Card className="bg-white/90 border border-[hsl(var(--phenix-sage))]">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-foreground">New Claim Details</CardTitle>
        </CardHeader>
        <CardContent className="space-y-6">
          {/* Confidence Legend */}
          {Object.keys(fieldConfidence).length > 0 && (
            <div className="flex items-center gap-4 p-3 rounded-lg bg-muted/50 text-sm">
              <span className="font-medium">AI Confidence:</span>
              <span className="flex items-center gap-1"><span className="w-3 h-3 rounded-full bg-green-500"></span> High</span>
              <span className="flex items-center gap-1"><span className="w-3 h-3 rounded-full bg-amber-500"></span> Medium</span>
              <span className="flex items-center gap-1"><span className="w-3 h-3 rounded-full bg-red-500"></span> Low</span>
            </div>
          )}

          {/* Original Fields */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <Label htmlFor="claimId">Claim ID *</Label>
              <CopyableInput
                id="claimId"
                value={claimId}
                onChange={(e) => { setClaimId(e.target.value); clearConfidence('claimId'); }}
                placeholder="Enter Claim ID"
                required
                className={getConfidenceClass('claimId')}
                showCopy={!!fieldConfidence['claimId']}
              />
            </div>
            <div>
              <Label htmlFor="claimantName">Claimant Name *</Label>
              <CopyableInput 
                id="claimantName" 
                value={claimantName} 
                onChange={(e) => { setClaimantName(e.target.value); clearConfidence('claimantName'); }}
                required
                className={getConfidenceClass('claimantName')}
                showCopy={!!fieldConfidence['claimantName']}
              />
            </div>
            <div>
              <Label htmlFor="claimantEmail">Claimant Email *</Label>
              <CopyableInput
                id="claimantEmail"
                type="email"
                value={claimantEmail}
                onChange={(e) => { setClaimantEmail(e.target.value); clearConfidence('claimantEmail'); }}
                required
                className={getConfidenceClass('claimantEmail')}
                showCopy={!!fieldConfidence['claimantEmail']}
              />
            </div>
            <div>
              <Label htmlFor="insurerName">Insurer Name *</Label>
              <CopyableInput 
                id="insurerName" 
                value={insurerName} 
                onChange={(e) => { setInsurerName(e.target.value); clearConfidence('insurerName'); }} 
                required 
                className={getConfidenceClass('insurerName')}
                showCopy={!!fieldConfidence['insurerName']}
              />
            </div>
            <div>
              <Label htmlFor="policyNumber">Policy Number *</Label>
              <CopyableInput
                id="policyNumber"
                value={policyNumber}
                onChange={(e) => { setPolicyNumber(e.target.value); clearConfidence('policyNumber'); }}
                required
                className={getConfidenceClass('policyNumber')}
                showCopy={!!fieldConfidence['policyNumber']}
              />
            </div>
            <div className="md:col-span-2">
              <Label htmlFor="summary">Summary (Optional)</Label>
              <CopyableInput
                id="summary"
                value={summary}
                onChange={(e) => { setSummary(e.target.value); clearConfidence('summary'); }}
                placeholder="Brief description of the claim..."
                isTextarea
                textareaClassName="min-h-[60px]"
                className={getConfidenceClass('summary')}
                showCopy={!!fieldConfidence['summary']}
              />
            </div>
          </div>


          {/* Additional Fields Section */}
          <div className="space-y-6 pt-4 border-t">
            
            {/* Claim Details */}
            <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
              <div className="md:col-span-2">
                <Label htmlFor="claimDescription">Claim Description</Label>
                <CopyableInput
                  id="claimDescription"
                  value={claimDescription}
                  onChange={(e) => { setClaimDescription(e.target.value); clearConfidence('claimDescription'); }}
                  placeholder="Add any additional claim details here"
                  isTextarea
                  textareaClassName="min-h-[60px]"
                  className={getConfidenceClass('claimDescription')}
                  showCopy={!!fieldConfidence['claimDescription']}
                />
              </div>
              <div>
                <Label htmlFor="numberOfClaimItems">Number of Claim Items</Label>
                <CopyableInput
                  id="numberOfClaimItems"
                  type="number"
                  value={numberOfClaimItems || ""}
                  onChange={(e) => { setNumberOfClaimItems(e.target.value ? parseInt(e.target.value) : undefined); clearConfidence('numberOfClaimItems'); }}
                  placeholder="Enter"
                  className={getConfidenceClass('numberOfClaimItems')}
                  showCopy={!!fieldConfidence['numberOfClaimItems']}
                />
              </div>
              <div>
                <Label htmlFor="excess">Excess</Label>
                <CopyableInput
                  id="excess"
                  type="number"
                  step="0.01"
                  value={excess || ""}
                  onChange={(e) => { setExcess(e.target.value ? parseFloat(e.target.value) : undefined); clearConfidence('excess'); }}
                  placeholder="0.00"
                  className={getConfidenceClass('excess')}
                  showCopy={!!fieldConfidence['excess']}
                />
              </div>
              <div>
                <Label htmlFor="perItemLimit">Per Item Limit</Label>
                <CopyableInput
                  id="perItemLimit"
                  type="number"
                  step="0.01"
                  value={perItemLimit || ""}
                  onChange={(e) => { setPerItemLimit(e.target.value ? parseFloat(e.target.value) : undefined); clearConfidence('perItemLimit'); }}
                  placeholder="0.00"
                  className={getConfidenceClass('perItemLimit')}
                  showCopy={!!fieldConfidence['perItemLimit']}
                />
              </div>
              <div>
                <Label htmlFor="policyLimit">Policy Limit</Label>
                <CopyableInput
                  id="policyLimit"
                  type="number"
                  step="0.01"
                  value={policyLimit || ""}
                  onChange={(e) => { setPolicyLimit(e.target.value ? parseFloat(e.target.value) : undefined); clearConfidence('policyLimit'); }}
                  placeholder="0.00"
                  className={getConfidenceClass('policyLimit')}
                  showCopy={!!fieldConfidence['policyLimit']}
                />
              </div>
              <div className={`flex items-center gap-2 pt-6 px-2 rounded ${getConfidenceClass('delegatedAuthority')}`}>
                <Checkbox
                  id="delegatedAuthority"
                  checked={delegatedAuthority}
                  onCheckedChange={(checked) => { setDelegatedAuthority(checked === true); clearConfidence('delegatedAuthority'); }}
                />
                <Label htmlFor="delegatedAuthority" className="cursor-pointer">Delegated Authority</Label>
              </div>
            </div>

            {/* Customer Details */}
            <div className="space-y-2">
              <h4 className="font-medium text-foreground">Customer Details</h4>
              <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                <div>
                  <Label htmlFor="account">Account</Label>
                  <CopyableInput
                    id="account"
                    value={account}
                    onChange={(e) => { setAccount(e.target.value); clearConfidence('account'); }}
                    placeholder="Account ID"
                    className={getConfidenceClass('account')}
                    showCopy={!!fieldConfidence['account']}
                  />
                </div>
                <div>
                  <Label htmlFor="insuredFirstName">Insured First Name</Label>
                  <CopyableInput
                    id="insuredFirstName"
                    value={insuredFirstName}
                    onChange={(e) => { setInsuredFirstName(e.target.value); clearConfidence('insuredFirstName'); }}
                    placeholder="First name"
                    className={getConfidenceClass('insuredFirstName')}
                    showCopy={!!fieldConfidence['insuredFirstName']}
                  />
                </div>
                <div>
                  <Label htmlFor="insuredLastName">Insured Last Name</Label>
                  <CopyableInput
                    id="insuredLastName"
                    value={insuredLastName}
                    onChange={(e) => { setInsuredLastName(e.target.value); clearConfidence('insuredLastName'); }}
                    placeholder="Last name"
                    className={getConfidenceClass('insuredLastName')}
                    showCopy={!!fieldConfidence['insuredLastName']}
                  />
                </div>
                <div>
                  <Label htmlFor="contactFirstName">Contact First Name</Label>
                  <CopyableInput
                    id="contactFirstName"
                    value={contactFirstName}
                    onChange={(e) => { setContactFirstName(e.target.value); clearConfidence('contactFirstName'); }}
                    placeholder="First name"
                    className={getConfidenceClass('contactFirstName')}
                    showCopy={!!fieldConfidence['contactFirstName']}
                  />
                </div>
                <div>
                  <Label htmlFor="contactLastName">Contact Last Name</Label>
                  <CopyableInput
                    id="contactLastName"
                    value={contactLastName}
                    onChange={(e) => { setContactLastName(e.target.value); clearConfidence('contactLastName'); }}
                    placeholder="Last name"
                    className={getConfidenceClass('contactLastName')}
                    showCopy={!!fieldConfidence['contactLastName']}
                  />
                </div>
                <div>
                  <Label htmlFor="relationshipToInsured">Relationship to Insured</Label>
                  <CopyableInput
                    id="relationshipToInsured"
                    value={relationshipToInsured}
                    onChange={(e) => { setRelationshipToInsured(e.target.value); clearConfidence('relationshipToInsured'); }}
                    placeholder="e.g., Self, Spouse"
                    className={getConfidenceClass('relationshipToInsured')}
                    showCopy={!!fieldConfidence['relationshipToInsured']}
                  />
                </div>
                <div>
                  <Label htmlFor="contactEmail">Contact Email</Label>
                  <CopyableInput
                    id="contactEmail"
                    type="email"
                    value={contactEmail}
                    onChange={(e) => { setContactEmail(e.target.value); clearConfidence('contactEmail'); }}
                    placeholder="Email"
                    className={getConfidenceClass('contactEmail')}
                    showCopy={!!fieldConfidence['contactEmail']}
                  />
                </div>
                <div>
                  <Label htmlFor="contactMobile">Contact Mobile</Label>
                  <CopyableInput
                    id="contactMobile"
                    type="tel"
                    value={contactMobile}
                    onChange={(e) => { setContactMobile(e.target.value); clearConfidence('contactMobile'); }}
                    placeholder="Mobile"
                    className={getConfidenceClass('contactMobile')}
                    showCopy={!!fieldConfidence['contactMobile']}
                  />
                </div>
                <div>
                  <Label htmlFor="contactHomePhone">Contact Home Phone</Label>
                  <CopyableInput
                    id="contactHomePhone"
                    type="tel"
                    value={contactHomePhone}
                    onChange={(e) => { setContactHomePhone(e.target.value); clearConfidence('contactHomePhone'); }}
                    placeholder="Home phone"
                    className={getConfidenceClass('contactHomePhone')}
                    showCopy={!!fieldConfidence['contactHomePhone']}
                  />
                </div>
                <div>
                  <Label htmlFor="preferredContact">
                    Preferred Contact
                    {suggestedPreferredContact && !preferredContact && (
                      <span className="ml-2 text-xs text-amber-600 font-normal">(AI suggests: {suggestedPreferredContact})</span>
                    )}
                  </Label>
                  <Select value={preferredContact} onValueChange={(val) => { setPreferredContact(val); setSuggestedPreferredContact(null); clearConfidence('preferredContact'); }}>
                    <SelectTrigger id="preferredContact" className={suggestedPreferredContact && !preferredContact ? "ring-2 ring-amber-400" : getConfidenceClass('preferredContact')}>
                      <SelectValue placeholder="Select..." />
                    </SelectTrigger>
                    <SelectContent className="bg-background border">
                      <SelectItem value="email" className={suggestedPreferredContact === "email" ? "bg-amber-100 font-medium" : ""}>
                        Email {suggestedPreferredContact === "email" && "✨"}
                      </SelectItem>
                      <SelectItem value="mobile" className={suggestedPreferredContact === "mobile" ? "bg-amber-100 font-medium" : ""}>
                        Mobile {suggestedPreferredContact === "mobile" && "✨"}
                      </SelectItem>
                      <SelectItem value="home" className={suggestedPreferredContact === "home" ? "bg-amber-100 font-medium" : ""}>
                        Home Phone {suggestedPreferredContact === "home" && "✨"}
                      </SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <Label htmlFor="brokerage">Brokerage</Label>
                  <CopyableInput
                    id="brokerage"
                    value={brokerage}
                    onChange={(e) => { setBrokerage(e.target.value); clearConfidence('brokerage'); }}
                    placeholder="Brokerage name"
                    className={getConfidenceClass('brokerage')}
                    showCopy={!!fieldConfidence['brokerage']}
                  />
                </div>
              </div>
            </div>

          </div>

          {/* Items Section */}
          <div className="space-y-4 pt-4 border-t">
            {!showItemsForm ? (
              <Card className="bg-background border">
                <CardContent className="p-4">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Package className="w-5 h-5 text-foreground" />
                      <Label className="text-base font-medium">Items ({items.filter(i => i.category.trim() && i.description.trim()).length})</Label>
                    </div>
                    <Button 
                      type="button" 
                      variant="outline" 
                      size="sm" 
                      onClick={() => {
                        setShowItemsForm(true);
                        if (items.length === 0 || items.every(i => !i.category.trim() && !i.description.trim())) {
                          setItems([{ category: "", description: "", estimatedValue: undefined }]);
                        }
                      }}
                    >
                      Add Item
                    </Button>
                  </div>
                </CardContent>
              </Card>
            ) : (
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <Label>Claim Items *</Label>
                  <div className="flex gap-2">
                    <Button type="button" variant="outline" size="sm" onClick={addItem}>
                      <Plus className="w-4 h-4 mr-2" /> Add Item
                    </Button>
                    {items.length > 0 && (
                      <Button 
                        type="button" 
                        variant="ghost" 
                        size="sm" 
                        onClick={() => setShowItemsForm(false)}
                      >
                        <X className="w-4 h-4" />
                      </Button>
                    )}
                  </div>
                </div>
                {items.map((item, index) => (
                  <div key={index} className="p-4 border rounded-lg space-y-3">
                    <div className="flex items-center justify-between">
                      <Label>Item {index + 1}</Label>
                      {items.length > 1 && (
                        <Button type="button" variant="ghost" size="sm" onClick={() => removeItem(index)}>
                          <X className="w-4 h-4" />
                        </Button>
                      )}
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                      <div>
                        <Label htmlFor={`category-${index}`}>Category *</Label>
                        <CopyableInput
                          id={`category-${index}`}
                          value={item.category}
                          onChange={(e) => { updateItem(index, "category", e.target.value); clearConfidence(`item_${index}_category`); }}
                          placeholder="e.g., electronics"
                          required
                          className={getConfidenceClass(`item_${index}_category`)}
                          showCopy={!!fieldConfidence[`item_${index}_category`]}
                        />
                      </div>
                      <div className="md:col-span-2">
                        <Label htmlFor={`description-${index}`}>Description *</Label>
                        <CopyableInput
                          id={`description-${index}`}
                          value={item.description}
                          onChange={(e) => { updateItem(index, "description", e.target.value); clearConfidence(`item_${index}_description`); }}
                          placeholder="e.g., Samsung 55 inch 4K Smart TV"
                          required
                          className={getConfidenceClass(`item_${index}_description`)}
                          showCopy={!!fieldConfidence[`item_${index}_description`]}
                        />
                      </div>
                      <div>
                        <Label htmlFor={`estimatedValue-${index}`}>Estimated Value (Optional)</Label>
                        <CopyableInput
                          id={`estimatedValue-${index}`}
                          type="number"
                          step="0.01"
                          value={item.estimatedValue || ""}
                          onChange={(e) => {
                            updateItem(index, "estimatedValue", e.target.value ? parseFloat(e.target.value) : undefined);
                            clearConfidence(`item_${index}_value`);
                          }}
                          placeholder="0.00"
                          className={getConfidenceClass(`item_${index}_value`)}
                          showCopy={!!fieldConfidence[`item_${index}_value`]}
                        />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Create Button */}
          <div className="flex items-center gap-3 pt-4 border-t">
            <Button
              onClick={handleCreateClaim}
              disabled={
                creating ||
                !claimId.trim() ||
                !claimantName.trim() ||
                !claimantEmail.trim() ||
                !insurerName.trim() ||
                !policyNumber.trim() ||
                items.length === 0 ||
                items.some((i) => !i.category.trim() || !i.description.trim())
              }
              className="bg-[hsl(var(--phenix-gold))] text-[hsl(var(--phenix-charcoal))] hover:bg-[hsl(var(--phenix-gold-dark))]"
            >
              {creating ? "Creating..." : "Create Claim"}
            </Button>
            <Button variant="outline" onClick={resetForm}>
              Reset
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
};

export default ClaimsSection;
