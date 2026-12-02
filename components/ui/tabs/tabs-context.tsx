"use client";

import { createContext, use } from "react";
import { type TabsListSize, type TabsListVariant } from "./tabs-variants";

const TabsListStyleContext = createContext<{
  variant: TabsListVariant;
  size: TabsListSize;
} | null>(null);

function useTabsListStyle() {
  const context = use(TabsListStyleContext);
  if (!context) {
    throw new Error(
      "TabsTrigger and TabsIndicator must be rendered inside TabsList."
    );
  }
  return context;
}

export { TabsListStyleContext, useTabsListStyle };
