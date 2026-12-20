# GLYPHFORGE – So startest du

## Was in diesem Ordner liegt
| Datei / Ordner | Wofür |
|---|---|
| `PROMPT.md` | Die komplette Projektbeschreibung (englisch) – die "Bibel" für Claude Code |
| `CLAUDE.md` | Regeln, die Claude Code bei **jeder** Sitzung automatisch liest (Englisch-UI, GPU zuerst, Arbeitsweise) |
| `reference/` | Deine 4 Beispielbilder + Beschreibung – werden als Presets nachgebaut |
| `_setup/` + `setup.bat` / `setup.sh` | Bringen die Claude-Code-Befehle (`.claude/commands/`) und `.claude/settings.json` an ihren Platz |
| `.claude/settings.json` (nach Setup) | Erlaubt Claude Code Standardbefehle (npm, git, cargo) ohne ständiges Nachfragen |
| `docs/` | Entscheidungs-Log und Benchmark-Tabelle (füllt Claude Code aus) |
| `.gitignore`, `.gitattributes`, `.editorconfig` | Projekt-Grundeinstellungen |

## Voraussetzungen (einmalig installieren)
- **Node.js LTS** (nodejs.org) – Pflicht
- **Git** (git-scm.com) – Pflicht
- **Rust** (rustup.rs) – nur nötig, falls es eine Desktop-App (Tauri) wird. Unter Windows zusätzlich "Visual Studio Build Tools" mit C++. Claude Code sagt dir bei `/kickoff`, was fehlt.
- Aktueller **Chrome oder Edge** (für WebGPU)

## Start
0. **Einmalig `setup.bat` doppelklicken** (unter Linux: `bash setup.sh`).
   Das kopiert die Claude-Code-Befehle und Einstellungen aus `_setup/` nach `.claude/` und `.vscode/`
   (diese versteckten Ordner durfte ich von hier aus nicht direkt anlegen).
1. Terminal in diesem Ordner öffnen:
   ```
   cd C:\Users\assas\Documents\Claude\GLYPHFORGE
   claude
   ```
2. Ersten Befehl eingeben:
   ```
   /kickoff
   ```
   → Claude Code liest alles, prüft deine Umgebung, schreibt `PLAN.md`, richtet das Projekt ein und startet Meilenstein 1 (GPU-Leistungstest).

## Danach immer
| Befehl | Was passiert |
|---|---|
| `/next` | Nächsten Meilenstein bauen + testen |
| `/benchmark` | Leistung messen – entscheidet Browser vs. Desktop-App |
| `/verify` | Alles gegen die Projektbeschreibung prüfen |
| `/status` | Kurzer Stand: Fortschritt, nächste Schritte |

Tipp: Hinter `/next` kannst du Wünsche schreiben, z. B. `/next mach den Matrix-Regen langsamer im Default`.
