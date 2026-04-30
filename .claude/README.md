# Outillage Claude Code pour MIP

Ce dossier configure Claude Code pour le projet **My Implant Passport**.

## Skills (`.claude/skills/`)

Skills custom invocables avec `/<skill-name>` ou auto-activées selon le contexte :

| Skill              | Quand l'utiliser                                                                 |
|--------------------|----------------------------------------------------------------------------------|
| `add-route`        | Ajouter un endpoint Express + page React + filtrage rôle (Docteur/Patient/Admin) |
| `audit-security`   | Audit de sécurité ciblé (SQL params, JWT, CORS, uploads, validation)             |
| `db-migration`     | Modifier le schéma MySQL en cohérence avec les conventions existantes            |
| `fix-known-issue`  | Corriger proprement un point précis de la dette technique                        |

## MCP (`.mcp.json` à la racine)

Serveur **MySQL** en lecture seule pour interroger la BDD du projet directement depuis Claude Code.

⚠️ `.mcp.json` est **gitignoré** (il contient un mot de passe). Le template versionné est `.mcp.json.example`.

**Première installation (par dev)** :

1. `cp .mcp.json.example .mcp.json`
2. Renseigner `MYSQL_PASS` (et autres champs si nécessaire) dans `.mcp.json`.
3. Le package `@benborla29/mcp-server-mysql` sera téléchargé automatiquement par `npx -y` au premier lancement.
4. Les opérations d'écriture sont **désactivées** par défaut (`ALLOW_INSERT/UPDATE/DELETE = "false"`). Pour une écriture ponctuelle, passer la variable concernée à `"true"` puis la repasser à `"false"`.
5. Redémarrer Claude Code pour qu'il charge le serveur MCP.

## Settings locaux

`settings.local.json` est ignoré par git — tu peux y mettre tes overrides personnels (permissions auto-acceptées, etc.) sans polluer le repo.
