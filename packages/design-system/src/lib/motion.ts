import { useReducedMotion, type TargetAndTransition, type Transition } from "motion/react";

/**
 * Motion's springs (decision 0015): `snappy` for presses, menus and indicators, `gentle` for
 * dialogs and larger surfaces. Durations and easings for CSS transitions are tokens instead.
 */
export const snappy = { type: "spring", stiffness: 520, damping: 36 } as const satisfies Transition;
export const gentle = { type: "spring", stiffness: 320, damping: 32 } as const satisfies Transition;

/**
 * The DOM props whose types Motion's own props replace (its drag and animation callbacks, and
 * `style`, which the CSP lint forbids anyway): left out of a component that renders a `motion.*`
 * element and spreads the rest of its props onto it.
 */
export type MotionConflictingProps =
  "style" | "onAnimationStart" | "onDrag" | "onDragEnd" | "onDragStart";

/** How far a button or chip shrinks while pressed: `--nha-press-scale`. */
export const pressScale = 0.97;

/** No movement at all: what every transition becomes under `prefers-reduced-motion: reduce`. */
const instant = { duration: 0 } as const satisfies Transition;

/** The transition to use, or an instant one when the member asks for reduced motion. */
export function useMotionTransition(transition: Transition): Transition {
  return useReducedMotion() === true ? instant : transition;
}

/** The props that scale a pressable element while pressed, or none under reduced motion. */
export function usePressMotion(): {
  whileTap?: TargetAndTransition;
  transition?: Transition;
} {
  const reduced = useReducedMotion() === true;
  return reduced ? {} : { whileTap: { scale: pressScale }, transition: snappy };
}

/**
 * Enter and exit of a floating panel (a menu, a popover): fades and scales 0.98 → 1 from its
 * trigger, on `snappy`.
 */
export const popoverMotion = {
  initial: { opacity: 0, scale: 0.98 },
  animate: { opacity: 1, scale: 1 },
  exit: { opacity: 0, scale: 0.98 },
} as const;

/** Enter and exit of a dialog's panel: fades and scales 0.96 → 1, on `gentle`. */
export const dialogMotion = {
  initial: { opacity: 0, scale: 0.96 },
  animate: { opacity: 1, scale: 1 },
  exit: { opacity: 0, scale: 0.96 },
} as const;

/** Enter and exit of an overlay behind a dialog: a fade. */
export const overlayMotion = {
  initial: { opacity: 0 },
  animate: { opacity: 1 },
  exit: { opacity: 0 },
} as const;
