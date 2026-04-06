import React from "react";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { Copy, Check } from "lucide-react";
import { cn } from "@/lib/utils";

interface CopyableInputProps {
  id: string;
  value: string | number | undefined;
  onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => void;
  placeholder?: string;
  type?: string;
  step?: string;
  required?: boolean;
  className?: string;
  isTextarea?: boolean;
  textareaClassName?: string;
  showCopy?: boolean;
  onCopy?: () => void;
}

export const CopyableInput: React.FC<CopyableInputProps> = ({
  id,
  value,
  onChange,
  placeholder,
  type = "text",
  step,
  required,
  className,
  isTextarea = false,
  textareaClassName,
  showCopy = false,
  onCopy,
}) => {
  const [copied, setCopied] = React.useState(false);

  const handleCopy = async () => {
    const textToCopy = value?.toString() || "";
    if (!textToCopy) return;
    
    try {
      await navigator.clipboard.writeText(textToCopy);
      setCopied(true);
      onCopy?.();
      setTimeout(() => setCopied(false), 1500);
    } catch (err) {
      console.error("Failed to copy:", err);
    }
  };

  const hasValue = value !== undefined && value !== "" && value !== null;
  const shouldShowCopy = showCopy && hasValue;

  if (isTextarea) {
    return (
      <div className="relative">
        <Textarea
          id={id}
          value={value?.toString() || ""}
          onChange={onChange}
          placeholder={placeholder}
          className={cn(textareaClassName, className, shouldShowCopy && "pr-10")}
        />
        {shouldShowCopy && (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={handleCopy}
            className="absolute right-1 top-1 h-7 w-7 text-muted-foreground hover:text-foreground"
          >
            {copied ? <Check className="h-3.5 w-3.5 text-primary" /> : <Copy className="h-3.5 w-3.5" />}
          </Button>
        )}
      </div>
    );
  }

  return (
    <div className="relative">
      <Input
        id={id}
        type={type}
        step={step}
        value={value?.toString() || ""}
        onChange={onChange}
        placeholder={placeholder}
        required={required}
        className={cn(className, shouldShowCopy && "pr-10")}
      />
      {shouldShowCopy && (
        <Button
          type="button"
          variant="ghost"
          size="icon"
          onClick={handleCopy}
          className="absolute right-1 top-1/2 -translate-y-1/2 h-7 w-7 text-muted-foreground hover:text-foreground"
        >
          {copied ? <Check className="h-3.5 w-3.5 text-primary" /> : <Copy className="h-3.5 w-3.5" />}
        </Button>
      )}
    </div>
  );
};
