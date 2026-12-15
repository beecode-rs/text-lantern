# Text Lantern

## Rules

- **Always use the `writing-clean-ts` skill before writing or refactoring any TypeScript code** (services, components, UI, utilities, config, tests — anything in `src/`). Invoke it first and follow its conventions.
- **Use singular names for folders/directories** (e.g., `resource`, not `resources`; `script`, not `scripts`).
- **Always use absolute imports (`#src/...`), never relative imports** (`./` or `../`), for any import within `src/` — including files in the same folder (e.g., `#src/shared/language/languages-raw`, not `./languages-raw`). The `#src/*` alias is a Node subpath import defined in `package.json` `imports` (not tsconfig `paths`), so Node, Vite, and TypeScript all resolve it natively.
- **Every delete button must show a confirmation dialog before deleting** — never delete directly on click. Use `ConfirmDialog` (`#src/renderer/src/component/ui/confirm-dialog`) with a destructive-action message ("... This cannot be undone.") and a verb-matching confirm label (e.g., "Remove", "Clear", "Delete").
- **A new IPC channel takes three edits**: the `TtsApi` member in `src/shared/types.ts`, the `ipcMain.handle` call plus its entry in `handledChannels` in `src/main/controller/ipc-controller.ts`, and the method in `src/preload/index.ts` (typed as `TtsApi`, so `pnpm typecheck` fails until the preload has it).
- **A new sidebar section takes two files**: its id in `Section` and its entry in `ITEMS` in `src/renderer/src/component/sidebar.tsx`, then an import and a `case` in `src/renderer/src/component/settings-section.tsx` (the switch is exhaustive, so `pnpm typecheck` fails until the case exists).
- **Screen state that must survive switching sidebar sections lives in a Zustand store** under `src/renderer/src/store/` (one file per store, e.g. `test.ts`, `preprocessing.ts`), not in component `useState`.
- **A removed settings field stays readable for the migration**: keep it in `LegacySettings` in `src/main/dal/settings-dal.ts` under its on-disk key name, and read it only there, in `config-backup-service.ts` (for backups of older versions) and in the tests that exercise the migration. `_buildSettings` must not write it anymore, so an upgraded `settings.json` comes back without it.

## Commands

- `pnpm typecheck`: typechecks both `tsconfig.node.json` and `tsconfig.web.json`.
- `pnpm test`: runs every `*.contract.yaml` and `*.test.ts` once (no watch) through `vitest.config.contract.ts`.
- `pnpm lint`: prettier check, then eslint, then JSON key order. Run `pnpm lint-fix` first after writing code.
- `pnpm build`: `electron-vite build` into `out/`.
