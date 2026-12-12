import { expect, test } from "@playwright/test";

const trackerId = "30000000-0000-0000-0000-000000000001";
const filterKey = `boxTypeFilter:${trackerId}`;
const timestamp = "2026-01-01T00:00:00Z";

test("box Auto resets on player switch; manual types survive a reload and switch", async ({
  page,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem("soullink:language", "en");
    sessionStorage.setItem("soullink:allowImageLoading", "false");
  });
  await page.route("**/rest/v1/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    const body = path.endsWith("/trackers")
      ? {
          id: trackerId,
          title: "Duo filter test",
          player_names: ["Red", "Blue"],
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
                  members: [
                    { id: 1, nickname: "Bulbasaur" },
                    { id: 4, nickname: "Charmander" },
                  ],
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
                top4Items: [0, 0],
                deaths: [0, 0],
                sumDeaths: [0, 0],
                legendaryEncounters: 0,
              },
              fossils: [[], []],
              items: [[], []],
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
  await page.getByRole("button", { name: "Filters", exact: true }).click();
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
  await expect(auto).not.toBeChecked();
  await expect(fire).toHaveAttribute("aria-pressed", "false");
  expect(
    await page.evaluate(
      (key) => JSON.parse(localStorage.getItem(key)!),
      filterKey,
    ),
  ).toEqual({
    types: [],
    playerIndex: 1,
  });

  await water.click();
  await page.reload();
  await expect(water).toHaveAttribute("aria-pressed", "true");
  await players.getByRole("button", { name: "Red", exact: true }).click();
  await expect(auto).not.toBeChecked();
  await expect(water).toHaveAttribute("aria-pressed", "true");
});
