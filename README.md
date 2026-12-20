<p align="center">
  <img src="apps/app-frontend/src/assets/nerinth.svg" width="88" alt="Nerinth logo">
</p>
<h1 align="center">Nerinth</h1>
<p align="center">A monochrome Minecraft Java Edition launcher</p>

## Install on Windows

Go to [Releases](https://github.com/plsfr/nerinth/releases/latest), download **Nerinth-Setup-x64.exe**, then run the installer.

## Changes

- Added Nerinth branding, a white M logo, Windows icons and a matching English NSIS installer. Nerinth uses its own app identifier and data directory.
- Made the desktop interface monochrome, including settings and modal backdrops. Skin previews use the same grayscale palette. The interface uses the upstream font stack and English UI.
- Reduced the left rail to Home, Discover Content, Skin Selector, Settings and Create New Instance. Removed route breadcrumbs from the title bar and centered the brand between the navigation arrows and the running-instance status.
- Removed onboarding, news, ads, subscription promotions, hosting and screenshot views from the launcher. Removed Servers from Discover Content.
- Made catalog search full width with relevance sorting and 50 results per page. Centered pagination above and below the results.
- Enlarged the interactive skin preview, grouped Edit skin and Add skin, and removed the bundled skin gallery, saved-skin list and sign-in prompts from the skin page. Adding a skin applies it to the active Minecraft account.
- Flattened Settings into one list and removed the Language and Social entries and the Sandboxing Beta badge.
- Renamed the Microsoft sign-in window to Sign into Nerinth and improved cancellation and error handling.

## Screenshots

| Home | Discover Content |
| --- | --- |
| [![Home](docs/screenshots/home.png)](docs/screenshots/home.png) | [![Discover Content](docs/screenshots/discover.png)](docs/screenshots/discover.png) |
| **Skin Selector** | **Settings** |
| [![Skin Selector](docs/screenshots/skins.png)](docs/screenshots/skins.png) | [![Settings](docs/screenshots/settings.png)](docs/screenshots/settings.png) |

<details>
<summary>For developers</summary>

Nerinth is a fork of [Modrinth App](https://github.com/modrinth/code). The `0.25.0` release follows [Modrinth App 0.25.0](https://github.com/modrinth/code/releases/tag/v0.25.0). The fork started at [`b3371db`](https://github.com/modrinth/code/commit/b3371db9a385fb0e1ca6973a417a374c98dd5301), seven commits after that tag.

The launcher uses Rust, TypeScript, JavaScript and Vue. The interface is English. See the [build instructions](apps/app/README.md), [launcher license](apps/app/LICENSE), and [upstream copying guidelines](COPYING.md).

</details>
