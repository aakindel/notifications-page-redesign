import React, { useMemo } from "react";

/* Combines a caller-supplied ref with a local assignment. Returns a callback
   ref with a cleanup, which React 19 calls on unmount instead of ref(null). */
function mergeRef<T>({
  ref,
  assign,
}: {
  ref: React.Ref<T> | undefined;
  assign: (node: T | null) => void;
}) {
  return (node: T | null) => {
    assign(node);
    let didCleanup = false;
    if (typeof ref === "function") {
      const refCleanup = ref(node);
      return () => {
        if (didCleanup) {
          return;
        }
        didCleanup = true;
        assign(null);
        if (typeof refCleanup === "function") {
          refCleanup();
        } else {
          ref(null);
        }
      };
    }
    if (ref) {
      ref.current = node;
    }
    return () => {
      if (didCleanup) {
        return;
      }
      didCleanup = true;
      assign(null);
      if (ref) {
        ref.current = null;
      }
    };
  };
}

function useMergedRef<T>({
  ref,
  assign,
}: {
  ref: React.Ref<T> | undefined;
  assign: (node: T | null) => void;
}) {
  return useMemo(() => {
    return mergeRef({ ref, assign });
  }, [assign, ref]);
}

export { mergeRef, useMergedRef };
