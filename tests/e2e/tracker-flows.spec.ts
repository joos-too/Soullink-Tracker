import { expect, type Page } from "@playwright/test";
import {
  addPokemon,
  deleteTestTracker,
  onRpc,
  readState,
  saveState,
  signIn,
  teamAddButton,
  test,
  trackerCard,
  configureEnglish,
  unique,
} from "./support";

const openSettings = async (
  page: Page,
  tracker: { title: string; path: string },
) => {
  const toolbar = page.locator("header").filter({
    has: page.getByRole("heading", {
      level: 1,
      name: tracker.title,
      exact: true,
    }),
  });
  await toolbar
    .getByRole("button", { name: "Settings", exact: true })
    .press("Enter");
  await expect(page).toHaveURL(tracker.path + "?panel=settings");
};

const overview = (page: Page) =>
  page.getByRole("button", { name: "Back to overview", exact: true }).click();

const invite = async (page: Page, email: string, role: "editor" | "guest") => {
  const field = page.getByPlaceholder("trainer@example.com");
  const form = page.locator("form").filter({ has: field });
  await field.fill(email);
  await form.getByRole("combobox").selectOption(role);
  const [response] = await Promise.all([
    page.waitForResponse((result) => onRpc(result, "invite_tracker_member")),
    form.getByRole("button", { name: "Add", exact: true }).click(),
  ]);
  expect(response.status()).toBe(200);
  await expect(page.getByText(email, { exact: true })).toBeVisible();
};

test("creates, opens, edits, resets, and deletes a tracker and refreshes the list summary", async ({
  page,
  tracker,
}) => {
  await overview(page);
  const card = trackerCard(page, tracker.title);
  await expect(card.getByText("Run 1", { exact: true })).toBeVisible();
  await card.click();
  await addPokemon(page, "Pidgey", "Wing");
  await page.reload();
  await expect(page.getByText("Wing", { exact: true })).toBeVisible();

  await overview(page);
  await expect(
    card
      .getByText("Active", { exact: true })
      .locator("..")
      .getByText("1", { exact: true }),
  ).toBeVisible();
  await card.click();
  await page.getByRole("button", { name: "Reset run", exact: true }).click();
  await saveState(page, () =>
    page.getByRole("dialog").getByRole("button", { name: "Reset run" }).click(),
  );
  await expect(page.getByText("Wing", { exact: true })).toHaveCount(0);

  await overview(page);
  await expect(card.getByText("Run 2", { exact: true })).toBeVisible();
  await card.click();
  await openSettings(page, tracker);
  await page.getByTitle("Delete tracker", { exact: true }).click();
  await page
    .getByRole("button", { name: "Delete permanently", exact: true })
    .click();
  await expect(page).toHaveURL("/");
  await expect(card).toHaveCount(0);
  const { data, error } = await tracker.owner
    .from("trackers")
    .select("id")
    .eq("id", tracker.id)
    .maybeSingle();
  expect(error).toBeNull();
  expect(data).toBeNull();
});

