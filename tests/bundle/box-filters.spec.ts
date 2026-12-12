import { expect, test, type Page } from "@playwright/test";

const trackerId = "30000000-0000-0000-0000-000000000001";
const filterKey = `boxTypeFilter:${trackerId}`;
const timestamp = "2026-01-01T00:00:00Z";

async function openTracker(page: Page, { solo = false, locale = "en" } = {}) {
  const members = [
    { id: 1, nickname: "" },
    ...(!solo ? [{ id: 4, nickname: "" }] : []),
  ];
  const perPlayer = members.map(() => 0);
  await page.addInitScript((language) => {
    localStorage.setItem("soullink:language", language);
    sessionStorage.setItem("soullink:allowImageLoading", "false");
  }, locale);
  await page.route("**/rest/v1/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    const body = path.endsWith("/trackers")
      ? {
          id: trackerId,
          title: solo ? "Solo filter test" : "Duo filter test",
          player_names: solo ? ["Red"] : ["Red", "Blue"],
          game_version_id: "gen1_rb",
          created_by: "10000000-0000-0000-0000-000000000001",
          created_at: timestamp,
          is_public: true,
          all_pokemon_and_items: false,
          ruleset_id: null,
        }
      : path.endsWith("/tracker_states")
        ? {
            tracker_id: trackerId,
            revision: 1,
            schema_version: 3,
            updated_at: timestamp,
            state: {
              team: [
                {
                  id: "40000000-0000-4000-8000-000000000001",
                  locationSlug: null,
                  members,
                },
              ],
              box: [],
              graveyard: [],
              rules: [],
              levelCaps: [],
              rivalCaps: [],
              stats: {
                runs: 1,
                best: 0,
                top4Items: perPlayer,
                deaths: perPlayer,
                sumDeaths: perPlayer,
                legendaryEncounters: 0,
              },
              fossils: members.map(() => []),
              items: members.map(() => []),
              runStartedAt: 1,
              legendaryTrackerEnabled: true,
              nicknamesEnabled: true,
              hardcoreModeEnabled: false,
              infiniteFossilsEnabled: false,
              megaStoneSpriteStyle: "item",
              rivalCensorMode: "on",
            },
          }
        : [];
    await route.fulfill({ json: body });
  });

  await page.goto(`/tracker/${trackerId}`);
  await page
    .getByRole("button", {
      name: locale === "de" ? "Filter" : "Filters",
      exact: true,
    })
    .click();
}

test("box Auto follows the selected player and clears on All; manual types persist", async ({
  page,
}) => {
  await openTracker(page);
  const players = page.getByRole("group", { name: "Player", exact: true });
  const types = page.getByRole("group", { name: "Filter by type" });
  const auto = types.getByRole("checkbox", { name: "Auto" });
  const fire = types.getByRole("button", { name: "FIRE" });
  const water = types.getByRole("button", { name: "WATER" });

  await players.getByRole("button", { name: "Red", exact: true }).click();
  await auto.press("Space");
  await expect(auto).toBeChecked();
  await expect(fire).toHaveAttribute("aria-pressed", "true");
  await page.reload();
  await expect(auto).toBeChecked();
  await players.getByRole("button", { name: "Blue", exact: true }).click();
  await expect(auto).toBeChecked();
  await expect(fire).toHaveAttribute("aria-pressed", "false");
  await expect(types.getByRole("button", { name: "GRASS" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  expect(
    await page.evaluate(
      (key) => JSON.parse(localStorage.getItem(key)!),
      filterKey,
    ),
  ).toEqual({
    types: expect.arrayContaining(["grass", "water"]),
    playerIndex: 1,
    auto: true,
  });
  await page.reload();
  await expect(auto).toBeChecked();
  await expect(fire).toHaveAttribute("aria-pressed", "false");
  await players.getByRole("button", { name: "All", exact: true }).click();
  await expect(auto).toBeDisabled();
  await expect(auto).not.toBeChecked();
  await expect(water).toHaveAttribute("aria-pressed", "false");

  await water.click();
  await page.reload();
  await expect(water).toHaveAttribute("aria-pressed", "true");
  await players.getByRole("button", { name: "Red", exact: true }).click();
  await expect(auto).not.toBeChecked();
  await expect(water).toHaveAttribute("aria-pressed", "true");
});

test.describe("mobile box filters", () => {
  test.use({
    viewport: { width: 320, height: 844 },
    deviceScaleFactor: 2,
    hasTouch: true,
    isMobile: true,
  });

  for (const solo of [true, false]) {
    const mode = solo ? "Solo" : "Duo";
    test(`${mode} filters fit a phone and Auto uses the expected player`, async ({
      page,
    }) => {
      await openTracker(page, { solo, locale: "de" });
      const panel = page.getByRole("region", { name: "Filter", exact: true });
      const types = panel.getByRole("group", { name: "Nach Typ filtern" });
      const players = panel.getByRole("group", {
        name: "Spieler",
        exact: true,
      });
      const auto = types.getByRole("checkbox", { name: "Auto" });
      const fire = types.getByRole("button", { name: "FEUER" });
      if (solo) {
        await expect(players).toHaveCount(0);
        await expect(auto).toBeEnabled();
      } else {
        await expect(auto).toBeDisabled();
        await players.getByRole("button", { name: "Red", exact: true }).tap();
      }

      await types.getByText("Auto", { exact: true }).tap();
      await expect(auto).toBeChecked();
      await expect(fire).toHaveAttribute("aria-pressed", "true");
      await expect(
        types.getByRole("button", { name: "PFLANZE" }),
      ).toHaveAttribute("aria-pressed", "false");
      await expect
        .poll(() =>
          panel.evaluate((element) => {
            const bounds = element.getBoundingClientRect();
            return (
              bounds.right <= innerWidth &&
              element.scrollWidth <= element.clientWidth &&
              [...element.querySelectorAll("button[aria-pressed]")].every(
                (button) => {
                  const rect = button.getBoundingClientRect();
                  return rect.left >= bounds.left && rect.right <= bounds.right;
                },
              )
            );
          }),
        )
        .toBe(true);
      await expect
        .poll(() =>
          types.evaluate((element) => {
            const chips = [...element.querySelectorAll("button[aria-pressed]")];
            return new Set(
              chips.map((chip) => chip.getBoundingClientRect().top),
            ).size;
          }),
        )
        .toBeGreaterThan(1);

      if (!solo) {
        await players.getByRole("button", { name: "Blue", exact: true }).tap();
        await expect(auto).toBeChecked();
        await expect(fire).toHaveAttribute("aria-pressed", "false");
        await expect(
          types.getByRole("button", { name: "PFLANZE" }),
        ).toHaveAttribute("aria-pressed", "true");
      }

      if (solo) {
        await types.getByRole("button", { name: "Filter zurücksetzen" }).tap();
        await expect(auto).not.toBeChecked();
        await expect(auto).toBeEnabled();
        await expect(fire).toHaveAttribute("aria-pressed", "false");
        await page.reload();
        await expect(auto).toBeEnabled();
        await types.getByText("Auto", { exact: true }).tap();
        await expect(auto).toBeChecked();
      }
    });
  }
});
