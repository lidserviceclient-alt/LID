import React from "react";
import { cn } from "../../utils/cn.js";

// Même style que Input, pour les champs libres multi-lignes : redimensionnable verticalement, hauteur bornée et défilement interne.
const Textarea = React.forwardRef(({ className, ...props }, ref) => {
  return (
    <textarea
      className={cn(
        "flex min-h-[80px] max-h-60 w-full resize-y overflow-y-auto rounded-lg border border-input bg-background px-3 py-2 text-sm [overflow-wrap:anywhere] ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 transition-all duration-200",
        className
      )}
      ref={ref}
      {...props}
    />
  );
});
Textarea.displayName = "Textarea";

export default Textarea;
