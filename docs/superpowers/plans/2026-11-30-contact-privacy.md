# Contact privacy before public launch

> **For agentic workers:** Use the guarded package and verify the steps with local fixtures.

**Goal:** Keep contact data collection off until the operator supplies the policy and consent text, and record the consent used for each new message.

**Architecture:** Load explicit launch configuration in the server. Serve the legal documents without scripts, gate the existing contact endpoint, and store a consent snapshot linked to each new message without altering historical rows. The public browser only loads local assets; the map and recipe video open as external links on request.

**Tech Stack:** Existing Node.js HTTP server, SQLite, vanilla JavaScript and HTML. No dependencies.

## Steps

- [x] Extend isolated HTTP and render tests. Check that missing config leaves the form closed, missing or stale consent prevents writes, a valid submission retains the exact consent text, and deleting the message removes the evidence. Inspect RED without accessing the operator's data.
- [x] Add the server-side config, public document routes and consent table. Keep credentials, access rules, existing messages and deployment untouched.
- [x] Add footer and contact links, an initially unchecked checkbox, and the form enablement handshake. Replace external embeds with links and use the existing design system.
- [x] Run syntax checks, the full test suite, and isolated desktop/mobile browser checks. Record operator tasks and verified results in README and MAP.
