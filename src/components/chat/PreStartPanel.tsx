import React from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';

interface PreStartPanelProps {
  claimId: string;
  customerName: string;
  insurer: string;
  items: { name: string; completed?: boolean }[];
  evidence: { name: string; uploadedAt?: Date }[];
  claimDataJson: string;
  claimDataError: string | null;
  onClaimDataChange: (value: string) => void;
  onStart: () => void;
}

const PreStartPanel: React.FC<PreStartPanelProps> = ({
  claimId,
  customerName,
  insurer,
  items,
  evidence,
  claimDataJson,
  claimDataError,
  onClaimDataChange,
  onStart,
}) => {
  const completedCount = items.filter(i => i.completed).length;
  const progress = items.length ? Math.round((completedCount / items.length) * 100) : 0;
  const recentEvidence = evidence.slice(-3).reverse();

  return (
    <div className="space-y-4">
      <Card className="border-[hsl(var(--phenix-sage))] bg-white/90">
        <CardHeader>
          <CardTitle className="text-[hsl(var(--phenix-charcoal))]">Welcome, {customerName}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <p className="text-[hsl(var(--phenix-charcoal-light))]">
            You’re about to speak with Sophie, your PHENIX claims assistant. This call helps verify your claim details and collect any missing evidence.
          </p>
          <ul className="list-disc pl-5 text-sm text-[hsl(var(--phenix-charcoal))] space-y-2">
            <li>Have your receipts, photos, or certificates handy (if available).</li>
            <li>You can interrupt Sophie anytime by speaking.</li>
            <li>If you prefer, switch to Chat mode using the chat icon.</li>
          </ul>
          
          <div className="space-y-3">
            <div>
              <Button 
                onClick={() => {
                  const demoClaimData = `{
  "claimDetails": {
    "referenceNumber": "ALL-2025-JEW-001234",
    "policyNumber": "SUN-CTX-019283",
    "policyType": "Alliance Personal Valuables",
    "claimType": "Jewellery Loss",
    "lodgedTimestamp": "2025-01-17T14:47:00+11:00",
    "sla": {
      "requirement": "First contact within 4 business hours",
      "deadlineHours": 4
    }
  },
  "policyHolder": {
    "fullName": "Margaret Elizabeth Johnson",
    "dateOfBirth": "1987-03-15",
    "contact": {
      "phone": "(03) 9876 5432",
      "email": "margaret.johnson@outlook.com.au"
    },
    "address": {
      "street": "47 Collins Street",
      "city": "Melbourne",
      "state": "VIC",
      "postcode": "3000"
    },
    "policyHistory": {
      "policyStartDate": "2019-09-15",
      "standing": "5+ years good standing",
      "previousClaimsLast3Years": 0
    }
  },
  "incident": {
    "lossDate": "2025-01-15",
    "lossTimeApprox": "19:30",
    "location": "Collins Place Shopping Centre, Melbourne CBD",
    "description": "Loss during shopping trip",
    "discoveryTime": "21:15",
    "policeReport": {
      "filed": true,
      "referenceNumber": "VIC-POL-2025-THF-001234"
    }
  },
  "lostItem": {
    "description": "9-carat yellow gold chain necklace",
    "type": "Necklace",
    "attributes": {
      "weightGrams": 10,
      "style": "Fine curb chain with lobster clasp"
    },
    "purchaseDetails": {
      "vendor": "Tiffany & Co, Collins Street Melbourne",
      "purchaseDateApprox": "2019-09",
      "originalValueAUD": 945,
      "receiptAvailable": true
    },
    "valuation": {
      "currentEstimateAUD": {
        "low": 750,
        "high": 900
      }
    }
  },
  "source": {
    "senderName": "Sarah Mitchell",
    "senderTitle": "Senior Claims Assessor",
    "senderCompany": "Alliance Insurance Australia",
    "contactEmail": "claims.melbourne@allianceinsurance.com.au",
    "contactPhone": "(03) 8523-4100"
  }
}`;
                  onClaimDataChange(demoClaimData);
                }}
                variant="outline"
                className="w-full"
                disabled={!!claimDataJson.trim()}
              >
                Upload Claim Data
              </Button>
              {claimDataJson.trim() && (
                <p className="mt-1 text-sm text-green-600">✓ Claim data loaded successfully</p>
              )}
              {!claimDataJson.trim() && (
                <p className="mt-1 text-xs text-[hsl(var(--phenix-charcoal-light))]">
                  Click to load demo claim data for the voice assistant.
                </p>
              )}
            </div>
            
            <div>
              <Button 
                onClick={onStart} 
                size="lg" 
                disabled={!claimDataJson.trim() || !!claimDataError}
                className="w-full"
              >
                Start Conversation
              </Button>
              {(!claimDataJson.trim() || !!claimDataError) && (
                <p className="mt-1 text-sm text-amber-600">
                  Please enter valid JSON data before starting the voice conversation
                </p>
              )}
            </div>
          </div>
        </CardContent>
      </Card>

      <Card className="border-[hsl(var(--phenix-sage))] bg-white/90">
        <CardHeader>
          <CardTitle className="text-[hsl(var(--phenix-charcoal))]">Your Claim Summary</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="text-sm text-[hsl(var(--phenix-charcoal-light))]">
            {insurer} · Claim {claimId}
          </div>
          <div className="flex items-center gap-3">
            <div className="w-48 md:w-64 h-2 rounded-full bg-[hsl(var(--phenix-sage))]/30 overflow-hidden">
              <div className="h-full bg-[hsl(var(--phenix-gold))] transition-[width] duration-500" style={{ width: `${progress}%` }} />
            </div>
            <div className="text-xs text-[hsl(var(--phenix-charcoal-light))]">{completedCount}/{items.length} items</div>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
            {items.map((it, idx) => (
              <div key={`${it.name}-${idx}`} className={`p-3 rounded-xl border ${it.completed ? 'border-[hsl(var(--phenix-gold))] bg-[hsl(var(--phenix-gold))]/10' : 'border-[hsl(var(--phenix-sage))] bg-white'}`}>
                <div className="text-sm font-medium text-[hsl(var(--phenix-charcoal))]">{it.name}</div>
                <div className="text-xs text-[hsl(var(--phenix-charcoal-light))] mt-1">{it.completed ? 'Verified' : 'Pending'}</div>
              </div>
            ))}
          </div>
          <div>
            <div className="text-sm font-medium text-[hsl(var(--phenix-charcoal))] mb-1">Recent attachments</div>
            {recentEvidence.length ? (
              <ul className="text-sm text-[hsl(var(--phenix-charcoal))] space-y-1">
                {recentEvidence.map((e, i) => (
                  <li key={`${e.name}-${i}`} className="flex items-center justify-between">
                    <span className="truncate">{e.name}</span>
                    <span className="text-[hsl(var(--phenix-charcoal-light))] text-xs">{e.uploadedAt ? new Date(e.uploadedAt).toLocaleDateString() : ''}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <div className="text-sm text-[hsl(var(--phenix-charcoal-light))]">No attachments yet</div>
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  );
};

export default PreStartPanel;
