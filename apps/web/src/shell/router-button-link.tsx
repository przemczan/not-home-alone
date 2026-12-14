import { ButtonLink, IconButtonLink } from "@nothomealone/design-system";
import { createLink } from "@tanstack/react-router";

/** The design system's ButtonLink, navigating inside the app as the router's `Link` does. */
export const RouterButtonLink = createLink(ButtonLink);

/** The design system's IconButtonLink, navigating inside the app as the router's `Link` does. */
export const RouterIconButtonLink = createLink(IconButtonLink);
