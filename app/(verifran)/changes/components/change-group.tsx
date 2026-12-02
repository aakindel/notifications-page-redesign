"use client";

import { useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import { TooltipIconButton } from "@/components/ui/button";
import {
  Tabs,
  TabsContent,
  TabsIndicator,
  TabsList,
  TabsTrigger,
} from "@/components/ui/tabs";
import { ConditionalRender } from "@/components/conditional-render";
import { type ChangeGroupData } from "../changes";
import { ChangeList } from "./change-list";
import { ScreenshotMarker, type ScreenshotTab } from "./change-marker";
import { ScreenshotFigure } from "./screenshot-figure";

const SCREENSHOT_TABS: readonly ScreenshotTab[] = ["before", "after"];

/* The bar under the screenshot: the group title, the numbers toggle and the
   Before/After tabs. */
const ScreenshotToolbar = ({
  title,
  startNumber,
  showNumbers,
  onToggleNumbers,
}: {
  title: string;
  startNumber: number;
  showNumbers: boolean;
  onToggleNumbers: () => void;
}) => {
  return (
    <div className="flex items-center justify-between gap-4">
      <h2 className="text-sm font-medium">{title}</h2>
      <div className="flex items-center gap-2">
        <TooltipIconButton
          // Matches the segmented tabs beside it: their radius and track
          // color on hover, with the icon staying subdued.
          variant="muted-track"
          size="icon-sm"
          className="[--ui-button-radius:var(--radius-lg)]"
          triggerId={`changes-numbers-${startNumber}`}
          tooltipText={showNumbers ? "Hide Numbers" : "Show Numbers"}
          icon={showNumbers ? <EyeOff /> : <Eye />}
          onClick={onToggleNumbers}
        />
        <TabsList
          variant="segmented"
          size="sm"
          aria-label={`${title} screenshot`}
        >
          <TabsTrigger value="before">Before</TabsTrigger>
          <TabsTrigger value="after">After</TabsTrigger>
          <TabsIndicator />
        </TabsList>
      </div>
    </div>
  );
};

export const ChangeGroup = ({
  group: { title, screenshots, changes, lines },
  startNumber,
  activeNumber,
  setActiveNumber,
}: {
  group: ChangeGroupData;
  startNumber: number;
  activeNumber: number | null;
  setActiveNumber: (number: number | null) => void;
}) => {
  const [tab, setTab] = useState<ScreenshotTab>("before");
  const [showNumbers, setShowNumbers] = useState(true);
  // The row reached with Tab. It highlights the row's markers like hover
  // does, but leaves the row's hover fill off, so only the focus ring shows.
  const [focusedNumber, setFocusedNumber] = useState<number | null>(null);

  return (
    <section className="flex flex-col gap-6 lg:grid lg:grid-cols-[minmax(0,17fr)_minmax(0,9fr)] lg:items-start lg:gap-10">
      <Tabs
        value={tab}
        onValueChange={(value: ScreenshotTab) => setTab(value)}
        className="lg:sticky lg:top-0"
      >
        {/* Both panels stay mounted so switching tabs never reloads an
            image. Both show the markers, in their own tone, unless the
            numbers are hidden to see the screenshot unobstructed. */}
        {SCREENSHOT_TABS.map((screenshotTab) => (
          <TabsContent key={screenshotTab} value={screenshotTab} keepMounted>
            <ScreenshotFigure
              screenshot={screenshots[screenshotTab]}
              lines={lines?.[screenshotTab]}
            >
              <ConditionalRender condition={showNumbers}>
                {changes.map((change, index) => {
                  const number = startNumber + index;
                  const position =
                    screenshotTab === "after" && change.after
                      ? change.after
                      : change;

                  return (
                    <ScreenshotMarker
                      key={number}
                      number={number}
                      tab={screenshotTab}
                      x={position.x}
                      y={position.y}
                      highlighted={
                        activeNumber === number || focusedNumber === number
                      }
                      onHoverChange={(hovered) =>
                        setActiveNumber(hovered ? number : null)
                      }
                    />
                  );
                })}
              </ConditionalRender>
            </ScreenshotFigure>
          </TabsContent>
        ))}
        <ScreenshotToolbar
          title={title}
          startNumber={startNumber}
          showNumbers={showNumbers}
          onToggleNumbers={() => setShowNumbers((shown) => !shown)}
        />
      </Tabs>
      <div>
        <ConditionalRender condition={changes.length > 0}>
          <ChangeList
            changes={changes}
            startNumber={startNumber}
            tab={tab}
            activeNumber={activeNumber}
            setActiveNumber={setActiveNumber}
            focusedNumber={focusedNumber}
            setFocusedNumber={setFocusedNumber}
          />
        </ConditionalRender>
        <ConditionalRender condition={changes.length === 0}>
          <p data-changes-empty className="text-muted-foreground text-sm">
            No changes yet.
          </p>
        </ConditionalRender>
      </div>
    </section>
  );
};
