<h1 align="center">
    <a><img src="public/Soullinktracker-Logo.png" alt="Soullink Tracker" width="200"></a>
  <br>
    Soullink Tracker
  <br>
</h1>

<h4 align="center">
  <b>A real-time Pokémon Soullink & Nuzlocke Tracker - built for streamers, friends and fans of the Nuzlocke genre.</b>
</h4>

<p align="center">
  <a href="https://github.com/joos-too/soullink-tracker/releases"><img src="https://img.shields.io/github/v/release/joos-too/soullink-tracker?style=for-the-badge&color=blue" alt="Release" /></a>&nbsp;
  <img src="https://status.soullink-tracker.de/api/badge/3/uptime?style=for-the-badge" alt="Uptime" />&nbsp;
  <a href="https://github.com/joos-too/soullink-tracker/issues"><img src="https://img.shields.io/github/issues/joos-too/soullink-tracker?style=for-the-badge" alt="Issues" /></a>&nbsp;
  <a href="https://github.com/joos-too/soullink-tracker/stargazers"><img src="https://img.shields.io/github/stars/joos-too/soullink-tracker?style=for-the-badge&color=f5c542" alt="Stars" /></a>&nbsp;
  <a href="https://github.com/joos-too/soullink-tracker/graphs/contributors"><img src="https://img.shields.io/github/contributors/joos-too/soullink-tracker?style=for-the-badge" alt="Contributors" /></a>&nbsp;
</p>

<p align="center">
  <img src="public/screenshots/showcase-dark.png" alt="Tracker Showcase - Dark Mode" height="250" />
  <img src="public/screenshots/overview-dark.png" alt="Tracker Overview - Dark Mode" height="250" />
</p>

## What is Soullink Tracker?

It is an open-source web app for managing Pokémon **Soullink** and **Nuzlocke** runs. You can track your
links/catches, cleared routes, progression, items and more.

You can use it together with friends for organizing your runs, or use it as a streamer, and give access to your moderators for managing and share your progress with your viewers.

## ✨ Features

### Tracking

- **Pokémon linking** - Directly pair Pokémon links and add the catch area
- **Progression & level caps** - Badges/Gyms, Rival battles, and Elite Four, all with provided level caps
- **Evolution handling** - Evolve Pokémon and check for evolution method and requirements inside the Tracker
- **Item Tracker** - Track your found Fossils, Evolution stones, Mega stones, and other items. Reviving a fossil automatically creates a new link

### Collaboration

- **Solo, Duo & Trio** - The Tracker supports Solo-Nuzlocking, up to Trio-Soullink
- **Public / Read-only mode** - Share your tracker with stream viewers or guests, enabling them to inspect your progress
- **Custom rulesets** - Use built-in presets or create and save your own rules, great for streamers, to keep your viewers on the same page
- **Real-time collaboration** - All players see changes instantly, making it very easy to use the tracker together and keep everyone up to date

### Special features

- **Version-awareness** - Official game versions provide regional location suggestions and filter Pokémon and items by game
- **Team management** - Filter, hide and sort your links by type to find the best possible team for you run
- **Wiki integration** - Open your preferred Wiki (PokéWiki, Bulbapedia, PokémonDB) directly from within the Tracker
- **Localization** - Full English and German support

## 🎮 Supported Versions

The tracker provides built-in **arena and rival level caps** for the game versions listed below.

- **Version override** - Enable this option on a tracker with an official game version to use the full Pokémon and item catalogs while keeping that game's level caps and regional location suggestions.
- **Custom trackers** - Choose **Custom** when creating a tracker for a newer game, ROM hack, or fan game. Add and order your arena caps and optional rival caps. Use the pencil in the level-cap widget to edit them later. The version override stays enabled, and locations are entered as free text. Completing all arena caps finishes the run. Resetting the run keeps your cap definitions.

<details>
<summary><b>Version overview</b></summary>

| Generation | Versions                                                                                                                                                          |
| ---------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Gen 1**  | ![Red / Blue](public/screenshots/badges/gen1_rb.png) ![Yellow](public/screenshots/badges/gen1_y.png)                                                              |
| **Gen 2**  | ![Gold / Silver](public/screenshots/badges/gen2_gs.png) ![Crystal](public/screenshots/badges/gen2_c.png)                                                          |
| **Gen 3**  | ![Ruby / Sapphire](public/screenshots/badges/gen3_rusa.png) ![Emerald](public/screenshots/badges/gen3_em.png) ![FR / LG](public/screenshots/badges/gen3_frlg.png) |
| **Gen 4**  | ![Diamond / Pearl](public/screenshots/badges/gen4_dp.png) ![Platinum](public/screenshots/badges/gen4_pt.png) ![HG / SS](public/screenshots/badges/gen4_hgss.png)  |
| **Gen 5**  | ![Black / White](public/screenshots/badges/gen5_bw.png) ![Black 2 / White 2](public/screenshots/badges/gen5_b2w2.png)                                             |
| **Gen 6**  | ![X / Y](public/screenshots/badges/gen6_xy.png) ![OR / AS](public/screenshots/badges/gen6_oras.png)                                                               |
| **Gen 7+** | Custom Trackers                                                                                                                                                   |

</details>

## 🛠 Tech Stack

| Layer        | Technology                           |
| ------------ | ------------------------------------ |
| **Frontend** | React 19 · TypeScript · Tailwind CSS |
| **Backend**  | Supabase · PostgreSQL                |
| **Build**    | Vite                                 |
| **Data**     | PokéAPI · PokéWiki                   |

Hosted deployments: [Supabase setup](supabase/Supabase_Setup.md).

Apply the [Custom Tracker migration](supabase/migrations/20261116120300_custom_trackers.sql) and the [cap editor migration](supabase/migrations/20261116120400_edit_custom_tracker_caps.sql) before deploying the frontend. They calculate custom tracker progress and protect cap definitions from older clients.

## 🤝 Contributing

Contributions are welcome! Check out the **[Contributing Guide](https://github.com/joos-too/soullink-tracker?tab=contributing-ov-file)** for everything you need - local
setup, architecture overview, coding conventions, and how to submit a pull request.

_Have an idea or found a bug? [Open an issue!](https://github.com/joos-too/soullink-tracker/issues)_

## 📝 Credits & Acknowledgments

| Resource                                              | Usage                                          |
| ----------------------------------------------------- | ---------------------------------------------- |
| [PokéAPI](https://pokeapi.co/)                        | Pokémon data (types, evolution chains/methods) |
| [PokéAPI Sprites](https://github.com/PokeAPI/sprites) | Pokémon & badge sprites                        |
| [PokéWiki](https://www.pokewiki.de/)                  | Item version info, Item & rival sprites        |

---

<p align="center">
  <sub>
    Pokémon and all related names and characters are trademarks of their respective owners.<br>
    © 2026 Pokémon. © 1995–2026 Nintendo / Creatures Inc. / GAME FREAK inc.<br>
    This is a fan-made, non-commercial project not affiliated with, endorsed by, or sponsored by any of these companies.
  </sub>
</p>
