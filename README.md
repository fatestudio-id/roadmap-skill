# /roadmap

A [Claude Code](https://code.claude.com/docs/en/skills) skill that keeps a one-page roadmap of your project: what is done, what is waiting for you, and what comes next. [Bahasa Indonesia](#bahasa-indonesia)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/preview-dark.png">
  <img src="docs/preview-light.png" alt="Example roadmap for a library app: four stages drawn as capsules and dots, a band of things waiting for the owner, and lists of next steps and dates">
</picture>

The project in the picture is made up.

## Install

Needs Node.js 18 or newer.

```sh
git clone https://github.com/fatestudio-id/roadmap-skill
mkdir -p ~/.claude/skills
cp -r roadmap-skill/skills/roadmap ~/.claude/skills/
```

Or with the [skills CLI](https://github.com/vercel-labs/skills), which needs Node.js 22.20 or newer:

```sh
npx skills add fatestudio-id/roadmap-skill -g -a claude-code
```

Then open your project in Claude Code and type `/roadmap`.

## Commands

| Type | To |
| --- | --- |
| `/roadmap` | Set it up the first time, update it after that |
| `/roadmap palette` | See the palettes: `emerald` (default), `fate`, `orchid`, `coral`, `teal`, `graphite` |
| `/roadmap palette fate` | Use one of them |
| `/roadmap palette #00bb77 #e69500` | Use your own colours for done and waiting |
| `/roadmap logo logo.svg --by "Acme"` | Put your own logo in the "Supported by" block (`logo none` removes it) |
| `/roadmap schedule 7,15,23` | Change when it is refreshed |
| `/roadmap lang id` | Change the language |
| `/roadmap off` | Stop the automatic updates and keep the files |

## How it stays current

There is no cron job and nothing running in the background. Setup adds a short rule with the last update time to your project's `CLAUDE.md`. Each time you give Claude a task, it checks that time against the schedule. If a scheduled time has passed, it updates the page after finishing your task. On days you do not work on the project, nothing runs and no tokens are used.

If git tracks your `CLAUDE.md`, the rule goes into `CLAUDE.local.md` and is kept out of commits, so your team's file is not touched.

## Files in your project

- `.roadmap/data.json`: what the page says. You can edit it by hand.
- `.roadmap/config.json`: name, language, palette, logo and schedule.
- `.roadmap/roadmap.html`: the page, one self-contained file. It is ignored by git, and so is `state.json`, which holds the artifact's version.

If Claude has a tool for artifacts, the page also becomes a claude.ai artifact, and later updates go to the same link. Otherwise, open the HTML file in a browser. The script itself makes no network requests.

## Development

```sh
node --test
```

## Licence

Code: [MIT](LICENSE). The Geist font is under the [SIL Open Font License](skills/roadmap/assets/Geist-OFL.txt). The Fate Studio name and logo are included as the default "Supported by" block; the MIT licence does not cover using them for anything else.

---

## Bahasa Indonesia

Skill Claude Code untuk membuat dan merawat satu halaman roadmap project: apa yang selesai, apa yang menunggu Anda, dan apa yang dikerjakan berikutnya.

**Pasang** (perlu Node.js 18 atau lebih baru):

```sh
git clone https://github.com/fatestudio-id/roadmap-skill
mkdir -p ~/.claude/skills
cp -r roadmap-skill/skills/roadmap ~/.claude/skills/
```

Buka project Anda di Claude Code, lalu ketik `/roadmap`. Perintah lainnya ada di [tabel di atas](#commands).

**Cara halaman tetap terbaru.** Tidak ada cron dan tidak ada yang berjalan di latar belakang. Saat pertama dipasang, skill menambahkan aturan singkat berisi waktu pembaruan terakhir ke `CLAUDE.md` project. Setiap kali Anda memberi tugas, Claude membandingkan waktu itu dengan jadwal (bawaan: 07.00, 15.00, 23.00). Bila jadwalnya sudah lewat, halaman diperbarui setelah tugas Anda selesai. Pada hari project tidak dibuka, tidak ada token yang terpakai.

**Ganti tampilan.** `/roadmap palette` untuk warna, `/roadmap logo logo.svg --by "Nama"` untuk logo di kanan atas, `/roadmap lang id` untuk bahasa Indonesia.
