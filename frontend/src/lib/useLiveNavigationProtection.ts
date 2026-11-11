import { useEffect, useRef } from "react";
import { useBlocker } from "react-router-dom";
import { protectLiveUnload } from "./liveCaseNavigation";

export function useLiveNavigationProtection(dirty: boolean) {
  const authorizedNavigation = useRef(false);
  const permittedDraftNavigation = useRef(false);
  const blocker = useBlocker(({ currentLocation, nextLocation }) => {
    if (authorizedNavigation.current) { authorizedNavigation.current = false; return false; }
    return dirty && (currentLocation.pathname !== nextLocation.pathname || currentLocation.search !== nextLocation.search);
  });
  useEffect(() => {
    if (blocker.state !== "blocked") return;
    if (window.confirm("Unsaved edits or session review decisions will be lost. Leave this case or open another draft?")) {
      permittedDraftNavigation.current = true;
      blocker.proceed();
    } else blocker.reset();
  }, [blocker]);
  useEffect(() => {
    if (!dirty) return;
    const warnOnClose = (event: BeforeUnloadEvent) => protectLiveUnload(event, true);
    const warnOnLink = (event: MouseEvent) => {
      const link = event.target instanceof Element ? event.target.closest("a[href]") : null;
      if (!(link instanceof HTMLAnchorElement) || link.target === "_blank" || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      if (link.origin !== window.location.origin && !window.confirm("Unsaved edits and session decisions will be lost. Leave this case?")) { event.preventDefault(); event.stopPropagation(); }
    };
    window.addEventListener("beforeunload", warnOnClose);
    document.addEventListener("click", warnOnLink, true);
    return () => { window.removeEventListener("beforeunload", warnOnClose); document.removeEventListener("click", warnOnLink, true); };
  }, [dirty]);
  return { authorizedNavigation, permittedDraftNavigation };
}