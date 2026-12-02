"use client";

import { useEffect, useRef } from "react";

const SCROLL_TOLERANCE_PX = 0.5;

function isTabOwnedByList({ tab, list }: { tab: Element; list: HTMLElement }) {
  return tab.closest('[data-slot="tabs-list"]') === list;
}

function getListOrientation(list: HTMLElement) {
  return list.getAttribute("data-orientation") === "vertical"
    ? "vertical"
    : "horizontal";
}

function getListClientView(list: HTMLElement) {
  const rect = list.getBoundingClientRect();
  return {
    left: rect.left + list.clientLeft,
    top: rect.top + list.clientTop,
    width: list.clientWidth,
    height: list.clientHeight,
  };
}

function getAxisRevealDelta({
  tabStart,
  tabSize,
  viewStart,
  viewSize,
}: {
  tabStart: number;
  tabSize: number;
  viewStart: number;
  viewSize: number;
}) {
  const tabEnd = tabStart + tabSize;
  const viewEnd = viewStart + viewSize;
  if (tabSize <= viewSize + SCROLL_TOLERANCE_PX) {
    if (
      tabStart >= viewStart - SCROLL_TOLERANCE_PX &&
      tabEnd <= viewEnd + SCROLL_TOLERANCE_PX
    ) {
      return 0;
    }
    if (tabStart < viewStart - SCROLL_TOLERANCE_PX) {
      return tabStart - viewStart;
    }
    return tabEnd - viewEnd;
  }
  if (
    tabStart <= viewStart + SCROLL_TOLERANCE_PX &&
    tabEnd >= viewEnd - SCROLL_TOLERANCE_PX
  ) {
    return 0;
  }
  const startDelta = tabStart - viewStart;
  const endDelta = tabEnd - viewEnd;
  if (Math.abs(startDelta) <= Math.abs(endDelta)) {
    return startDelta;
  }
  return endDelta;
}

function getTabRevealDelta({
  list,
  tab,
}: {
  list: HTMLElement;
  tab: HTMLElement;
}) {
  const view = getListClientView(list);
  const tabRect = tab.getBoundingClientRect();
  if (getListOrientation(list) === "vertical") {
    return {
      left: 0,
      top: getAxisRevealDelta({
        tabStart: tabRect.top,
        tabSize: tabRect.height,
        viewStart: view.top,
        viewSize: view.height,
      }),
    };
  }
  return {
    left: getAxisRevealDelta({
      tabStart: tabRect.left,
      tabSize: tabRect.width,
      viewStart: view.left,
      viewSize: view.width,
    }),
    top: 0,
  };
}

function scrollTabIntoList({
  list,
  tab,
}: {
  list: HTMLElement;
  tab: HTMLElement;
}) {
  const delta = getTabRevealDelta({ list, tab });
  if (delta.left !== 0) {
    list.scrollLeft += delta.left;
  }
  if (delta.top !== 0) {
    list.scrollTop += delta.top;
  }
}

function findTabToReveal({
  list,
  target,
}: {
  list: HTMLElement;
  target?: HTMLElement | null;
}) {
  if (target && isTabOwnedByList({ tab: target, list })) {
    return target;
  }
  const tabs = list.querySelectorAll<HTMLElement>(
    '[data-slot="tabs-trigger"][data-active]'
  );
  for (const tab of tabs) {
    if (isTabOwnedByList({ tab, list })) {
      return tab;
    }
  }
  return null;
}

function collectAddedTriggers(node: Node) {
  if (!(node instanceof HTMLElement)) {
    return [] as HTMLElement[];
  }
  if (node.getAttribute("data-slot") === "tabs-trigger") {
    return [node];
  }
  return Array.from(
    node.querySelectorAll<HTMLElement>('[data-slot="tabs-trigger"]')
  );
}

function isRelevantMutationRecord({
  record,
  list,
}: {
  record: MutationRecord;
  list: HTMLElement;
}) {
  if (record.type === "attributes") {
    const target = record.target;
    if (!(target instanceof HTMLElement)) {
      return false;
    }
    if (target.getAttribute("data-slot") !== "tabs-trigger") {
      return false;
    }
    if (!isTabOwnedByList({ tab: target, list })) {
      return false;
    }
    return record.oldValue !== target.getAttribute("data-active");
  }
  if (record.type !== "childList") {
    return false;
  }
  for (const node of record.addedNodes) {
    for (const tab of collectAddedTriggers(node)) {
      if (!isTabOwnedByList({ tab, list })) {
        continue;
      }
      if (tab.hasAttribute("data-active")) {
        return true;
      }
    }
  }
  return false;
}

function useTabsScroll({
  listElement,
  enabled,
}: {
  listElement: HTMLElement | null;
  enabled: boolean;
}) {
  const frameRef = useRef<number | null>(null);
  const initializedTabsRef = useRef(
    new WeakMap<HTMLElement, HTMLElement | null>()
  );

  useEffect(() => {
    const initializedTabsByList = initializedTabsRef.current;
    if (!enabled) {
      if (listElement) {
        initializedTabsByList.delete(listElement);
      }
      return;
    }
    if (!listElement) {
      return;
    }
    const list = listElement;

    function reveal(target?: HTMLElement | null) {
      const tab = findTabToReveal({ list, target });
      if (!tab) {
        return null;
      }
      scrollTabIntoList({ list, tab });
      return tab;
    }

    function schedule({
      target,
      updateInitializedTab = false,
    }: {
      target?: HTMLElement | null;
      updateInitializedTab?: boolean;
    } = {}) {
      if (frameRef.current != null) {
        cancelAnimationFrame(frameRef.current);
      }
      frameRef.current = requestAnimationFrame(() => {
        frameRef.current = null;
        reveal(target);
        if (updateInitializedTab) {
          // Focus can move without selecting a tab. Initialization tracks the
          // selection, independently of the trigger revealed by focus.
          initializedTabsByList.set(list, findTabToReveal({ list }));
        }
      });
    }

    const activeTab = findTabToReveal({ list });
    if (initializedTabsByList.get(list) !== activeTab) {
      schedule({ updateInitializedTab: true });
    }

    const observer = new MutationObserver((records) => {
      const shouldReveal = records.some((record) => {
        return isRelevantMutationRecord({ record, list });
      });
      if (!shouldReveal) {
        return;
      }
      schedule({ updateInitializedTab: true });
    });
    observer.observe(list, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeOldValue: true,
      attributeFilter: ["data-active"],
    });

    function onFocusIn(event: FocusEvent) {
      const target = event.target;
      if (!(target instanceof HTMLElement)) {
        return;
      }
      if (target.getAttribute("data-slot") !== "tabs-trigger") {
        return;
      }
      if (!isTabOwnedByList({ tab: target, list })) {
        return;
      }
      schedule({ target, updateInitializedTab: true });
    }

    list.addEventListener("focusin", onFocusIn);

    return () => {
      observer.disconnect();
      list.removeEventListener("focusin", onFocusIn);
      if (frameRef.current != null) {
        cancelAnimationFrame(frameRef.current);
        frameRef.current = null;
      }
    };
  }, [enabled, listElement]);
}

export { getAxisRevealDelta, useTabsScroll };
