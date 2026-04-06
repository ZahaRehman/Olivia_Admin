import React, { useState, useEffect } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion';
import { 
  X,
  Loader2
} from 'lucide-react';
import { getClaimDetails } from '@/services/claimsService';
import { logger } from '@/lib/logger';
import { ApiClientError } from '@/services/apiClient';
import { getErrorMessage } from '@/lib/errorMessages';
import { useToast } from '@/hooks/use-toast';
import type { ClaimDetails } from '@/types/api';

interface ClaimDetailsModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  claimId: string;
  initialTab?: string;
}

const ClaimDetailsModal: React.FC<ClaimDetailsModalProps> = ({ 
  open, 
  onOpenChange, 
  claimId,
  initialTab = 'overview'
}) => {
  const { toast } = useToast();
  const [claimDetails, setClaimDetails] = useState<ClaimDetails | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState(initialTab);

  useEffect(() => {
    if (open && claimId) {
      fetchClaimDetails();
      setActiveTab(initialTab);
    } else {
      setClaimDetails(null);
      setError(null);
      setActiveTab('overview');
    }
  }, [open, claimId, initialTab]);

  const fetchClaimDetails = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await getClaimDetails(claimId);
      setClaimDetails(data);
    } catch (err) {
      logger.error('[ClaimDetailsModal] Failed to fetch claim details:', err);
      const errorMessage =
        err instanceof ApiClientError
          ? getErrorMessage(err.statusCode, err.message)
          : err instanceof Error
            ? err.message
            : 'Failed to load claim details';
      setError(errorMessage);
      toast({
        title: 'Error',
        description: errorMessage,
        variant: 'destructive',
      });
    } finally {
      setLoading(false);
    }
  };

  const getStatusBadge = (status: string) => {
    const statusLower = status.toLowerCase();
    if (statusLower === 'approved' || statusLower === 'accepted') {
      return <Badge className="bg-green-500 text-white">Approved</Badge>;
    }
    if (statusLower === 'ongoing' || statusLower === 'in_progress') {
      return <Badge className="bg-blue-500 text-white">Ongoing</Badge>;
    }
    if (statusLower === 'rejected') {
      return <Badge variant="destructive">Rejected</Badge>;
    }
    if (statusLower === 'closed') {
      return <Badge variant="outline">Closed</Badge>;
    }
    if (statusLower === 'new' || statusLower === 'pending') {
      return <Badge variant="secondary">{status}</Badge>;
    }
    return <Badge variant="secondary">{status}</Badge>;
  };

  const formatDate = (date: string | null) => {
    if (!date) return null;
    try {
      const d = new Date(date);
      if (isNaN(d.getTime())) return null;
      return d.toLocaleString();
    } catch {
      return null;
    }
  };

  const formatCurrency = (amount: number | null) => {
    if (amount === null || amount === undefined) return null;
    return new Intl.NumberFormat('en-AU', {
      style: 'currency',
      currency: 'AUD',
      minimumFractionDigits: 0,
      maximumFractionDigits: 0,
    }).format(amount);
  };

  const renderField = (label: string, value: any) => {
    if (!value && value !== 0) return null;
    return (
      <div className="space-y-1">
        <div className="text-sm font-medium text-muted-foreground">{label}</div>
        <div className="text-sm text-foreground">{String(value)}</div>
      </div>
    );
  };

  const renderJsonField = (label: string, data: any) => {
    if (!data || Object.keys(data).length === 0) return null;
    return (
      <Card className="bg-white/50">
        <CardHeader className="pb-3">
          <CardTitle className="text-sm">{label}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          {Object.entries(data).map(([key, value]) => {
            if (!value && value !== 0) return null;
            return (
              <div key={key} className="space-y-1">
                <div className="text-xs font-medium text-muted-foreground capitalize">
                  {key.replace(/_/g, " ")}
                </div>
                <div className="text-sm text-foreground">
                  {typeof value === "object" ? JSON.stringify(value, null, 2) : String(value)}
                </div>
              </div>
            );
          })}
        </CardContent>
      </Card>
    );
  };

  const renderAuditResult = (auditResult: any) => {
    if (!auditResult || typeof auditResult !== 'object') return null;

    const relevance = auditResult.relevance;
    const ownership = auditResult.ownership_assessment;
    const valuation = auditResult.valuation_assessment;
    const aiSignals = auditResult.ai_signals;
    const description = auditResult.description;
    const products = auditResult.products;

    return (
      <Accordion type="single" collapsible className="w-full">
        <AccordionItem value="audit-details">
          <AccordionTrigger className="text-sm font-medium">
            Audit Details
          </AccordionTrigger>
          <AccordionContent className="space-y-4 pt-2">
            {/* Description */}
            {description && (
              <div className="space-y-1">
                <div className="text-xs font-medium text-muted-foreground">Description</div>
                <div className="text-sm text-foreground">{description}</div>
              </div>
            )}

            {/* Products Detected */}
            {products && Array.isArray(products) && products.length > 0 && (
              <div className="space-y-2">
                <div className="text-xs font-medium text-muted-foreground">Products Detected</div>
                {products.map((product: any, idx: number) => (
                  <div key={idx} className="text-sm text-foreground bg-muted/50 p-2 rounded">
                    {product.name && <div className="font-medium">{product.name}</div>}
                    {product.category && <div className="text-xs text-muted-foreground">Category: {product.category}</div>}
                    {product.brand && <div className="text-xs text-muted-foreground">Brand: {product.brand}</div>}
                  </div>
                ))}
              </div>
            )}

            {/* Relevance Assessment */}
            {relevance && (
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <div className="text-xs font-medium text-muted-foreground">Relevance</div>
                  <Badge variant={relevance.is_relevant_to_claim ? 'default' : 'secondary'}>
                    {relevance.is_relevant_to_claim ? 'Relevant' : 'Not Relevant'}
                  </Badge>
                </div>
                {relevance.reason && (
                  <div className="text-sm text-foreground">{relevance.reason}</div>
                )}
              </div>
            )}

            {/* Ownership Assessment */}
            {ownership && (
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <div className="text-xs font-medium text-muted-foreground">Ownership</div>
                  <Badge 
                    variant={
                      ownership.status === 'approved' ? 'default' 
                      : ownership.status === 'rejected' ? 'destructive' 
                      : 'secondary'
                    }
                  >
                    {ownership.status || 'Pending'}
                  </Badge>
                </div>
                {ownership.reason && (
                  <div className="text-sm text-foreground">{ownership.reason}</div>
                )}
                {ownership.missing && Array.isArray(ownership.missing) && ownership.missing.length > 0 && (
                  <div className="text-xs text-muted-foreground">
                    Missing: {ownership.missing.join(', ')}
                  </div>
                )}
              </div>
            )}

            {/* Valuation Assessment */}
            {valuation && (
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <div className="text-xs font-medium text-muted-foreground">Valuation</div>
                  <Badge 
                    variant={
                      valuation.status === 'approved' ? 'default' 
                      : valuation.status === 'rejected' ? 'destructive' 
                      : 'secondary'
                    }
                  >
                    {valuation.status || 'Pending'}
                  </Badge>
                </div>
                {valuation.reason && (
                  <div className="text-sm text-foreground">{valuation.reason}</div>
                )}
                {valuation.missing && Array.isArray(valuation.missing) && valuation.missing.length > 0 && (
                  <div className="text-xs text-muted-foreground">
                    Missing: {valuation.missing.join(', ')}
                  </div>
                )}
              </div>
            )}

            {/* AI Signals */}
            {aiSignals && (
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <div className="text-xs font-medium text-muted-foreground">AI Detection</div>
                  <Badge variant={aiSignals.ai_or_fake_likely ? 'destructive' : 'secondary'}>
                    {aiSignals.ai_or_fake_likely ? 'Suspicious' : 'Normal'}
                  </Badge>
                </div>
                {aiSignals.reasons && (
                  <div className="text-sm text-foreground">{aiSignals.reasons}</div>
                )}
              </div>
            )}
          </AccordionContent>
        </AccordionItem>
      </Accordion>
    );
  };

  if (loading) {
    return (
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-w-4xl max-h-[90vh]">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              Claim Details: {claimId}
            </DialogTitle>
          </DialogHeader>
          <div className="flex items-center justify-center py-12">
            <Loader2 className="w-8 h-8 animate-spin text-muted-foreground" />
          </div>
        </DialogContent>
      </Dialog>
    );
  }

  if (error) {
    return (
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-w-4xl max-h-[90vh]">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              Claim Details: {claimId}
            </DialogTitle>
          </DialogHeader>
          <div className="py-8">
            <div className="bg-red-50 border border-red-200 rounded-lg p-4">
              <h3 className="text-red-800 font-semibold mb-2">Error</h3>
              <p className="text-red-600 mb-4">{error}</p>
              <Button onClick={fetchClaimDetails} variant="outline">
                Retry
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    );
  }

  if (!claimDetails) {
    return null;
  }

  const totalEvidence = claimDetails.items.reduce((sum, item) => sum + item.evidence.length, 0);
  const totalMessages = claimDetails.conversations?.reduce((sum, conv) => sum + (conv.messages?.length || 0), 0) || 0;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl max-h-[90vh]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            Claim Details: {claimDetails.claimId}
            {getStatusBadge(claimDetails.status)}
          </DialogTitle>
        </DialogHeader>

        <Tabs defaultValue="overview" value={activeTab} onValueChange={setActiveTab} className="w-full">
          <TabsList className="grid w-full grid-cols-5">
            <TabsTrigger value="overview">Overview</TabsTrigger>
            <TabsTrigger value="items">Items ({claimDetails.items.length})</TabsTrigger>
            <TabsTrigger value="evidence">Evidence ({totalEvidence})</TabsTrigger>
            <TabsTrigger value="details">Details</TabsTrigger>
            <TabsTrigger value="chat">Chat ({totalMessages})</TabsTrigger>
          </TabsList>

          <ScrollArea className="h-[60vh] mt-4">
            <TabsContent value="overview" className="space-y-4">
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">Basic Information</CardTitle>
                </CardHeader>
                <CardContent className="grid grid-cols-2 gap-4">
                  {renderField("Claim ID", claimDetails.claimId)}
                  {renderField("Title", claimDetails.summary)}
                  {renderField("Status", claimDetails.status)}
                  {renderField("Created", formatDate(claimDetails.createdAt))}
                  {renderField("Updated", formatDate(claimDetails.updatedAt))}
                </CardContent>
              </Card>

              {(claimDetails.claimantName || claimDetails.claimantEmail) && (
                <Card>
                  <CardHeader>
                    <CardTitle className="text-base">Claimant Information</CardTitle>
                  </CardHeader>
                  <CardContent className="grid grid-cols-2 gap-4">
                    {renderField("Name", claimDetails.claimantName)}
                    {renderField("Email", claimDetails.claimantEmail)}
                  </CardContent>
                </Card>
              )}

              {(claimDetails.insurerName || claimDetails.policyNumber) && (
                <Card>
                  <CardHeader>
                    <CardTitle className="text-base">Insurance Information</CardTitle>
                  </CardHeader>
                  <CardContent className="grid grid-cols-2 gap-4">
                    {renderField("Insurer", claimDetails.insurerName)}
                    {renderField("Policy Number", claimDetails.policyNumber)}
                  </CardContent>
                </Card>
              )}
            </TabsContent>

            <TabsContent value="items" className="space-y-4">
              {claimDetails.items.length === 0 ? (
                <div className="text-center py-8 text-muted-foreground">
                  No items found for this claim
                </div>
              ) : (
                claimDetails.items.map((item) => (
                  <Card key={item.id}>
                    <CardHeader>
                      <CardTitle className="text-base">
                        {item.description || `Item #${item.itemNumber}`}
                      </CardTitle>
                    </CardHeader>
                    <CardContent className="grid grid-cols-2 gap-4">
                      {renderField("Category", item.category)}
                      {renderField("Description", item.description)}
                      {renderField("Value", formatCurrency(item.estimatedValue))}
                      {renderField("Status", item.status)}
                      {renderField("Notes", item.notes)}
                      {renderField("Created", formatDate(item.createdAt))}
                    </CardContent>

                    {/* Valuations */}
                    {item.valuations && item.valuations.length > 0 && (
                      <CardContent className="pt-0">
                        <div className="space-y-2">
                          <div className="text-sm font-semibold mb-2">Valuations</div>
                          {item.valuations.map((valuation) => (
                            <div key={valuation.id} className="bg-gray-50 p-3 rounded border">
                              <div className="flex justify-between items-center mb-1">
                                <span className="font-semibold">{formatCurrency(valuation.amount)}</span>
                                <Badge variant={valuation.status === 'approved' ? 'default' : 'secondary'}>
                                  {valuation.status}
                                </Badge>
                              </div>
                              {valuation.notes && (
                                <p className="text-sm text-muted-foreground mt-1">{valuation.notes}</p>
                              )}
                              {valuation.updatedAt && (
                                <p className="text-xs text-muted-foreground mt-1">
                                  Updated: {formatDate(valuation.updatedAt)}
                                </p>
                              )}
                            </div>
                          ))}
                        </div>
                      </CardContent>
                    )}

                    {/* Evaluations */}
                    {item.evaluations && item.evaluations.length > 0 && (
                      <CardContent className="pt-0">
                        <div className="space-y-2">
                          <div className="text-sm font-semibold mb-2">Evaluations</div>
                          {item.evaluations.map((evaluation) => (
                            <div key={evaluation.id} className="bg-gray-50 p-3 rounded border">
                              <div className="flex justify-between items-center mb-1">
                                <span className="font-semibold capitalize">{evaluation.evaluationStatus}</span>
                                {evaluation.confidenceScore !== null && (
                                  <span className="text-sm text-muted-foreground">
                                    Confidence: {(evaluation.confidenceScore * 100).toFixed(0)}%
                                  </span>
                                )}
                              </div>
                              {evaluation.evaluationResult && (
                                <p className="text-sm text-foreground mt-1">{evaluation.evaluationResult}</p>
                              )}
                              {evaluation.reasoning && (
                                <p className="text-sm text-muted-foreground mt-1">{evaluation.reasoning}</p>
                              )}
                              {evaluation.evaluatorId && (
                                <p className="text-xs text-muted-foreground mt-1">
                                  Evaluator: {evaluation.evaluatorId} ({evaluation.evaluatorType})
                                </p>
                              )}
                              {evaluation.evaluatedAt && (
                                <p className="text-xs text-muted-foreground mt-1">
                                  Evaluated: {formatDate(evaluation.evaluatedAt)}
                                </p>
                              )}
                            </div>
                          ))}
                        </div>
                      </CardContent>
                    )}
                  </Card>
                ))
              )}
            </TabsContent>

            <TabsContent value="evidence" className="space-y-4">
              {totalEvidence === 0 ? (
                <div className="text-center py-8 text-muted-foreground">
                  No evidence uploaded yet
                </div>
              ) : (
                claimDetails.items.map((item) => (
                  item.evidence.length > 0 && (
                    <div key={item.id} className="space-y-4">
                      <h3 className="text-base font-semibold">
                        Item #{item.itemNumber}: {item.category}
                      </h3>
                      {item.evidence.map((evidence) => (
                        <Card key={evidence.id}>
                          <CardHeader>
                            <div className="flex items-center justify-between">
                              <CardTitle className="text-base flex items-center gap-2">
                                {evidence.evidenceType === 'photo' ? '📷' : '📄'} 
                                {evidence.filePath?.split('/').pop() || 'Evidence'}
                              </CardTitle>
                              <Badge
                                variant={
                                  evidence.auditStatus === 'approved'
                                    ? 'default'
                                    : evidence.auditStatus === 'rejected'
                                    ? 'destructive'
                                    : evidence.auditStatus === 'error'
                                    ? 'destructive'
                                    : 'secondary'
                                }
                              >
                                {evidence.auditStatus || 'pending'}
                              </Badge>
                            </div>
                          </CardHeader>
                          <CardContent className="space-y-4">
                            <div className="text-xs text-muted-foreground">
                              Uploaded: {formatDate(evidence.createdAt)}
                            </div>

                            {/* Image Preview */}
                            {evidence.signedUrl && evidence.evidenceType === 'photo' && (
                              <div className="space-y-2">
                                <img
                                  src={evidence.signedUrl}
                                  alt="Evidence"
                                  className="w-full max-h-64 object-contain rounded border bg-muted"
                                  onError={(e) => {
                                    e.currentTarget.style.display = 'none';
                                  }}
                                />
                                <Button
                                  variant="outline"
                                  size="sm"
                                  onClick={() => window.open(evidence.signedUrl || '', '_blank')}
                                >
                                  View Full Size
                                </Button>
                              </div>
                            )}

                            {/* Audit Result - Collapsible */}
                            {evidence.auditResult && (
                              <div className="mt-4">
                                {renderAuditResult(evidence.auditResult)}
                                  </div>
                            )}

                            {/* Metadata */}
                            {evidence.metadata && Object.keys(evidence.metadata).length > 0 && (
                              <Card className="bg-muted/50">
                                <CardHeader className="pb-3">
                                  <CardTitle className="text-sm">Metadata</CardTitle>
                                </CardHeader>
                                <CardContent className="space-y-2">
                                  {Object.entries(evidence.metadata).map(([key, value]) => {
                                    if (!value && value !== 0) return null;
                                    return (
                                      <div key={key} className="space-y-1">
                                        <div className="text-xs font-medium text-muted-foreground capitalize">
                                          {key.replace(/_/g, " ")}
                                        </div>
                                        <div className="text-sm text-foreground">
                                          {typeof value === "object" ? JSON.stringify(value, null, 2) : String(value)}
                                        </div>
                                      </div>
                                    );
                                  })}
                                </CardContent>
                              </Card>
                            )}

                            {evidence.auditTimestamp && (
                              <div className="text-xs text-muted-foreground">
                                Audited: {formatDate(evidence.auditTimestamp)}
                              </div>
                            )}
                          </CardContent>
                        </Card>
                      ))}
                    </div>
                  )
                ))
              )}
            </TabsContent>

            <TabsContent value="details" className="space-y-4">
              {claimDetails.summary && (
                <Card className="bg-white/50">
                  <CardHeader className="pb-3">
                    <CardTitle className="text-sm">Incident Details</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-2">
                    <div className="space-y-1">
                      <div className="text-xs font-medium text-muted-foreground">Incident Description</div>
                      <div className="text-sm text-foreground">{claimDetails.summary}</div>
                    </div>
                  </CardContent>
                </Card>
              )}

              {(claimDetails.claimantName || claimDetails.insurerName || claimDetails.policyNumber) && (
                <Card className="bg-white/50">
                  <CardHeader className="pb-3">
                    <CardTitle className="text-sm">Policy Details</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-2">
                    {claimDetails.claimantName && (
                      <div className="space-y-1">
                        <div className="text-xs font-medium text-muted-foreground">Policy Holder Name</div>
                        <div className="text-sm text-foreground">{claimDetails.claimantName}</div>
                      </div>
                    )}
                    {claimDetails.insurerName && (
                      <div className="space-y-1">
                        <div className="text-xs font-medium text-muted-foreground">Policy Type</div>
                        <div className="text-sm text-foreground">{claimDetails.insurerName}</div>
                      </div>
                    )}
                    {claimDetails.policyNumber && (
                      <div className="space-y-1">
                        <div className="text-xs font-medium text-muted-foreground">Policy Number</div>
                        <div className="text-sm text-foreground">{claimDetails.policyNumber}</div>
                      </div>
                    )}
                  </CardContent>
                </Card>
              )}

              {!claimDetails.summary && !claimDetails.claimantName && !claimDetails.insurerName && !claimDetails.policyNumber && (
                <div className="text-center py-8 text-muted-foreground">
                  No additional details available
                </div>
              )}
            </TabsContent>

            <TabsContent value="chat" className="space-y-3">
              {totalMessages === 0 || !claimDetails.conversations || claimDetails.conversations.length === 0 ? (
                <div className="text-center py-8 text-muted-foreground">
                  No chat messages yet
                </div>
              ) : (
                claimDetails.conversations.flatMap((conversation) =>
                  conversation.messages?.map((message) => (
                    <Card 
                      key={message.id} 
                      className={message.messageType === "user" ? "bg-blue-50/50" : "bg-white/50"}
                    >
                      <CardContent className="pt-4 space-y-2">
                        <div className="flex items-center justify-between">
                          <Badge variant={message.messageType === "user" ? "default" : "secondary"}>
                            {message.messageType}
                          </Badge>
                          <span className="text-xs text-muted-foreground">
                            {formatDate(new Date(message.timestampMs).toISOString())}
                          </span>
                        </div>
                        <p className="text-sm text-foreground whitespace-pre-wrap">{message.content}</p>
                      </CardContent>
                    </Card>
                  )) || []
                )
              )}
            </TabsContent>
          </ScrollArea>
        </Tabs>
      </DialogContent>
    </Dialog>
  );
};

export default ClaimDetailsModal;
