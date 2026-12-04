# VeriVoice Desk — Reliable AI Voice Agent

Built for **PS-01: Build the Most Reliable AI Voice Agent** (GDG on Campus VCET × Dimensity Labs).  
**Understand · Act · Verify · Recover · Improve**

VeriVoice Desk is a production-minded AI clinic appointment voice agent and operations console for **Aarogya Care Clinic**. It handles natural English and Hinglish calls with real-time streaming audio & barge-in, answers questions strictly from an approved Knowledge Base, executes verified end-to-end workflows (**Book, Reschedule, Cancel + SMS Confirmation Outbox**) through a **Model Context Protocol (MCP) JSON-RPC 2.0** tool bus, recovers gracefully from slot contention and API timeouts without duplicate bookings or false confirmations, tracks **Cost per Successfully Resolved Call**, and implements the **Signature Innovation Track: Operator-Approved Self-Improving Voice Agent**.

---

## Modular 6-Layer Architecture

1. **Caller Interface & Audio (`src/components/VoiceDeskView.tsx`)**
   - Browser Web Audio microphone capture, real-time Canvas waveform, RMS voice activity detection (VAD) for automatic barge-in, manual Interrupt button, and progressive 24kHz PCM playback.
2. **Speech Input — STT + VAD (`server/voiceAgent.ts`, `server/providers.ts`)**
   - Swappable between **Gemini 3.5 Transcribe** (English + Hinglish noisy speech) and **Browser Streaming Web Speech STT**.
3. **Agent Orchestration & Routing (`server/voiceAgent.ts`, `server/metrics.ts`)**
   - Adaptive LLM routing (`gemini-3.1-flash-lite` for routine FAQs vs. `gemini-4-hydrogen` with `ThinkingLevel.LOW` for multi-step workflows/Hinglish), confirmation gates before destructive writes, and automatic multi-turn **Context Compression**.
4. **Knowledge & Tool Execution via MCP (`server/mcp.ts`, `server/db.ts`)**
   - Standards-compliant **MCP JSON-RPC 2.0** server (`POST /api/mcp`) exposing 8 clinic tools (`search_knowledge`, `list_slots`, `verify_caller`, `get_my_appointments`, `book_appointment`, `reschedule_appointment`, `cancel_appointment`, `handoff_to_human`).
   - Deterministic transactional persistence (`data/clinic-db.json` with atomic write-and-rename), salted `scrypt` PIN hashing, masked phone logging, idempotency deduplication, and verified-only SMS confirmation outbox.
5. **Speech Output — Streaming TTS (`server/voiceAgent.ts`, `POST /api/voice/tts-stream`)**
   - Swappable between **Gemini 3.8 Flash-Lite TTS Streaming 24kHz PCM (SSE)**, **Unary WAV**, and **Browser Local SpeechSynthesis**, backed by a fixed-phrase audio cache and `< 50 ms` `AbortController` + `AudioBufferSourceNode.stop()` barge-in cancellation.
6. **Quality, Observability & Self-Improvement (`server/testSuite.ts`, `server/improver.ts`, `server/metrics.ts`)**
   - Automated **T01–T10 Simulated Caller Regression Suite** verifying database rows directly.
   - Live **Cost & Latency Analytics** computing **Cost per Successfully Resolved Call**, P50/P95 turn latency, and Target vs. Actual compliance against all 5 challenge SLA benchmarks.
   - **Self-Improving Gap Analyzer** that clusters escalated transcripts, drafts a KB patch + auto-generated regression test, validates in sandbox, and requires explicit **human operator approval** with one-click **KB version rollback**.

---

## Latency & Cost Optimizations

- **Adaptive Model Routing**: Routine factual turns (hours, location) route to `gemini-3.1-flash-lite` (50% lower input/output token cost and faster time-to-first-token), while verification, Hinglish, and booking workflows route to `gemini-4-hydrogen` with `ThinkingLevel.LOW`.
- **Streaming PCM Audio & Fixed-Phrase Cache**: `POST /api/voice/tts-stream` streams 24kHz L16 PCM chunks progressively over SSE so audio begins immediately rather than waiting for full synthesis. Repeated greetings and standard clinic confirmations are served from an in-memory cache at `$0` TTS cost.
- **Context Compression & Prompt Caching**: Calls exceeding 6 turns automatically compress older history into a concise context summary while keeping the latest turns verbatim, curbing token growth while preserving workflow accuracy.
- **Pluggable Provider A/B Swapping**: Operators can hot-swap STT, LLM routing, TTS streaming/local engines, context compression, and fixed-phrase caching at runtime via **Self-Improve & MCP → Pluggable Provider Swapper** (`PATCH /api/providers`).

---

## Setup & Verification

### Prerequisites
- Node.js 20+
- `GEMINI_API_KEY` set in environment (configured automatically in AI Studio Secrets or local `.env`)

### Commands
```bash
npm install
npm run dev          # Starts full-stack Express + Vite server on http://localhost:3000
npm run lint         # TypeScript strict type-check (tsc --noEmit)
npm run build        # Production client bundle
npx tsx --test server/clinic.test.ts   # Runs all 11 unit tests + T01–T10 regression suite
```

### Demo Caller Credentials (Sandbox)
| Patient | Registered Phone | 4-Digit PIN | Masked Log Output |
| :--- | :--- | :--- | :--- |
| Priya Sharma | `9820144102` | `4821` | `***-4102` |
| Arjun Mehta | `9819205518` | `7390` | `***-5518` |
| Sneha Joshi | `9833418824` | `2468` | `***-8824` |
