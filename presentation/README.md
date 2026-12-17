# presentation (#36)

* `final_presentation.pdf` — 12-slide, 7-minute defense deck (Product → Architecture & AI pipeline → 1 feature demo: Kaspi checkout + Telegram confirm → Observability, AI On-Call & Load Testing)
* `product-info.md`, `dev-info.md`, `infra-info.md` — concise grader info sheets (≤ 3 pages each)
* `deck.html` + `build-pdf.mjs` — reproducible HTML/CSS source & Chrome headless PDF builder so slides can be regenerated in 2 seconds after live CusDev/cluster numbers arrive:

```bash
node presentation/build-pdf.mjs
```
