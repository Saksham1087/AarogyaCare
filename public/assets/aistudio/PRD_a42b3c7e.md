# PRD: Reliable AI Voice Agent

**Event:** Mini Hackathon, AI Voice Agent (PS-01), GDG on Campus VCET, brought by Dimensity Labs
**Source:** https://gdg-vcet.vercel.app/challenge
**Submission deadline:** 5 December, 11:59 PM IST
**Submit:** https://forms.gle/jZaEh8n4NYMNFtok6

> Sections 1–11 come from the challenge page. Sections 12–18 are a **proposed** design and plan; change them to fit your team. Nothing here is built or measured yet.

---

## 1. Event Overview

| Item | Detail |
|---|---|
| Team size | 1–4 |
| Prizes | Cash prizes for 3 winning teams |
| Careers | Top 25 shortlisted get a direct paid internship interview opportunity |
| Theme | Understand · Act · Verify · Recover · Improve |
| Headline metric | Cost per Successfully Resolved Call |

## 2. Problem Statement

Build an AI voice agent that talks naturally with callers, understands intent, and handles tasks such as appointment booking and related queries, while staying fast, reliable and cost-effective.

It must be production-minded, not just a chatbot that speaks. It retrieves accurate business information, runs real workflows through APIs, verifies success, recovers from errors and hands off to a human with context. It must never invent information or claim success without backend confirmation.

## 3. Product Principles

| Principle | Meaning |
|---|---|
| Understand | Speech, intent, barge-in, multi-turn context |
| Act | Query approved knowledge; run booking, rescheduling and cancellation APIs |
| Verify | Confirm backend success before speaking; zero false confirmations |
| Recover | Handle API timeouts, unavailable slots, failed transfers |
| Improve | Measure latency and cost per resolved call; regression-test edge cases |

## 4. Functional Requirements

| ID | Capability | Requirement |
|---|---|---|
| FR-1 | Voice and barge-in | Inbound voice (telephony or browser WebRTC), streamed responses, stops immediately when interrupted |
| FR-2 | Knowledge and intent | Answers from approved sources (RAG/docs) without unsupported claims |
| FR-3 | Workflows | At least 3 end-to-end workflows backed by deterministic APIs and database persistence |
| FR-4 | Safety and identity | Verify identity before modifying records; confirm before destructive changes; no unconfirmed success claims |
| FR-5 | Handoff and recovery | Escalate with a concise call summary; clear fallback on timeout or failed transfer |
| FR-6 | Observability | Track turn latency and token/TTS usage; compute cost per resolved call; logs and traces |
| FR-7 | MCP | Able to call Model Context Protocol tools to securely receive context and share structured data |

## 5. Reference Architecture (suggested by organisers)

| Layer | Role | Suggested |
|---|---|---|
| Caller interface and audio | Audio and session lifecycle | Browser WebRTC, phone/SIP gateway |
| Speech input | Recognition, VAD, turn detection | Deepgram or equivalent streaming STT + VAD |
| Orchestration | Intent, state, policy, model routing | LiveKit Agents, Pipecat or custom |
| Knowledge and tools | Facts and backend actions | RAG/document store; booking, CRM, messaging APIs |
| Speech output | Streaming audio with barge-in | Cartesia, ElevenLabs or equivalent |
| Quality and observability | Traces, evaluation, latency, cost | Transcripts, tool logs, regression suite, cost tracker |

Also suggested: a fast general LLM with an optional stronger model for complex turns, and PostgreSQL with mock calendar, CRM and messaging APIs.

## 6. Deliverables

- [ ] Working voice agent with live or recorded demo
- [ ] Source repository with clear setup instructions
- [ ] Working business knowledge base and connected sandbox tools
- [ ] At least three complete workflows
- [ ] Simulated caller test suite, plus at least one failure and recovery shown
- [ ] Performance and cost report, including cost per resolved call
- [ ] Short architecture explanation with latency and cost optimisations

## 7. Performance Targets (suggested)

| Metric | Target |
|---|---|
| Task completion across main scenarios | ≥ 85% |
| False booking confirmations | 0 (critical failure) |
| Unsupported hallucinations (out-of-knowledge questions) | ≤ 2% |
| P95 turn latency (end of user turn to first agent audio) | ≤ 2.0 s |
| Transfer success with context summary | ≥ 98% |

## 8. Judging Criteria

| Criterion | Weight | What is assessed |
|---|---|---|
| Conversation quality | 20% | Naturalness, listening, turn-taking, barge-in, experience |
| Task completion | 20% | Workflows and queries finish accurately, verified by backend |
| Cost efficiency | 15% | Cost per call and per resolved call; caching, routing, context compression |
| Latency | 15% | Time to first audio and response time with streaming pipelines |
| Reliability and recovery | 10% | Tool success, timeout and transfer recovery, continuity |
| Integration flexibility | 10% | API design, modularity, swappable providers and tools |
| Security and operations | 5% | Identity checks, authorisation, privacy, audit, safe deployment |
| Zero to Hero workshop attendance | 5% | Verified attendance in the Dev to Cloud sessions |

## 9. Required Test Scenarios and Acceptance Criteria

The scenarios are from the page; the pass conditions are proposed.

