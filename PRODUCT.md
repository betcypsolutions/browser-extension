# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users
Primary: support and operations staff of the Ulak live-chat product (BetCyp back office, white-label panels). Situation: they spot a problem on a page (the panel itself, a customer site, a back-office screen), capture it, mark it up, and drop it into a team chat so a colleague can act. Speed matters: the capture is part of a conversation, not a document.
Secondary (fully supported): people without a chat account who use the extension as a standalone screenshot tool — capture, annotate, download or copy.

## Product Purpose
A browser extension (Chrome/Edge/Firefox, MV3) that turns "look at this" into a marked-up image inside the right chat in a few seconds. Success: capture → annotate → sent/downloaded without leaving the keyboard, with lossless image quality.

## Positioning
It is wired into Ulak: it knows the user's chat session and channels, can drop the image into the chat composer for confirmation or send it directly, and can attach a diagnostic page context. A generic screenshot tool cannot route into the team's own conversations.

## Operating Context
Opened from the toolbar icon, Alt+Shift+S (region) / Alt+Shift+E (full page) or the context menu. The editor opens in its own window over the work. Three stages: crop (fallback), annotate, pick a chat. Used next to the Ulak panel (dark theme) on work machines, often on Linux/Firefox as well as Chrome.

## Capabilities and Constraints
- Tools: pen, highlighter, arrow, rectangle, ellipse, text, numbered step, redact (opaque box). Colors, stroke widths, undo/redo, full-screen preview, window size toggle.
- Output: lossless PNG; download (meaningful file name), copy, "confirm in chat" or "send directly", multi-chat send, optional note and diagnostic info.
- Optional sensitive-data detection (off by default, Settings).
- Vanilla HTML/CSS/ES modules, no build step, no frameworks; everything shipped lives in `src/`. Element ids and `data-tool` / `data-color` / `data-w` attributes are bound by JS.
- Turkish UI.
- Planned next: select & edit shapes, crop & zoom inside annotate, send summary, redaction suggestions, multi-capture messages.

## Brand Commitments
- Name: Ulak. Icon: rounded square, vivid blue `#0115E8` with an ice-cyan `U` (`src/icons/`).
- Dark theme, consistent with the Ulak panel (user decision, 8 Dec 2026).

## Evidence on Hand
No testimonials, metrics or customer names; do not invent any.

## Product Principles
1. The screenshot is the hero; chrome recedes.
2. Keyboard-first and fast: every action has a shortcut; Enter does the obvious thing.
3. Never lose the image or its quality: download/copy always available, even without a session.
4. Privacy is explicit: hiding means opaque pixels, never cosmetic blur.
