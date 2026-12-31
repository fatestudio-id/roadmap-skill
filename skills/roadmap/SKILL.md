---
name: roadmap
description: Creates and maintains a one-page visual roadmap for the current project (stages drawn as dots and capsules, what is waiting for the owner, what is next, key dates) and keeps it current on a schedule without cron or a watcher, by adding a small rule to the project's CLAUDE.md. Use when the user types /roadmap, asks for a roadmap or project status page, wants to update it, or wants to change its palette, logo, language or schedule. Also use when a project rule reports that the roadmap is DUE.
argument-hint: "[update | palette <name> | logo <file> | schedule 7,15,23 | off]"
license: MIT
allowed-tools: Bash(node "${CLAUDE_SKILL_DIR}/scripts/roadmap.mjs" *)
---

# Roadmap

One page that tells a project owner where things stand. A script does everything mechanical; you decide what the page says.

Script (Node 18+, no dependencies): `node "${CLAUDE_SKILL_DIR}/scripts/roadmap.mjs" <command> --dir "<project folder>"`

If the project's rule (the "Roadmap page" section in `CLAUDE.md` or `CLAUDE.local.md`) already holds a `--dir`, use that same folder. It can be below the folder this session works in.

If `${CLAUDE_SKILL_DIR}` was not replaced with a path, use the folder this file is in.

## What to do

Arguments: `$ARGUMENTS`

| Argument | Do |
| --- | --- |
| none | Run `check`. `NOT SET UP`: **Set up**. Otherwise: **Update**, even when it says `OK`, because the user asked. |
| `update` | **Update** |
| `palette`, `palette <name>`, `palette <#done> <#waiting>` | Run the same command. With no name it lists the choices: show them and let the user pick. Quote hex colours in the shell (`"#00bb77"`), or `#` starts a comment. Pass on any warning it prints. Then **Show the page**. |
| `logo <file> [dark file] [--by "Name"]`, `logo default`, `logo none` | Run the same command. This is the "Supported by" block at the top right. Then **Show the page**. |
| `schedule <times> [--timezone <tz>]` | Run the same command |
| `lang <code>`, `name <text>`, `footer <text>` | `set lang <code>` and so on. For a new language, translate `data.json` as well. Then **Show the page**. |
| `off` | Run the same command. It removes the project rule and keeps the files. |

If the user describes what they want in words ("make it blue", "update it twice a day"), map it to one of these.

## Set up

1. Choose the project folder: the folder this session works in. If it holds several repositories that make up one product, use the folder above them.
2. Run `init --name "<product name>" --lang <language the user writes in>`. Add `--timezone <tz>` if the machine's timezone is not the user's. The default schedule is 07:00, 15:00 and 23:00.
3. Read what the project already says about its plan: PLAN, ROADMAP, TODO and README files, open issues if they are easy to reach, and recent `git log` titles. If there is no plan anywhere, ask the user for the stages instead of making them up.
4. Write `.roadmap/data.json` (format below).
5. Run `build`, then **Show the page**.
6. Tell the user where the page is, which file the rule went into, and the schedule.

`init` puts the rule in `CLAUDE.md`, or in `CLAUDE.local.md` when git tracks `CLAUDE.md`, since the rule holds a personal path and a time that changes often. Do not move it into a tracked file.

## Update

1. Read the last update time with `status`. Look at what changed since then: `git log --since="<time>" --format="%h %s"` in each repository of the project, plus decisions the user made in this conversation. Titles are usually enough; do not read whole diffs.
2. Edit `.roadmap/data.json` only where something changed. Remove dates that have passed.
3. Run `build`, then **Show the page**. Do this even when nothing changed, so the time on the page is right.

Updating needs no approval. Follow the project's own rules about commits.

## Show the page

1. **If you have a tool that creates artifacts** (claude.ai pages), use it with `.roadmap/roadmap.html` as `index.html`. When `status` shows `artifact.url`, update that same artifact, giving `artifact.version` as the base version if the tool asks for one; never create a second one. If the version is refused, fetch the current version and try again.
2. **Otherwise**, or when creating the first artifact is declined or fails, the page is the local file `.roadmap/roadmap.html`. It is self-contained and opens in any browser.
3. Only after that succeeded, run `done` for a local file, or `done <version> --url <artifact url>` for an artifact. If an existing artifact could not be updated, do not run `done`: say so, and the next check will ask again.

Do not send the page anywhere else unless the user asks.

## data.json

```json
{
  "headline": "Two stages are live. Now preparing the beta.",
  "summary": "One or two sentences on what works today and what is left.",
  "stages": [
    { "name": "Foundation", "when": "Done 3 March", "items": [["Accounts and sign-in", "done"], ["Data backup", "done"]] },
    { "name": "Beta", "when": "Planned for May", "items": [["Import from a spreadsheet", "doing"], ["Terms checked by a lawyer", "waiting"], ["Open sign-up", "todo"]] }
  ],
  "waiting": [["Terms checked by a lawyer", "Send the draft and tell me what to change."]],
  "next": ["Finish the spreadsheet import"],
  "dates": [["1 May", "Beta opens"]],
  "recent": [["28 Apr", "Backup runs every night"]],
  "later": ["Mobile app"]
}
```

- Statuses: `done`, `doing`, `waiting` (only the user can move it forward), `todo`. Mark something `done` only when there is proof: it is merged, deployed or tested.
- `headline`: the state of the project in one short line, not a slogan. Rewrite it when the state changes.
- Items: 3 to 12 per stage, each a few words the owner understands. No file names, commit hashes or jargon.
- `waiting`: what the user has to do, and why or how. Every entry should match a `waiting` item in a stage.
- `recent`: at most 6, newest first. `next`: at most 5.
- An empty list hides its section. The first stage with work under way opens by itself; `"open": true` on a stage overrides that.
- Never include secrets, customer or personal data, or private addresses. The page may be shared.
- Write in the page's language. English and Indonesian labels are built in. For any other language, add `labels` to `.roadmap/config.json` with these keys: `roadmap, supported, updated, done, doing, waiting, todo, of, hint, next, dates, recent, later` (`of` looks like `{done} of {total}`).
