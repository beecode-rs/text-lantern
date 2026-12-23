# Releasing

Text Lantern releases are tag-driven. The workflow lives at
`.github/workflows/release.yml`.

From `main` (after merging what you want to ship):

```bash
pnpm release-fix   # or release-feature / release-breaking
```

That bumps `package.json`, commits, tags `v<version>`, and pushes. GitHub
Actions then runs the quality gate (typecheck, lint), builds the macOS, Linux,
and Windows installers — failing if the tag does not match the package version
— and publishes them to the
[Releases](https://github.com/beecode-rs/text-lantern/releases) page with
auto-generated notes. The workflow can also be run manually ("Run workflow")
as a dry run that builds everything without creating a release.

## macOS build runner

The macOS job runs on the organization's self-hosted Mac (label `beecode-mac`),
shared by the `beecode-rs` apps. Start it before releasing and stop it with
`Ctrl+C` once the runs finish:

```bash
cd ~/actions-runner && ./run.sh
```

It runs one job at a time. While it is offline the job stays queued (GitHub
cancels it after 24 hours). To build without the Mac, run the workflow manually
and pick a hosted label in the `mac_runner` input; tag pushes always use
`beecode-mac`.

## Artifacts per platform

| Platform | Artifact | Built by |
|---|---|---|
| macOS | `Text-Lantern-<version>-universal.dmg` | `pnpm dist-mac` |
| Linux | `Text-Lantern-<version>.AppImage`, `text-lantern_<version>_amd64.deb` | `pnpm dist-linux` |
| Windows | `Text-Lantern-Setup-<version>.exe` (NSIS) | `pnpm dist-win` |

Installers are unsigned (no code signing yet — see the
[README feature status](../../README.md#feature-status)); macOS users need the
Gatekeeper workaround and Windows users the SmartScreen bypass described in the
[README](../../README.md#download--install).
