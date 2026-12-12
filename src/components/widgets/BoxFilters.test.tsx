import React, { useState } from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import i18n from "@/src/i18n.ts";
import BoxFilters, { type TypeFilterEntry } from "./BoxFilters.tsx";

function renderFilters(
  initial: TypeFilterEntry = { types: [], playerIndex: null },
) {
  const onChange = vi.fn();
  const playerTypeSlugs = new Map([
    [0, new Set(["grass"])],
    [1, new Set(["fire"])],
    [2, new Set(["water"])],
  ]);
  function Harness() {
    const [typeFilter, setTypeFilter] = useState(initial);
    return (
      <BoxFilters
        playerNames={["Red", "Blue", "Green"]}
        playerColors={[]}
        typeFilter={typeFilter}
        onTypeFilterChange={(filter) => {
          setTypeFilter(filter);
          onChange(filter);
        }}
        hideHiddenLinks={false}
        onHideHiddenLinksChange={() => {}}
        hasHiddenLinks={false}
        playerTypeSlugs={playerTypeSlugs}
        expanded
        onExpandedChange={() => {}}
      />
    );
  }
  render(<Harness />);
  return onChange;
}

describe("Box type filter", () => {
  beforeEach(async () => {
    await i18n.changeLanguage("en");
  });

  it("recomputes Auto when switching players and clears it only when choosing All", async () => {
    const user = userEvent.setup();
    const onChange = renderFilters();
    const auto = screen.getByRole("checkbox", { name: "Auto" });
    const button = (name: string) => screen.getByRole("button", { name });
    expect(auto).toBeDisabled();
    await user.click(button("Red"));
    await user.click(auto);
    expect(auto).toBeChecked();
    expect(button("FIRE")).toHaveAttribute("aria-pressed", "true");
    expect(button("GRASS")).toHaveAttribute("aria-pressed", "false");

    await user.click(button("Red"));
    expect(auto).toBeChecked();
    await user.click(button("Blue"));
    expect(auto).toBeChecked();
    expect(onChange).toHaveBeenLastCalledWith({
      types: expect.arrayContaining(["grass", "water"]),
      playerIndex: 1,
      auto: true,
    });
    expect(button("FIRE")).toHaveAttribute("aria-pressed", "false");
    expect(button("GRASS")).toHaveAttribute("aria-pressed", "true");

    await user.click(button("Green"));
    expect(auto).toBeChecked();
    expect(onChange).toHaveBeenLastCalledWith({
      types: expect.arrayContaining(["grass", "fire"]),
      playerIndex: 2,
      auto: true,
    });
    expect(button("WATER")).toHaveAttribute("aria-pressed", "false");
    await user.click(button("All"));
    expect(auto).toBeDisabled();
    expect(auto).not.toBeChecked();
    expect(onChange).toHaveBeenLastCalledWith({ types: [], playerIndex: null });
    await user.click(button("Blue"));
    expect(auto).toBeEnabled();
    expect(auto).not.toBeChecked();
    expect(onChange).toHaveBeenLastCalledWith({ types: [], playerIndex: 1 });
  });

  it("preserves manual and legacy selections across scopes", async () => {
    const user = userEvent.setup();
    const onChange = renderFilters({ types: ["water"], playerIndex: 0 });
    const auto = screen.getByRole("checkbox", { name: "Auto" });

    expect(auto).not.toBeChecked();
    await user.click(screen.getByRole("button", { name: "Blue" }));
    expect(onChange).toHaveBeenLastCalledWith({
      types: ["water"],
      playerIndex: 1,
    });
    await user.click(screen.getByRole("button", { name: "All" }));
    expect(onChange).toHaveBeenLastCalledWith({
      types: ["water"],
      playerIndex: null,
    });
  });

  it("treats a type adjustment after Auto as a manual selection", async () => {
    const user = userEvent.setup();
    const onChange = renderFilters({ types: [], playerIndex: 0 });
    const auto = screen.getByRole("checkbox", { name: "Auto" });
    await user.click(auto);
    await user.click(screen.getByRole("button", { name: "FIRE" }));
    expect(auto).not.toBeChecked();
    const edited: TypeFilterEntry = onChange.mock.lastCall![0];
    expect(edited.types).not.toContain("fire");
    expect(edited.types).toContain("water");
    await user.click(screen.getByRole("button", { name: "Blue" }));
    expect(onChange).toHaveBeenLastCalledWith({
      types: edited.types,
      playerIndex: 1,
    });
  });

  it("clears automatic types when Auto is switched off explicitly", async () => {
    const user = userEvent.setup();
    const onChange = renderFilters({
      types: ["fire", "water"],
      playerIndex: 0,
      auto: true,
    });
    const auto = screen.getByRole("checkbox", { name: "Auto" });
    expect(auto).toBeChecked();
    await user.click(auto);
    expect(auto).not.toBeChecked();
    expect(onChange).toHaveBeenLastCalledWith({ types: [], playerIndex: 0 });
  });
});
