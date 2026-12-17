# Changelog

Public changelog for users. Each entry: feedback source → issue → ship time (must be < 24 h from validated feedback).

## [Unreleased]
- 2026-12-17 — Shop pages stay open during a short database outage: product pages are served from cache, and only new orders get a "try again in 2 s" answer. Source: our own outage drill on the production cluster (#86, PR #98), not user feedback. Shipped to prod the same evening.
- 2026-12-17 — Page not found: next to "Silteme" there is now a «Өз бетіңді жаса · Создать свою страницу» button that opens sign-up. Source: team request sent from a phone to our AI pipeline (#94, PR #95, ~8 min from message to PR), not user feedback. In main; goes live with the next web release.
- 2026-12-17 — Public pages: if the page cache refresh after an edit fails, it is now logged and counted, so the team sees it instead of a silently stale page. AI drafts use the current Gemini 3.1 Flash-Lite model (2.0 Flash is retired). Source: engineering review (#61), not user feedback.
- 2026-12-17 — AI page draft: keeps at most 2 emoji in a bio (line breaks preserved) and never uses a price under 100 ₸, even if the text asks for it. Source: golden-set eval (#20), not user feedback.
- 2026-12-17 — Checkout: the selected payment method (Kaspi / Card) now uses the page colour, so it no longer looks like a second "Order" button. Source: design review (#2).
- Project started: specs, contract, CusDev script.
