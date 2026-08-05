// Default text for the AI tools guide, shared by the guide page and the
// assistant so both read the same content. An administrator can edit it on
// /guide, in which case the saved version replaces this default.
export const DEFAULT_GUIDE = `[At a glance]
- Claude (Pro/Max) | Sign in with your company account | -
- Claude Code | Install in the terminal, then sign in with your Claude account | -
- ChatGPT | Sign in with your company account | -
- OpenRouter proxy key | Register a project in the portal → approval → copy from "API Keys" | Business Support
- Anthropic direct API key | Register a project in the portal → approval → copy from "API Keys" | Business Support
- OpenAI direct API key | Register a project in the portal → approval → copy from "API Keys" | Business Support
- Gemini (Google) | Register a project in the portal → approval → GCP project and key issued | Business Support
- Fireflies | Not an API key — you need a workspace seat invitation | Customer Success
- Supabase / Vercel | Development infrastructure, not requested individually | Platform Engineering

[Getting started with this portal]
1. If your project needs to call an AI API directly, register it under "Projects".
2. Once Business Support approves it you will get an email — then copy your division's key from "API Keys".
3. If you cannot wait for approval, use "Emergency issue" on the "API Keys" screen. You only need to give a reason.
4. For tools you simply sign in to, such as Claude Pro/Max, see the section below.
5. If you are not sure what to use, ask the AI assistant in the bottom-right corner.

[Claude (Pro/Max, web and desktop)]
- Access: sign in at claude.ai with the company account you were invited on.
- Best for: writing and summarising documents, research, general work questions. For coding, use Claude Code below.

[Claude Code (terminal coding agent)]
- Install: npm install -g @anthropic-ai/claude-code (or follow the official documentation).
- Sign in: run claude in your terminal and sign in with your Claude Pro/Max account, or use an API key.
- Best for: writing, refactoring and debugging real code. Quick questions are fine in the web app.

[OpenRouter proxy keys]
- Use these when code or an agent has to call a specific model directly. You never receive the company's own
  key — you get a project-scoped proxy key, so if it leaks only that one key has to be revoked.
- Standard process:
  1) Register your project under "Projects" (division, name, description, expected monthly usage).
  2) Business Support approves it, sets a monthly limit and issues the key. You will get an email.
  3) Go to "API Keys" → your division → "Copy" on the issued key. Each copy asks what it is for.
- If you cannot wait: use "Emergency issue" at the bottom of your division's API key screen. Anyone can do
  this — you just have to give a reason, and Business Support reviews it afterwards.

Note: this document is kept up to date by the administrators. Ask them if anything is unclear.`;
