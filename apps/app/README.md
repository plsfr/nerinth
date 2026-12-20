# Nerinth

Nerinth is a monochrome Minecraft Java Edition launcher forked from [Modrinth App](https://github.com/modrinth/code) at `b3371db`. Discover Content uses the upstream catalog API. See [LICENSE](LICENSE) and the [upstream copying guidelines](../../COPYING.md).

## Development

### Pre-requisites

Before you begin, ensure you have the following installed on your machine:

- [Node.js](https://nodejs.org/en/)
- [pnpm](https://pnpm.io/)
- [Rust](https://www.rust-lang.org/tools/install)
- [Tauri](https://v2.tauri.app/start/prerequisites/)

### Setup

Follow these steps to set up your development environment:

```bash
pnpm install
pnpm app:dev
```

You should now have a development build of the app running with hot-reloading enabled. Any changes you make to the code will automatically refresh the app.

### Windows x64 release

Install a JDK 17 and the Visual Studio C++ Build Tools with a Windows SDK. Set `JAVA_HOME` to the JDK directory. From the repository root, copy `packages/app-lib/.env.prod` to `packages/app-lib/.env` and run the following commands.

```powershell
$env:SQLX_OFFLINE = 'true'
pnpm install --frozen-lockfile
pnpm --dir apps/app run build --bundles nsis
```

The executable is built in `target/release`. The NSIS installer is built in `target/release/bundle/nsis`.
