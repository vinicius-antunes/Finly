import { useRef, useState } from "react";
import { CircleQuestionMark } from "lucide-react";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "./tooltip";

/** "?" ao lado de um campo: abre com o mouse ou o teclado e, no toque, a cada toque abre ou fecha. */
export function HelpTip({ label, children }: { label: string; children: string }) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const touch = useRef(false);
  return (
    <TooltipProvider delayDuration={150}>
      <Tooltip open={open} onOpenChange={setOpen}>
        {/* O Radix fecha a dica no clique; preventDefault mantém a decisão aqui. */}
        <TooltipTrigger ref={trigger} type="button" className="help-tip" data-help="" aria-label={"Ajuda: " + label}
          onPointerDown={event => {
            touch.current = event.pointerType !== "mouse";
            event.preventDefault();
          }}
          onFocus={event => {
            if (!event.currentTarget.matches(":focus-visible")) event.preventDefault();
          }}
          onClick={event => {
            event.preventDefault();
            setOpen(current => !touch.current || !current);
          }}>
          <CircleQuestionMark aria-hidden="true" />
        </TooltipTrigger>
        <TooltipContent side="top" sideOffset={6} collisionPadding={12} className="help-tip-content"
          onPointerDownOutside={event => {
            if (trigger.current?.contains(event.target as Node)) event.preventDefault();
          }}>
          {children}
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}
