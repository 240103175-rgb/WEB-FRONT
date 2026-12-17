# Changelog

Public changelog for users. Each entry: feedback source → issue → ship time (must be < 24 h from validated feedback).

## [Unreleased]
- 2026-12-17 — Public pages: if the page cache refresh after an edit fails, it is now logged and counted, so the team sees it instead of a silently stale page. AI drafts use the current Gemini 3.1 Flash-Lite model (2.0 Flash is retired). Source: engineering review (#61), not user feedback.
- 2026-12-17 — AI page draft: keeps at most 2 emoji in a bio (line breaks preserved) and never uses a price under 100 ₸, even if the text asks for it. Source: golden-set eval (#20), not user feedback.
- 2026-12-17 — Checkout: the selected payment method (Kaspi / Card) now uses the page colour, so it no longer looks like a second "Order" button. Source: design review (#2).
- Project started: specs, contract, CusDev script.
