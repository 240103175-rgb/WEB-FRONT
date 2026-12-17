# Критерийлер бойынша жағдай және әрі қарай жалғастыру жоспары

Дереккөз: `final-project-requirements.md` (рубрика: Product 30%, Development 40%, Infrastructure 30%).
Жаңартылған: 2026-12-17. Бұл құжат #48 арқылы жүргізіледі.

> ⚠️ Талаптар файлындағы қатаң дедлайн: **17 желтоқсан, 23:59**. Осы уақыттан кейінгі коммиттерді
> автоматты аудит есепке алмайды. Командада дедлайн басқа болса, осы жолды түзетіңіз.

Белгілер: ✅ дайын (кодта бар және тесттелген) · 🟡 код бар, бірақ нақты іске қосу немесе дәлел керек ·
⛔ адам немесе ақылы аккаунт керек · ⬜ басталмаған.

## 0. Ең бірінші: PR-ларды main-ге біріктіру
Feature issue-лар (#8–#21, #42, #44, #22–#24) әлі **ашық тұр**, өйткені PR-лар бір-біріне жиналған
(stacked) және main-ге біріктірілмеген. `Closes #N` тек main-ге merge болғанда жұмыс істейді.

Ретімен merge жасаңыз (әрқайсысында CI жасыл болсын):
1. #37 (chore/1, main-ге)
2. #38
3. #39
4. #40
5. #41
6. #43
7. #45
8. #46
9. #47

Әр merge-тен кейін келесі PR-дың base-ін `main`-ге ауыстырыңыз (GitHub мұны өзі ұсынады). Мұны команда өзі жасайды. Агент main-ге ешқашан push жасамайды.

## 1. Product (30%)
| Критерий | Жағдай | Не істеу керек | Кім |
| --- | --- | --- | --- |
| gstack валидация (#2) | 🟡 құжаттар бар (`docs/product/office-hours.md`, ceo/design/eng review) | gstack-ты founder-мен шын сессияда қайта өткізіп, нәтижесін логтау | Product owner |
| ≥15 Mom Test сұхбаты (#3) | ⛔ скрипт бар, лог бос | 15 нақты Instagram-сатушымен сөйлесу, `cusdev-log.md`-ге жазу (аты-жөнін жасыру) | Product owner |
| CusDev синтезі + kill/pivot (#4) | ⛔ сұхбаттарға байланысты | Сұхбаттан кейін `cusdev-synthesis.md` | Product owner |
| ≥3 AI-era сұраныс/WTP дәлелі (#5, #6) | ⛔ | Fake-door landing + reserve-Pro, 100 cold DM, 5 сатушымен concierge pilot. Нақты сандар | Product owner |
| Anti-wrapper + бәсекелестер (#7) | 🟡 `competitive-teardown.md` бар | Taplink/Linktree/Stan скриншоттары мен бағаларын тексеру | Product owner |
| Unit economics (#35) | 🟡 `unit-economics.md` бағалау ретінде | Нақты трафик/конверсиямен жаңарту | Product + Infra |
| <24 сағаттық итерация | 🟡 CHANGELOG бар | Сұхбаттан келген кері байланыс → issue (`cusdev-feedback`) → 24 сағатта PR | Барлығы |

**Маңызды:** сұхбаттар, қолданушылар мен төлем дәлелдерін ойдан шығаруға болмайды. Бұл бөлімді тек адам жасай алады.

## 2. Development (40%)
| Критерий | Жағдай | Не істеу керек |
| --- | --- | --- |
| Spec/OpenAPI-first, drift gate (#9) | ✅ `openapi.yaml`, `pnpm gen:api`, `check:drift` | — |
| Қолданба фичалары (#10–#21, #42, #44) | ✅ тесттер: API 69, web 10, E2E 6 | Merge (0-бөлім) |
| 10+ GitHub skill (#22) | ✅ 13 skill vendored, inventory | Әр skill-ді нақты қолданып, дәлелін `SKILLS_INVENTORY.md`-ге қосу (қазір 1 vendored + 2 custom «used») |
| 2–3 custom skill (#23) | ✅ 3 skill | load-test-bottleneck-analyzer-ді нақты k6 нәтижесіне қолдану (#33) |
| Orchestrator graph (#24) | 🟡 код + 17 тест, PR #47 | **Бірінші live run:** Linux/WSL, `claude` + `gh` логин. `orch run "…"` → `events.jsonl` → `docs/agents/runs/`, `orch report --out docs/agents/finops.md` |
| Телефоннан dev-ке (#25) | ⬜ | `orchestrator/src/phone/bot.ts`: Telegram long-polling, chat id allowlist, voice → транскрипция, `/approve <id>`, бір уақытта бір run. Issue-ге `phone-triggered` белгісі |
| Prod алерт телефонға (#31) | ✅ код + 6 тест | 9 SLO ережесі (`<2 мин`), Alertmanager → Telegram + read-only AI On-Call Responder (`orchestrator/src/oncall/`), runbooks `RB-01..07`. Кластерде live тексеру қалды |
| ≥3 сыртқы API, resilient | ✅ Telegram, Stripe, Gemini, Resend, S3 (mock/live, retry/timeout) | Live кілттермен dev-те бір рет тексеру |
| Load test 1K→100K (#32, #33) | 🟡 `#32` suite дайын, `#33` кластер күтуде | `load-testing/suite.js` + `k6/browser`, 7 деңгей Little's Law, 4 персона, `run-tier.sh` → bottleneck analyzer. Нақты кластерде іске қосып `REPORT.md` толтыру (#33) |

## 3. Infrastructure (30%)
| Критерий | Жағдай | Не істеу керек | Кім |
| --- | --- | --- | --- |
| `.kz` домен + DNS (#26) | ⛔ | Доменді сатып алу (Vercel Pro арқылы жоспарланған), `prod`, `api`, `dev`, `obs` жазбалары | Infra |
| HTTPS A/A+ | ⬜ | cert-manager немесе Vercel TLS. SSL Labs скриншотын `docs/infra/`-ге қосу | Infra |
| Reverse proxy / Ingress (#28) | ⬜ | ingress-nginx: rate limit, security headers, body size (`infra/otel/k8s/ingress-otel-configmap.yaml` дайын) | Infra |
| ECR+EKS немесе баламасы (#27, #28) | ⬜ `infra/terraform`, `infra/k8s` қаңқасы бар | Terraform: кластер, registry, Postgres, Redis, IAM/OIDC. Helm: probes, requests/limits, HPA, PDB | Infra |
| CI/CD (#29) | ⬜ | GitHub Actions: lint → typecheck → unit → int → contract → drift → e2e → gitleaks/semgrep/trivy → build/push → dev auto deploy → prod (environment approval + rollback). Root `pnpm verify` скрипті (orchestrator T1) | Infra |
| OTel + LGTM (#30) | ✅ код + 8 тест + LGTM стек | API/Worker/Web `traceparent` + RED/USE/SLO дашбордтары + Collector PII redact (`infra/otel/`). Кластерге деплой қалды | Infra |
| Chaos game day ×2, backup-restore, runbook (#34) | 🟡 `RUNBOOKS.md` бар | Нақты кластерде chaos ×2 және backup-restore өткізіп, postmortem жазу | Infra |
| FinOps (#35) | 🟡 | Бұлт шоттары + агенттің `$/feature` (`orch report`) | Infra + AI |

**Vercel туралы ескерту:** Vercel web-ке (Next.js) және доменге ыңғайлы. Бірақ рубрика API/worker үшін
контейнер оркестрациясын (EKS немесе бекітілген балама), HPA/probes және OTel талап етеді. Ұсыныс:
- `web` → Vercel;
- `api` + `worker` + Postgres/Redis → k8s (EKS немесе арзанырақ managed k8s);
- оқытушыдан «approved equivalent» туралы рұқсат алу.

## 4. Тапсыру
| Талап | Жағдай | Не істеу керек |
| --- | --- | --- |
| README (live URL, архитектура диаграммасы, quickstart) | 🟡 | Домен шыққан соң prod/dev URL қосу |
| AGENTS.md / CLAUDE.md | ✅ | — |
| `presentation/final_presentation.pdf` | ✅ 12 слайд (`#36`) | Кластер/CusDev соңғы сандары шыққанда `node presentation/build-pdf.mjs` арқылы жаңарту |
| `presentation/product-info.md` | ✅ (`#36`, ≤3 бет) | Сұхбат нәтижесімен жаңарту |
| `presentation/dev-info.md`, `infra-info.md` | ✅ (`#36`, ≤3 бет) | Кластер load/chaos сандарымен жаңарту |
| Құпиялардың жоқтығы | 🟡 | `gitleaks detect` (бүкіл тарих) іске қосып, нәтижесін `docs/infra/`-ге сақтау |
| `github-link.txt` Moodle-ге | ⬜ | Репоны public қылу, сілтемені `.txt` файлмен жүктеу (комментке емес) |
| Әр өзгеріс белгіленген issue арқылы | ✅ процесс | Ешбір коммит issue-сыз болмасын (`Refs #N`, `Closes #N`) |

## 5. Ұсынылатын рет (агент жасай алатындары ↔ адам жасайтындары)
**Агент (код, қалғандары):**
1. #25 phone bot
2. #29 CI/CD workflows + root `pnpm verify`
3. #28 Dockerfile + Helm
4. #27 Terraform
*(#30 OTel/LGTM, #31 SLO alerts + AI on-call, #32 k6 suite, #36 презентация + info-sheet-тер дайын)*

**Адам (параллель, қазір бастау керек):**
1. 0-бөлімдегі merge тізбегі
2. 15 сұхбат (#3) және WTP тәжірибелері (#5, #6)
3. Домен + Vercel
4. Бұлт аккаунты және кластер
5. Orchestrator-дың бірінші live run-ы (`claude` + `gh`)

**Кластер көтерілгеннен кейін:**
1. Dev/prod deploy
2. TLS A+ дәлелі
3. Load test 7 деңгей (#33)
4. Chaos ×2 (#34)
5. FinOps (#35)
6. Презентацияның PDF-ін соңғы сандармен шығару (#36)
