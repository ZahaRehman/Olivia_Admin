import React from 'react';
import { Button } from '@/components/ui/button';

export type ActionType = 'button' | 'voice' | 'upload';

interface ActionDockProps {
  actionType: ActionType;
  buttonText?: string;
  onPrimary?: () => void;
  onVoiceContinue?: () => void;
  onUpload?: (files: FileList | null) => void;
  onSkipUpload?: () => void;
  recordingTime?: number;
  alwaysShowUpload?: boolean;
}

const ActionDock: React.FC<ActionDockProps> = ({
  actionType,
  buttonText = 'Continue',
  onPrimary,
  onVoiceContinue,
  onUpload,
  onSkipUpload,
  recordingTime = 0,
  alwaysShowUpload = false,
}) => {
  const fileInputId = 'action-dock-upload-input';
  const [dragActive, setDragActive] = React.useState(false);
  const [uploading, setUploading] = React.useState(false);
  const [progress, setProgress] = React.useState(0);
  const progressRef = React.useRef<number>(0);
  const intervalRef = React.useRef<number | null>(null);

  const startProgress = () => {
    if (intervalRef.current) return;
    progressRef.current = 5;
    setProgress(5);
    intervalRef.current = window.setInterval(() => {
      progressRef.current = Math.min(progressRef.current + Math.random() * 10 + 5, 90);
      setProgress(Math.round(progressRef.current));
    }, 200);
  };

  const finishProgress = () => {
    if (intervalRef.current) {
      clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
    setProgress(100);
    setTimeout(() => {
      setUploading(false);
      setProgress(0);
    }, 500);
  };
  return (
    <div className={`sticky bottom-0 p-4 md:p-6 ${actionType ? 'bg-white/80 backdrop-blur-md border-t border-white/50' : ''}`}>
      <div className="w-full max-w-2xl mx-auto flex items-center justify-center">
        {actionType === 'button' && !alwaysShowUpload && (
          <Button
            onClick={onPrimary}
            className="bg-[hsl(var(--phenix-gold))] hover:bg-[hsl(var(--phenix-gold-dark))] text-[hsl(var(--phenix-charcoal))] font-semibold px-8 py-3 text-lg"
          >
            {buttonText}
          </Button>
        )}

        {actionType === 'voice' && !alwaysShowUpload && (
          <div className="flex flex-col items-center gap-3 animate-fade-in">
            <div className="text-sm text-[hsl(var(--phenix-charcoal-light))]">Sophie is listening{recordingTime ? ` — ${Math.floor(recordingTime/60)}:${String(recordingTime%60).padStart(2,'0')}` : '…'}</div>
            <Button
              onClick={onVoiceContinue}
              className="bg-[hsl(var(--phenix-gold))] hover:bg-[hsl(var(--phenix-gold-dark))] text-[hsl(var(--phenix-charcoal))] font-semibold px-6 py-2"
            >
              Continue
            </Button>
            <p className="text-xs text-[hsl(var(--phenix-charcoal-light))]">Demo mode: click Continue to proceed</p>
          </div>
        )}

        {(actionType === 'upload' || alwaysShowUpload) && (
          <div
            className="flex flex-col items-center w-full"
            onDragOver={(e) => {
              e.preventDefault();
              setDragActive(true);
            }}
            onDragLeave={(e) => {
              e.preventDefault();
              setDragActive(false);
            }}
            onDrop={async (e) => {
              e.preventDefault();
              setDragActive(false);
              const files = e.dataTransfer?.files;
              if (files && files.length) {
                try {
                  setUploading(true);
                  startProgress();
                  const maybePromise = onUpload?.(files);
                  await Promise.resolve(maybePromise as any);
                  finishProgress();
                } catch (err) {
                  console.error('Upload failed', err);
                  finishProgress();
                }
              }
            }}
          >
            <input
              id={fileInputId}
              type="file"
              multiple
              className="hidden"
              onChange={async (e) => {
                const files = e.target.files;
                if (files && files.length) {
                  try {
                    setUploading(true);
                    startProgress();
                    const maybePromise = onUpload?.(files);
                    await Promise.resolve(maybePromise as any);
                    finishProgress();
                  } catch (err) {
                    console.error('Upload failed', err);
                    finishProgress();
                  }
                }
              }}
            />
            <label
              htmlFor={fileInputId}
              className={`w-full max-w-2xl flex flex-col items-center justify-center p-8 md:p-10 border-2 border-dashed rounded-2xl transition-colors min-h-[160px] ${dragActive ? 'bg-[hsl(var(--phenix-gold))]/15 border-[hsl(var(--phenix-gold-dark))]' : 'bg-[hsl(var(--phenix-gold))]/5 border-[hsl(var(--phenix-gold))] hover:bg-[hsl(var(--phenix-gold))]/10'}`}
            >
              {uploading ? (
                <div className="w-full">
                  <div className="flex items-center justify-between w-full mb-2 text-[hsl(var(--phenix-charcoal))]">
                    <span className="text-sm font-medium">Uploading…</span>
                    <span className="text-sm">{progress}%</span>
                  </div>
                  <div className="w-full h-2 rounded-full bg-[hsl(var(--phenix-sage))]/30 overflow-hidden">
                    <div className="h-full bg-[hsl(var(--phenix-gold))] transition-[width] duration-200" style={{ width: `${progress}%` }} />
                  </div>
                </div>
              ) : (
                <>
                  <span className="text-[hsl(var(--phenix-charcoal))] font-semibold text-base md:text-lg">Drag and drop files here, or click to upload</span>
                  <span className="text-xs md:text-sm text-[hsl(var(--phenix-charcoal-light))] mt-1">Supports images and PDFs. Multiple files allowed.</span>
                </>
              )}
            </label>
          </div>
        )}

      </div>
    </div>
  );
};

export default ActionDock;
