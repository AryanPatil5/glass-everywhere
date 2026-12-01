"use client";
/*! glass-everywhere | MIT License | Copyright (c) 2026 Aryan Patil */
import { createElement, forwardRef, useEffect, useImperativeHandle, useLayoutEffect, useRef } from "react";
import { apply, watch } from "../dist/glass.mjs";

// Layout effects warn during server rendering, and glass only runs in a browser.
const useBrowserEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

/**
 * <Glass as="nav" variant="regular" tier="auto" options={{ bezel: 20 }}>
 * Renders plain frosted markup on the server, then applies glass on mount,
 * re-applies when the settings change and cleans up on unmount.
 * Needs glass-everywhere/glass.css on the page.
 */
export const Glass = forwardRef(function Glass(
  { as = "div", variant, tier, options, className, children, ...rest },
  ref
) {
  const el = useRef(null);
  // Compared by value, so an inline options={{ ... }} doesn't rebuild every render.
  const key = JSON.stringify(options || {});

  useImperativeHandle(ref, () => el.current, [as]);

  useBrowserEffect(() => {
    const settings = { ...JSON.parse(key) };
    if (variant) settings.variant = variant;
    if (tier) settings.tier = tier;
    const watcher = watch([apply(el.current, settings)], null);
    return () => {
      watcher.stop();
      watcher.handles.forEach((handle) => handle.destroy());
    };
  }, [as, variant, tier, key]);

  return createElement(
    as,
    {
      ...rest,
      ref: el,
      className: className ? `glass ${className}` : "glass",
      "data-glass-variant": variant || (options && options.variant) || "regular",
    },
    children
  );
});

export default Glass;
