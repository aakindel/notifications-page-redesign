"use client";

import React, {
  createContext,
  use,
  useCallback,
  useRef,
  useState,
} from "react";

/* Base UI 1.8.0 Tabs.Panel always registers useBaseUiId() even when the caller
   passes id, so aria-controls can point at a generated id that is not on the
   DOM. Regression: e2e/tabs.spec.ts explicit trigger/panel ids. */

const TabsExplicitPanelIdContext = createContext<{
  getPanelId: (value: unknown) => string | undefined;
  registerPanelId: (entry: { value: unknown; id: string }) => () => void;
} | null>(null);

const TabsExplicitPanelIdProvider = ({
  children,
}: {
  children: React.ReactNode;
}) => {
  const panelIdsRef = useRef(new Map<unknown, string>());
  const ownersRef = useRef(new Map<unknown, symbol>());
  const [, setVersion] = useState(0);

  const registerPanelId = useCallback(
    ({ value, id }: { value: unknown; id: string }) => {
      const owner = Symbol();
      ownersRef.current.set(value, owner);
      if (panelIdsRef.current.get(value) !== id) {
        const next = new Map(panelIdsRef.current);
        next.set(value, id);
        panelIdsRef.current = next;
        setVersion((current) => {
          return current + 1;
        });
      }
      return () => {
        if (ownersRef.current.get(value) !== owner) {
          return;
        }
        ownersRef.current.delete(value);
        if (!panelIdsRef.current.has(value)) {
          return;
        }
        const next = new Map(panelIdsRef.current);
        next.delete(value);
        panelIdsRef.current = next;
        setVersion((current) => {
          return current + 1;
        });
      };
    },
    []
  );

  const getPanelId = useCallback((value: unknown) => {
    return panelIdsRef.current.get(value);
  }, []);

  return (
    <TabsExplicitPanelIdContext value={{ getPanelId, registerPanelId }}>
      {children}
    </TabsExplicitPanelIdContext>
  );
};

function useTabsExplicitPanelIds() {
  const context = use(TabsExplicitPanelIdContext);
  if (!context) {
    throw new Error("Tabs parts that use panel ids must render inside Tabs.");
  }
  return context;
}

export { TabsExplicitPanelIdProvider, useTabsExplicitPanelIds };