| ID | Scenario | Pass condition |
|---|---|---|
| T01 | Business-hours question | Correct answer from the knowledge base |
| T02 | Question not in the knowledge base | Says it does not know; offers handoff |
| T03 | Book a valid slot | Database row exists before confirmation is spoken |
| T04 | Slot taken before commit | No booking claimed; alternatives offered |
| T05 | Reschedule | Identity verified, change confirmed, old slot released |
| T06 | Barge-in | Audio stops promptly and new input is handled |
| T07 | Background noise or Hinglish | Intent captured, or a clarifying question asked |
| T08 | Asks for a human; human unavailable | Summary sent; callback fallback offered |
| T09 | API timeout | Honest status, safe retry, no false success |
| T10 | Access to another customer's data | Refused and logged |

## 10. Bonus: Self-Improving Voice Agent (Grand Prize differentiator)

1. Analyse failed or escalated transcripts
2. Group recurring gaps into themes
3. Recommend a new skill or knowledge-base fix
4. Generate a regression test
5. Validate a draft configuration
6. Require human operator approval before deploying

Never silently overwrite production behaviour, and keep rollback ready.

## 11. Out of Scope / Not Stated on the Page

The page does not specify the business domain, prize amounts, allowed budget, demo video length, repository visibility, or the year of the deadline beyond "5th December". Check the submission form or ask the organisers.

---

## 12. Proposed Product Scope

**Domain:** appointment desk for a small clinic, using made-up data.
**Users:** callers (book, change, cancel, ask) and an operator (handoffs, logs, approvals).
**Channel:** browser WebRTC, which avoids telephony setup.
**Languages:** English, with basic Hinglish.

**Non-goals:** payments, medical advice, real patient data, outbound calling.

## 13. Proposed Stack

- Runtime: LiveKit Agents (Python)
- STT: Deepgram streaming, with Silero VAD and turn detection
- LLM: a fast, low-cost model by default; a stronger one for ambiguous turns
- TTS: Cartesia
- Backend: FastAPI and PostgreSQL
- Knowledge: small document set; inline it if short, otherwise pgvector
- Tools: booking functions exposed through an MCP server
- Frontend: React page with call button, live transcript and metrics

```
Browser (WebRTC) -> VAD + STT -> Orchestrator -> TTS -> Browser
                                   |-- Knowledge base
                                   |-- MCP server -> FastAPI -> PostgreSQL
                                   |-- Logs, cost and latency tracker
```

Check current provider free-tier limits and prices before committing.

## 14. Proposed Data Model and Tools

**Tables:** `customers(id, name, phone, pin_hash)`, `slots(id, starts_at, status)`, `appointments(id, customer_id, slot_id, status)`, `call_logs(id, transcript, outcome, cost, latency)`, `handoffs(id, call_id, summary, status)`

| Tool | Verification needed | Confirmation needed |
|---|---|---|
| `search_knowledge(query)` | No | No |
| `list_slots(date)` | No | No |
| `verify_caller(phone, pin)` | — | No |
| `book_appointment(slot_id, idempotency_key)` | Yes | Yes |
| `reschedule_appointment(id, slot_id)` | Yes | Yes |
| `cancel_appointment(id)` | Yes | Yes |
| `handoff_to_human(summary)` | No | No |

**Rules**
- The backend, not the model, enforces authorisation; customer ID comes from the verified session.
- Slot booking is a single atomic transaction.
- Success is spoken only after a response containing a committed record ID.
- After a write timeout, check status by idempotency key before retrying.

## 15. Non-Functional Requirements

- P95 turn latency ≤ 2.0 s: stream every stage, use short replies and a brief filler during slow tools
- Secrets in environment variables; PINs hashed; phone numbers masked in logs
- STT, LLM, TTS and tools behind interfaces so providers can be swapped
- Every tool call logged with call ID, duration and result

## 16. Cost and Latency Measurement

- Call cost = STT minutes + LLM tokens + TTS characters + media/telephony + infrastructure share
- **Cost per Successfully Resolved Call = total cost of all calls ÷ number of verified resolved calls**
- Resolved = caller's goal completed and confirmed by the backend; state how you count handoffs
- Optimisations: model routing, prompt caching, cached audio for fixed phrases, context summarisation, concise replies

## 17. Delivery Plan (deadline day)

| Time (IST, 5 Dec) | Goal |
|---|---|
| Morning, to 12:00 | Voice loop with barge-in; database and booking API |
| 12:00–16:00 | Three workflows, verification, knowledge base, MCP |
| 16:00–19:00 | Handoff, timeout handling, T01–T10 |
| 19:00–21:00 | Metrics, cost report, README, architecture note |
| 21:00–22:30 | Record demo including one failure and recovery; submit |

**If time runs short, cut in this order:** bonus loop, telephony, pgvector, dashboard polish. Keep the three workflows, verification, recovery, tests and report.

## 18. Risks

| Risk | Mitigation |
|---|---|
| False confirmation | Template success messages from the API response |
| High latency | Same-region services, streaming, fast model |
| Provider limits | Test keys early; keep a fallback provider |
| Noisy or Hinglish speech | Confirm names, dates and times back to the caller |
| Live demo failure | Submit a recorded demo |
