# Developer documentation

Start with [CLAUDE.md](../CLAUDE.md) at the repository root for the short version.

| Document | What it covers |
| --- | --- |
| [architecture.md](architecture.md) | Stack, repository layout, main/renderer split and IPC, stores, the saving model, startup, error handling, build and release |
| [features.md](features.md) | Each feature in detail: books, workspace, chapter list, editor, spelling, grammar, find, overview, characters, plan, lore, map, export, settings |
| [ai-reader.md](ai-reader.md) | The AI reader: the read-only rule and its guards, the read flow, triggers, context trimming, merging, undo, providers, cost |
| [data-format.md](data-format.md) | The book folder on disk, ids, field provenance, app settings, compatibility rules |
| [guidelines.md](guidelines.md) | Product principles and code rules: architecture, TypeScript, React, errors, dependencies, tests, PRs |
| [workflows.md](workflows.md) | Commands, test hooks, recipes (new IPC call, field, entity kind, module, setting, language, release), PR checklist |

Keep these files true: when a change makes a statement here wrong, fix the statement in the same PR.
