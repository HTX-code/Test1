# Editable food brand redesign

> **For agentic workers:** use superpowers:subagent-driven-development or superpowers:executing-plans and keep the checks below tied to actual results.

**Goal:** Replace the public and editorial workspace styling and let administrators change supported appearance settings without editing files.

**Architecture:** Keep the existing public routes, front-end renderers and revisioned CMS. Store an optional, validated `appearance` object in the existing SQLite settings table; do not migrate existing records. Keep uploaded images authoritative over illustrative starter photos.

**Stack:** plain HTML, CSS and JavaScript; Node and SQLite; no new dependencies.

## Work and acceptance

- [ ] Add SQLite round-trip and validation tests in `tests/appearance.test.js`; verify the runtime drops the setting before implementation. Extend `server/validate.js` and `server/db.js` and rerun.
- [ ] Replace public visual system in `css/style.css`, adjust composition in `index.html`, and use `js/main.js` for typed theme settings and the existing image hooks. Keep the catalog, details, recipes, news, contact and custom page contracts.
- [ ] Add `admin/index.html` and `admin/js/admin.js` controls for the new settings and update `admin/css/admin.css`. Keep the existing save/conflict flow and form contracts.
- [ ] Exercise order, visibility, contrast guardrails and appearance save/reload in a real browser on isolated data. Check at desktop and mobile sizes; run `npm run test:all` and `node --test tests/appearance.test.js`.
- [ ] Record decisions and usage in `PRODUCT.md`, `DESIGN.md`, `README.md` and `MAP.md`. Document photo sources and the limits of the editor. Validate the root documents.