test("keeps custom caps after reload and reset and completes the run using arena caps", async ({
  page,
}) => {
  const owner = await signIn(page, "test@example.com");
  const title = unique("Custom tracker");
  const arenaNames = ["Harbor", "Forest", "Summit"];
  try {
    await page
      .getByRole("button", { name: "New tracker", exact: true })
      .click();
    const dialog = page.getByRole("dialog", { name: "Create your tracker" });
    await dialog.getByRole("button", { name: "Select game version" }).click();
    await dialog.getByRole("button", { name: "Custom", exact: true }).click();
    await dialog.getByRole("button", { name: "Solo", exact: true }).click();
    await dialog.getByLabel("Title", { exact: true }).fill(title);
    await dialog.getByPlaceholder("Name", { exact: true }).fill("Red");
    const arenas = dialog.getByRole("group", { name: "Arena caps" });
    for (const [index, name] of arenaNames.entries()) {
      if (index > 0)
        await arenas.getByRole("button", { name: "Add arena" }).click();
      const row = arenas.getByRole("group", { name: `Cap ${index + 1}` });
      await row.getByLabel("Arena", { exact: true }).fill(name);
      await row
        .getByLabel("Level", { exact: true })
        .fill(String(10 * (index + 1)));
    }
    const rivals = dialog.getByRole("group", { name: "Rival caps" });
    await rivals.getByRole("button", { name: "Add rival" }).click();
    await rivals.getByLabel("Rival", { exact: true }).fill("Mira");
    await rivals.getByLabel("Location", { exact: true }).fill("Northern Cave");
    await rivals.getByLabel("Level", { exact: true }).fill("15");
    await expect(
      dialog.getByRole("checkbox", { name: "Version override" }),
    ).toBeChecked();
    await dialog
      .getByRole("button", { name: "Create tracker", exact: true })
      .click();

    const card = trackerCard(page, title);
    await expect(card.getByText("Custom", { exact: true })).toBeVisible();
    await expect(
      card.getByText("No gyms cleared", { exact: true }),
    ).toBeVisible();
    await card.click();
    await teamAddButton(page).click();
    const addPokemonDialog = page.getByRole("dialog", { name: "Add Pokémon" });
    const location = addPokemonDialog.getByRole("textbox", { name: /Area/ });
    await location.fill("Northern cave");
    await expect(location).not.toHaveAttribute("aria-autocomplete", "list");
    await page.keyboard.press("Escape");
    await expect(addPokemonDialog).toHaveCount(0);
    const cap = (name: string) =>
      page.getByRole("checkbox", { name: `Completed: ${name}` });
    await saveState(page, () => cap(arenaNames[0]).click());
    await page.reload();
    await expect(cap(arenaNames[0])).toBeChecked();
    for (const name of arenaNames.slice(1)) {
      await saveState(page, () => cap(name).click());
    }
    await expect(page.getByRole("progressbar")).toHaveAttribute(
      "aria-valuenow",
      "100",
    );
    await overview(page);
    await expect(card.getByTitle("Completed", { exact: true })).toBeVisible();
    await card.click();
    await page.getByRole("button", { name: "Reset run", exact: true }).click();
    await saveState(page, () =>
      page
        .getByRole("dialog")
        .getByRole("button", { name: "Reset run" })
        .click(),
    );
    await page.reload();
    for (const name of arenaNames) {
      await expect(cap(name)).toBeVisible();
      await expect(cap(name)).not.toBeChecked();
    }
    await expect(page.getByRole("progressbar")).toHaveAttribute(
      "aria-valuenow",
      "0",
    );
    await page.getByRole("button", { name: "Change view" }).click();
    const rivalLabel = "Mira (Northern Cave)";
    const revealRival = page.getByRole("button", { name: "Reveal next rival" });
    await expect(revealRival).toBeVisible();
    await expect(page.getByText(rivalLabel, { exact: true })).toHaveCount(0);
    await saveState(page, () => revealRival.click());
    await expect(page.getByText(rivalLabel, { exact: true })).toBeVisible();
    await expect(cap(rivalLabel)).toBeVisible();
    await page.getByRole("button", { name: "Change view" }).click();
    await saveState(page, () => cap(arenaNames[0]).click());
    await page.getByRole("button", { name: "Edit caps" }).click();
    const editor = page.getByRole("dialog", { name: "Edit caps" });
    const arenaEditor = editor.getByRole("group", { name: "Arena caps" });
    await arenaEditor
      .getByLabel("Arena", { exact: true })
      .first()
      .fill("New Harbor");
    const firstArena = arenaEditor.getByRole("group", { name: "Cap 1" });
    await firstArena.getByRole("button", { name: "Move down" }).click();
    await arenaEditor.getByRole("button", { name: "Add arena" }).click();
    const addedArena = arenaEditor.getByRole("group", { name: "Cap 4" });
    await addedArena.getByLabel("Arena", { exact: true }).fill("Final arena");
    await addedArena.getByLabel("Level", { exact: true }).fill("50");
    const [editResponse] = await Promise.all([
      page.waitForResponse((response) =>
        onRpc(response, "update_tracker_state_with_custom_caps"),
      ),
      editor.getByRole("button", { name: "Save", exact: true }).click(),
    ]);
    expect(editResponse.status()).toBe(200);
    await expect(editor).toHaveCount(0);
    await expect(cap("New Harbor")).toBeChecked();
    await expect(cap("Final arena")).not.toBeChecked();
    await page.reload();
    await expect(cap("New Harbor")).toBeChecked();
  } finally {
    await deleteTestTracker(owner, title);
  }
});

test("enforces invited roles, removal, and anonymous visibility", async ({
  page,
  browser,
  tracker,
}) => {
  const memberContext = await browser.newContext();
  const anonymousContext = await browser.newContext();
  try {
    await openSettings(page, tracker);
    await invite(page, "editor@example.com", "editor");
    await invite(page, "guest@example.com", "guest");

    const member = await memberContext.newPage();
    await configureEnglish(member);
    const editor = await signIn(member, "editor@example.com");
    await trackerCard(member, tracker.title).click();
    await addPokemon(member, "Pidgey", "Wing");
    const { error: visibilityError } = await editor.rpc(
      "set_tracker_visibility",
      {
        p_tracker_id: tracker.id,
        p_is_public: true,
      },
    );
    expect(visibilityError).toMatchObject({
      code: "42501",
      message: "tracker_owner_required",
    });

    const editorRow = page
      .getByRole("listitem")
      .filter({ hasText: "editor@example.com" });
    await editorRow.getByRole("button", { name: /^Remove / }).click();
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Remove", exact: true })
      .click();
    await expect(editorRow).toHaveCount(0);
    await member.reload();
    await expect(
      member.getByText("Tracker not found.", { exact: true }),
    ).toBeVisible();

    await invite(page, "editor@example.com", "guest");
    await member.reload();
    await expect(member.getByText(/You were invited as a guest/)).toBeVisible();
    await expect(teamAddButton(member)).toHaveCount(0);
    const { state, revision } = await readState(editor, tracker.id);
    const { error: guestWriteError } = await editor.rpc(
      "update_tracker_state",
      {
        p_tracker_id: tracker.id,
        p_expected_revision: revision,
        p_state: state,
      },
    );
    expect(guestWriteError).toMatchObject({ code: "42501" });

    const anonymous = await anonymousContext.newPage();
    await configureEnglish(anonymous);
    await anonymous.goto(tracker.path);
    await expect(anonymous).toHaveURL("/");
    await expect(
      anonymous.getByRole("button", { name: "Sign in", exact: true }),
    ).toBeVisible();
    const visibility = page.getByRole("checkbox", {
      name: "Public tracker",
      exact: true,
    });
    for (const isPublic of [true, false]) {
      const [response] = await Promise.all([
        page.waitForResponse((result) =>
          onRpc(result, "set_tracker_visibility"),
        ),
        visibility.press("Space"),
      ]);
      expect(response.status()).toBe(200);
      await expect(visibility).toHaveJSProperty("checked", isPublic);
      await anonymous.goto(tracker.path);
      if (isPublic) {
        await expect(
          anonymous.getByText(/Public tracker: editing is disabled/),
        ).toBeVisible();
      } else {
        await expect(anonymous).toHaveURL("/");
        await expect(
          anonymous.getByRole("button", { name: "Sign in", exact: true }),
        ).toBeVisible();
      }
    }
  } finally {
    await Promise.all([memberContext.close(), anonymousContext.close()]);
  }
});
