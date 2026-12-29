import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { expect, it, vi } from "vitest";
import i18n from "@/src/i18n";
import { PRESET_RULESETS } from "@/src/data/rulesets";
import CreateTrackerModal from "./CreateTrackerModal";

it("requires a game version and retains the form after a submission error", async () => {
  await i18n.changeLanguage("en");
  const user = userEvent.setup();
  const onSubmit = vi.fn(async () => {});
  const onClose = vi.fn();
  const modal = (isSubmitting: boolean, error?: string) => (
    <MemoryRouter>
      <CreateTrackerModal
        isOpen
        onClose={onClose}
        onSubmit={onSubmit}
        isSubmitting={isSubmitting}
        rulesets={PRESET_RULESETS}
        error={error}
      />
    </MemoryRouter>
  );
  const { rerender } = render(modal(false));
  const dialog = within(
    screen.getByRole("dialog", { name: "Create your tracker" }),
  );
  await user.click(dialog.getByRole("button", { name: "Solo" }));
  await user.type(dialog.getByLabelText("Title"), "First run");
  await user.type(dialog.getByPlaceholderText("Name"), "Red");
  expect(dialog.getByRole("button", { name: "Create tracker" })).toBeDisabled();
  expect(onSubmit).not.toHaveBeenCalled();

  await user.click(dialog.getByRole("button", { name: /Select game version/ }));
  await user.click(dialog.getByRole("button", { name: "Pokémon Red / Blue" }));
  await user.click(dialog.getByRole("button", { name: "Create tracker" }));
  expect(onSubmit).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({
      title: "First run",
      playerNames: ["Red"],
      gameVersionId: "gen1_rb",
    }),
  );

  rerender(modal(true));
  expect(dialog.getByRole("button", { name: "Creating…" })).toBeDisabled();
  await user.keyboard("{Escape}");
  expect(onClose).not.toHaveBeenCalled();
  rerender(modal(false, "Could not create tracker."));
  expect(dialog.getByText("Could not create tracker.")).toBeVisible();
  expect(dialog.getByLabelText("Title")).toHaveValue("First run");
  expect(dialog.getByRole("button", { name: "Create tracker" })).toBeEnabled();
  await user.keyboard("{Escape}");
  expect(onClose).toHaveBeenCalledOnce();
});

it("submits custom caps in the chosen order with the full catalog enabled", async () => {
  await i18n.changeLanguage("en");
  const user = userEvent.setup();
  const onSubmit = vi.fn(async () => {});
  render(
    <MemoryRouter>
      <CreateTrackerModal
        isOpen
        onClose={vi.fn()}
        onSubmit={onSubmit}
        isSubmitting={false}
        rulesets={PRESET_RULESETS}
      />
    </MemoryRouter>,
  );
  const dialog = within(
    screen.getByRole("dialog", { name: "Create your tracker" }),
  );
  await user.click(dialog.getByRole("button", { name: "Solo" }));
  await user.type(dialog.getByLabelText("Title"), "Custom run");
  await user.type(dialog.getByPlaceholderText("Name"), "Red");

  await user.click(dialog.getByRole("button", { name: /Select game version/ }));
  await user.click(dialog.getByRole("button", { name: /^Custom$/ }));
  expect(
    dialog.getByRole("checkbox", { name: "Version override" }),
  ).toBeChecked();
  expect(
    dialog.getByRole("checkbox", { name: "Version override" }),
  ).toBeDisabled();
  await user.click(dialog.getByRole("button", { name: "Create tracker" }));
  expect(onSubmit).not.toHaveBeenCalled();

  const arenas = within(dialog.getByRole("group", { name: "Arena caps" }));
  await user.type(arenas.getByLabelText("Arena", { exact: true }), "Harbor");
  await user.type(arenas.getByLabelText("Level"), "30");
  await user.click(arenas.getByRole("button", { name: "Add arena" }));
  const secondArena = within(arenas.getByRole("group", { name: "Cap 2" }));
  await user.type(
    secondArena.getByLabelText("Arena", { exact: true }),
    "Forest",
  );
  await user.type(secondArena.getByLabelText("Level"), "12");
  await user.click(secondArena.getByRole("button", { name: "Move up" }));

  const rivals = within(dialog.getByRole("group", { name: "Rival caps" }));
  await user.click(rivals.getByRole("button", { name: "Add rival" }));
  await user.type(rivals.getByLabelText("Rival", { exact: true }), "Mira");
  await user.type(rivals.getByLabelText("Location"), "Neue Höhle");
  await user.type(rivals.getByLabelText("Level"), "20");
  await user.click(dialog.getByRole("button", { name: "Create tracker" }));
  expect(onSubmit).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({
      gameVersionId: "custom",
      allPokemonAndItems: true,
      customCaps: {
        levelCaps: [
          { arena: "Forest", level: "12" },
          { arena: "Harbor", level: "30" },
        ],
        rivalCaps: [{ rival: "Mira", location: "Neue Höhle", level: "20" }],
      },
    }),
  );
});
