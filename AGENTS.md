# Agent-Regeln für petri-factorio

Gilt für alle Coding-Agents (Codex liest diese Datei, Claude Code über `CLAUDE.md`).

## Branches: Conventional Branch

- Nie direkt auf `main` arbeiten oder committen; jede Änderung auf einem eigenen Branch.
- Name: `<type>/<beschreibung>`, Typen `feature|feat|bugfix|fix|hotfix|release|chore`,
  nur Kleinbuchstaben, Ziffern und einzelne Bindestriche (Punkte nur in Versionen):
  `^(feature|feat|bugfix|fix|hotfix|release|chore)/[a-z0-9]+([.-][a-z0-9]+)*$`
- Merge nach `main` nur per Fast-Forward (`git merge --ff-only`), Historie bleibt linear.

## Commits: Conventional Commits 1.0.0

```
<type>[(scope)][!]: <beschreibung>

[Body: warum, nicht was]
```

- Typen: `feat`, `fix`, `refactor`, `perf`, `test`, `docs`, `style`, `build`, `ci`, `chore`, `revert`.
- Beschreibung auf Englisch, klein, im Imperativ, ohne Punkt (`feat(ui): isolate a node's neighbourhood on hover`).
- Bisher genutzte Scopes: `ui`, `data`.
- Vor jedem Commit müssen `pnpm test` und `pnpm build` durchlaufen.

## Signieren mit der GitHub-Adresse

Jeder Commit wird per SSH signiert, Autor und Committer ist die GitHub-noreply-Adresse:

- E-Mail: `31573718+r0binius@users.noreply.github.com`
- Signaturschlüssel: `~/.ssh/github.pub` (`gpg.format = ssh`)

Die Identität kommt aus der globalen Git-Konfiguration (Home Manager, `includeIf` je Remote).
Ist sie im Repo nicht aktiv (`git config user.email` ist leer), die GitHub-Konfiguration nur für
den Aufruf einbinden statt etwas am Repo oder an der globalen Konfiguration zu ändern:

```sh
gh_cfg=$(git config --global --get-regexp '^includeif\.hasconfig:remote\.\*\.url:git@github\.com:' | head -1 | cut -d' ' -f2)
GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=include.path GIT_CONFIG_VALUE_0="$gh_cfg" git commit …
```

Nie unsigniert committen (`--no-gpg-sign`, `-c commit.gpgsign=false`), nie Hooks umgehen (`--no-verify`).
Danach prüfen: `git verify-commit HEAD` muss „Good "git" signature for 31573718+r0binius@users.noreply.github.com“ melden.
