# AGENTS.md — `docs/`

Project documentation for getglowop, grouped by topic. **Start with `architecture/architecture-design.md`** — it is the design source of truth and wins over the other docs when they conflict.

## Categories

| Folder | What is inside |
|---|---|
| `architecture/` | Design source of truth (`architecture-design.md`) + short production architecture summary |
| `deploy/` | Deployment playbooks, Clerk setup/cutover, secrets rotation, costs, Defender false-positive checklist, businesses/deploy-kits notes |
| `product/` | Partner MCP, device join keys, UI/implementation prompts, improvement regression prompt, complete build plan (`build-plan.md`) |
| `security/` | Customer/vendor security review playbook, zero-trust integration notes, and the Business isolation infographic generation prompt (`isolation-diagram-prompt.md`) |
| `business/` | Entity structure (Augmatic Holdings → product LLCs) and trademark plan |
| `marketing/` | Off-site marketing copy — LinkedIn profile, bio, and post guidance |
| `logs/` | Running history: setup log and improvement tracker |

Each subfolder has its own `AGENTS.md` listing its files.

## Rules for editing docs here

- Use repo-root-relative paths when referring to another doc (for example `docs/deploy/MASTER-deploy-playbook.md`).
- **Never** put secret values in these files. `secrets-inventory.md` is intentionally value-free; it only lists where secrets live and how to rotate them.
- `docs/logs/` files are historical records — append and date updates instead of rewriting history, and fix stale facts in the source-of-truth docs (`architecture-design.md` or code) first.
- When adding a new doc, put it in the matching category and add a one-line entry to that folder's `AGENTS.md` and to the root `AGENTS.md` if it is a key doc.
- Some older docs still mention the `cresculus/getglowop` repo path; the current GitHub origin is `AugmaticHoldings/getglowop`.
