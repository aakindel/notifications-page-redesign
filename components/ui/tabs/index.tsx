"use client";

import React, { useCallback, useRef, useState } from "react";
import { Tabs as TabsPrimitive } from "@base-ui/react/tabs";
import { cn } from "@/utils";
import { useMergedRef } from "@/hooks/use-merged-ref";
import { APP_VARIABLE_CLASS } from "@/components/alignment";
import { ConditionalRender } from "@/components/conditional-render";
import { TabsListStyleContext, useTabsListStyle } from "./tabs-context";
import {
  TabsExplicitPanelIdProvider,
  useTabsExplicitPanelIds,
} from "./tabs-panel-ids";
import {
  tabsIndicatorVariants,
  tabsListVariants,
  tabsTriggerVariants,
  type TabsListSize,
  type TabsListVariant,
} from "./tabs-variants";
import { useTabsScroll } from "./use-tabs-scroll";

function mergeTabsClassName<State>(
  className: string | ((state: State) => string | undefined) | undefined,
  classes: string
) {
  return (state: State) => {
    return cn(
      classes,
      typeof className === "function" ? className(state) : className
    );
  };
}

const Tabs = ({
  className,
  ...props
}: React.ComponentProps<typeof TabsPrimitive.Root>) => {
  return (
    <TabsExplicitPanelIdProvider>
      <TabsPrimitive.Root
        data-slot="tabs"
        className={mergeTabsClassName(
          className,
          cn(
            APP_VARIABLE_CLASS.tabs("ui-tabs-content-gap", "$default"),
            "flex min-h-0 min-w-0",
            "gap-(--ui-tabs-content-gap)",
            "data-[orientation=horizontal]:flex-col"
          )
        )}
        {...props}
      />
    </TabsExplicitPanelIdProvider>
  );
};

const TabsList = ({
  ref,
  className,
  variant = "default",
  size = "default",
  ...props
}: React.ComponentProps<typeof TabsPrimitive.List> & {
  variant?: TabsListVariant;
  size?: TabsListSize;
}) => {
  const [listElement, setListElement] = useState<HTMLElement | null>(null);
  useTabsScroll({
    listElement,
    enabled: variant === "file",
  });
  const assignListElement = useCallback((node: HTMLElement | null) => {
    setListElement(node);
  }, []);
  const listRef = useMergedRef({
    ref,
    assign: assignListElement,
  });

  return (
    <TabsListStyleContext value={{ variant, size }}>
      <TabsPrimitive.List
        ref={listRef}
        data-slot="tabs-list"
        data-variant={variant}
        data-size={size}
        className={mergeTabsClassName(
          className,
          tabsListVariants({ variant, size })
        )}
        {...props}
      />
    </TabsListStyleContext>
  );
};

const TabsTrigger = ({
  className,
  ...props
}: React.ComponentProps<typeof TabsPrimitive.Tab>) => {
  const { variant, size } = useTabsListStyle();
  const { getPanelId } = useTabsExplicitPanelIds();
  const explicitPanelId = getPanelId(props.value);

  return (
    <TabsPrimitive.Tab
      data-slot="tabs-trigger"
      data-variant={variant}
      data-size={size}
      className={mergeTabsClassName(className, tabsTriggerVariants())}
      {...props}
      {...(explicitPanelId ? { "aria-controls": explicitPanelId } : {})}
    />
  );
};

const TabsIndicator = ({
  className,
  renderBeforeHydration = true,
  ...props
}: React.ComponentProps<typeof TabsPrimitive.Indicator>) => {
  const { variant, size } = useTabsListStyle();

  return (
    <ConditionalRender condition={variant !== "file"}>
      <TabsPrimitive.Indicator
        data-slot="tabs-indicator"
        data-variant={variant}
        data-size={size}
        renderBeforeHydration={renderBeforeHydration}
        className={mergeTabsClassName(className, tabsIndicatorVariants())}
        {...props}
      />
    </ConditionalRender>
  );
};

const TabsContent = ({
  ref,
  id,
  value,
  className,
  tabIndex = -1,
  ...props
}: React.ComponentProps<typeof TabsPrimitive.Panel>) => {
  const { registerPanelId } = useTabsExplicitPanelIds();
  const unregisterRef = useRef<(() => void) | null>(null);
  const assignPanelNode = useCallback(
    (node: HTMLElement | null) => {
      const unregister = unregisterRef.current;
      unregisterRef.current = null;
      unregister?.();
      if (node == null || id === undefined) {
        return;
      }
      const nodeId = node.id;
      if (!nodeId) {
        return;
      }
      unregisterRef.current = registerPanelId({ value, id: nodeId });
    },
    [id, registerPanelId, value]
  );
  const panelRef = useMergedRef({
    ref,
    assign: assignPanelNode,
  });

  return (
    <TabsPrimitive.Panel
      data-slot="tabs-content"
      {...(id === undefined ? {} : { id })}
      value={value}
      tabIndex={tabIndex}
      ref={panelRef}
      className={mergeTabsClassName(
        className,
        cn(
          "min-h-0 min-w-0 flex-1 outline-none",
          "focus-visible:app-active-ring"
        )
      )}
      {...props}
    />
  );
};

export {
  Tabs,
  TabsList,
  TabsTrigger,
  TabsIndicator,
  TabsContent,
  tabsListVariants,
};
