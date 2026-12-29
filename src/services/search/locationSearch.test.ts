import { expect, it } from "vitest";
import {
  findLocationByName,
  searchLocations,
  locationMatchesQuery,
} from "./locationSearch";

it("offers regional matches for official games and uses text for custom locations", async () => {
  const official = { gameVersionId: "gen5_bw", locale: "en" } as const;
  expect(await searchLocations("accumula", 10, official)).not.toHaveLength(0);
  expect(findLocationByName("Accumula Town", official)).not.toBeNull();
  for (const gameVersionId of ["custom", "gen5_unknown", undefined]) {
    const options = { ...official, gameVersionId };
    expect(await searchLocations("accumula", 10, options)).toEqual([]);
    expect(findLocationByName("Accumula Town", options)).toBeNull();
    expect(locationMatchesQuery("Höhle am Meer", "hohle", options)).toBe(true);
  }
});
