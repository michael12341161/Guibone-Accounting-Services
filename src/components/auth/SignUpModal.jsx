import React, { lazy, Suspense, useEffect } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "framer-motion";

/**
 * Both of these are fetched during idle time rather than imported statically.
 *
 * The login and landing pages import this modal eagerly - deliberately, so the
 * address index can be warmed while the browser is idle instead of when the user
 * opens the form. But a static import is not a warm-up: it makes the sign-up page
 * and the 3.5 MB address dataset part of the login chunk itself, so every visitor
 * downloaded and parsed all 42,029 barangays before the sign-in form could paint.
 * That is the same chain the `lazy()` on BusinessAddressMapSelector in sign_up.jsx
 * already addressed for leaflet - this is the rest of it.
 *
 * The modal still mounts while closed and the warm-up still happens on idle, so
 * the behaviour the eager mount exists for is unchanged. What moves is when the
 * bytes arrive: after first paint, off the critical path, and prefetched well
 * before anyone clicks Sign Up.
 */
const SignUpPage = lazy(() => import("../../Pages/auth/sign_up"));

export default function SignUpModal({ open, onClose }) {
  useEffect(() => {
    let cancelled = false;

    const warm = () => {
      // Pulls the sign-up chunk into the browser cache so opening the modal does
      // not wait on the network, then builds the address index off the same
      // dataset - warmAddressIndex schedules that work on idle itself.
      void import("../../Pages/auth/sign_up");
      void import("../../hooks/useAddress").then((module) => {
        if (!cancelled) {
          module.warmAddressIndex();
        }
      });
    };

    if (typeof window === "undefined") {
      return undefined;
    }

    const handle =
      typeof window.requestIdleCallback === "function"
        ? window.requestIdleCallback(warm, { timeout: 4000 })
        : window.setTimeout(warm, 600);

    return () => {
      cancelled = true;
      if (typeof window.cancelIdleCallback === "function" && typeof window.requestIdleCallback === "function") {
        window.cancelIdleCallback(handle);
      } else {
        window.clearTimeout(handle);
      }
    };
  }, []);

  useEffect(() => {
    if (!open) {
      return undefined;
    }

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const handleKeyDown = (event) => {
      if (event.key === "Escape") {
        onClose?.();
      }
    };

    window.addEventListener("keydown", handleKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [onClose, open]);

  const content = (
    <AnimatePresence>
      {open ? (
        <motion.div
          className="fixed inset-0 z-[100] overflow-y-auto bg-slate-950/70 backdrop-blur-sm"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
        >
          <button
            type="button"
            className="absolute inset-0 h-full w-full cursor-default"
            aria-label="Close sign up form"
            onClick={onClose}
          />
          <div className="relative flex min-h-full items-center justify-center px-4 py-4 sm:px-6">
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-labelledby="signup-modal-title"
              className="w-full max-w-5xl"
              initial={{ opacity: 0, y: 24, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 24, scale: 0.98 }}
              transition={{ duration: 0.2 }}
            >
              <div className="h-[min(94vh,880px)] w-full overflow-hidden rounded-lg bg-white shadow-2xl">
                {/*
                  In practice this fallback is not seen: the chunk is prefetched
                  on idle above, long before the button that opens this modal can
                  be clicked. It is here for the case where it has not landed yet
                  - a slow connection, or a click within the first moment.
                */}
                <Suspense
                  fallback={
                    <div className="flex h-full w-full items-center justify-center text-sm text-slate-500">
                      Loading sign up form...
                    </div>
                  }
                >
                  <SignUpPage embedded onClose={onClose} />
                </Suspense>
              </div>
            </motion.div>
          </div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );

  return typeof document === "undefined" ? content : createPortal(content, document.body);
}
