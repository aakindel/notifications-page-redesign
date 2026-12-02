"use client";

import React, { useState } from "react";
import { CHANGE_GROUPS } from "./changes";
import { ChangeGroup } from "./components/change-group";

// Marker numbers continue across groups, so each group starts after the
// changes in the groups before it.
const START_NUMBERS = CHANGE_GROUPS.map(
  (_, groupIndex) =>
    1 +
    CHANGE_GROUPS.slice(0, groupIndex).reduce(
      (count, earlierGroup) => count + earlierGroup.changes.length,
      0
    )
);

export const ChangesView = () => {
  // The change hovered in a list or on a screenshot. It's shared across
  // groups, as only one change is under the pointer at a time.
  const [activeNumber, setActiveNumber] = useState<number | null>(null);

  return (
    <React.Fragment>
      {CHANGE_GROUPS.map((group, groupIndex) => (
        <ChangeGroup
          key={group.title}
          group={group}
          startNumber={START_NUMBERS[groupIndex]}
          activeNumber={activeNumber}
          setActiveNumber={setActiveNumber}
        />
      ))}
    </React.Fragment>
  );
};
