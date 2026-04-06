
import React from 'react';
import { Button } from '@/components/ui/button';
import { ArrowLeft, User, Phone, HelpCircle, FileText, Bell, Diamond, Star, Crown, Watch } from 'lucide-react';

interface ChatHeaderProps {
  claimId: string;
  itemCount: number;
  currentStep: number;
  totalSteps: number;
  customerName: string;
  currentItem?: { name: string; completed: boolean; icon: string };
  claimPhase: 'evidence' | 'approved' | 'replacement' | 'booked';
  completedItems: number;
  hasNotification?: boolean;
  onBack: () => void;
  onOpenSummary: () => void;
  onNotificationClick?: () => void;
}

const ChatHeader = ({ 
  claimId, 
  itemCount, 
  currentStep, 
  totalSteps, 
  customerName,
  currentItem,
  claimPhase,
  completedItems,
  hasNotification = false,
  onBack,
  onOpenSummary,
  onNotificationClick
}: ChatHeaderProps) => {
  const progressPercentage = (currentStep / totalSteps) * 100;

  // Icon mapping for items
  const getItemIcon = (iconName: string) => {
    const icons = {
      ring: Diamond,
      necklace: Diamond,
      earrings: Star,
      bracelet: Crown,
      watch: Watch
    };
    return icons[iconName as keyof typeof icons] || Diamond;
  };

  return (
    <header className="bg-white/90 backdrop-blur-sm border-b border-[hsl(var(--phenix-sage))] h-24">
      <div className="max-w-7xl mx-auto px-6 h-full flex items-center justify-between">
        <div className="flex items-center gap-4">
          <Button 
            variant="ghost" 
            size="sm" 
            onClick={onBack}
            className="text-[hsl(var(--phenix-charcoal))] hover:bg-[hsl(var(--phenix-sage))] p-2"
          >
            <ArrowLeft className="w-6 h-6 stroke-[2.5]" />
          </Button>
          
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 bg-gradient-to-br from-[hsl(var(--phenix-gold))] to-[hsl(var(--phenix-gold-dark))] rounded-full flex items-center justify-center">
              <User className="w-6 h-6 text-[hsl(var(--phenix-charcoal))]" />
            </div>
            <div>
              <h1 className="text-2xl font-bold text-[hsl(var(--phenix-charcoal))]">
                Hi {customerName}! 👋
              </h1>
              <p className="text-[hsl(var(--phenix-charcoal-light))]">Your jewelry claims assistant</p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-6">
          {/* Summary Information */}
          <div className="text-right">
            <div className="flex items-center gap-4 text-sm text-[hsl(var(--phenix-charcoal-light))] mb-1">
              <div>
                <span className="font-medium text-[hsl(var(--phenix-charcoal))]">{claimId}</span>
              </div>
              <div className="flex items-center gap-2">
                <span>
                  {claimPhase === 'evidence' ? 'Items to process:' : 
                   claimPhase === 'approved' ? 'Claim approved!' :
                   claimPhase === 'replacement' ? 'Reviewing options:' :
                   'Consultation booked!'}
                </span>
                <span className="bg-[hsl(var(--phenix-gold))] text-white px-2 py-1 rounded-full font-medium text-xs">
                  {itemCount}
                </span>
              </div>
            </div>
            <div className="flex items-center gap-4 text-xs text-[hsl(var(--phenix-charcoal-light))]">
              <div>
                {claimPhase === 'evidence' && (currentItem ? `Current: ${currentItem.name}` : 'Getting started')}
                {claimPhase === 'approved' && 'Processing complete'}
                {claimPhase === 'replacement' && 'Viewing premium options'}
                {claimPhase === 'booked' && 'Consultation scheduled'}
              </div>
              <div>
                {claimPhase === 'evidence' && `Progress: ${completedItems}/${itemCount} items (${Math.round(progressPercentage)}%)`}
                {claimPhase !== 'evidence' && `Items: ${itemCount} pieces approved`}
              </div>
            </div>
            {claimPhase === 'evidence' && (
              <div className="w-48 mt-2 flex items-center gap-2">
                <div className="w-40 bg-[hsl(var(--phenix-sage))] rounded-full h-2">
                  <div 
                    className="bg-gradient-to-r from-[hsl(var(--phenix-gold))] to-[hsl(var(--phenix-gold-dark))] h-2 rounded-full transition-all duration-500"
                    style={{ width: `${progressPercentage}%` }}
                  ></div>
                </div>
                {currentItem && claimPhase === 'evidence' && (
                  <div className="w-5 h-5 rounded-full bg-[hsl(var(--phenix-gold))] flex items-center justify-center">
                    {React.createElement(getItemIcon(currentItem.icon), { 
                      className: "w-3 h-3 text-white" 
                    })}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Action Buttons */}
          <div className="flex items-center gap-3">
            <Button
              variant="ghost"
              size="sm"
              onClick={onOpenSummary}
              className="text-[hsl(var(--phenix-charcoal))] hover:bg-[hsl(var(--phenix-gold))]/20"
              title="View Summary"
            >
              <FileText className="w-4 h-4" />
            </Button>
            {hasNotification && (
              <Button
                variant="ghost"
                size="sm"
                onClick={onNotificationClick}
                className="relative text-[hsl(var(--phenix-charcoal))] hover:bg-[hsl(var(--phenix-gold))]/20"
                title="New Notification"
              >
                <Bell className="w-4 h-4" />
                <div className="absolute -top-1 -right-1 w-3 h-3 bg-red-500 rounded-full animate-pulse"></div>
              </Button>
            )}
            <Button
              variant="ghost"
              size="sm"
              className="text-[hsl(var(--phenix-charcoal))] hover:bg-[hsl(var(--phenix-gold))]/20"
              title="Contact Support"
            >
              <Phone className="w-4 h-4" />
            </Button>
            <Button
              variant="ghost"
              size="sm"
              className="text-[hsl(var(--phenix-charcoal))] hover:bg-[hsl(var(--phenix-gold))]/20"
              title="Help"
            >
              <HelpCircle className="w-4 h-4" />
            </Button>
          </div>
        </div>
      </div>
    </header>
  );
};

export default ChatHeader;
