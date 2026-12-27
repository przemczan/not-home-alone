import { cn } from "@nothomealone/design-system";
import type { ComponentProps } from "react";

export interface PageFooterProps extends Omit<ComponentProps<"section">, "className"> {
  /**
   * Under 768px the footer takes the bottom bar's place, the route hiding it
   * (`ownFooterOnPhone`); otherwise it sits above the bar.
   */
  readonly replacesBottomBar?: boolean;
}

/**
 * A page's actions stuck to its foot while it scrolls, out to the edges of the page's padding and
 * flush with the foot of `<main>`. Put it after the page's PageLayout.
 */
export function PageFooter({ replacesBottomBar = false, ...rest }: PageFooterProps) {
  return (
    <section
      className={cn(
        "sticky z-sticky -mx-4 mt-auto border-0 border-t border-solid border-border bg-card px-4 md:-mx-page md:-mb-page md:px-page",
        // Above the bar, the negative margin takes back the 16px <main> leaves over it.
        replacesBottomBar ? "bottom-0 pb-safe md:pb-0" : "bottom-safe-bottom-bar -mb-4 md:bottom-0",
      )}
      {...rest}
    />
  );
}
