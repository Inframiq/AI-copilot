import { cn } from "@/lib/utils";
import { PANEL } from "./controls";

interface CardProps {
  children: React.ReactNode;
  className?: string;
  onClick?: () => void;
}

/** A plain panel with padding. Titled sections use Panel (ui/Page.tsx). */
export function Card({ children, className, onClick }: CardProps) {
  return (
    <div className={cn(PANEL, "p-md sm:p-lg", className)} onClick={onClick}>
      {children}
    </div>
  );
}
