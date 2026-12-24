# Business isolation infographic — generation prompt

Paste the **Master prompt** into an image-generation model (GPT Image, Gemini / Nano Banana, Ideogram, Midjourney v7, Grok Imagine) or hand it to a designer to produce the hero infographic for the **Business isolation** section of `/security/tenant-isolation`.

It must produce a **technical architecture diagram with a real flow** — devices → encrypted transit → request gate → isolated datastore → dashboards — **not** a screenshot of the webpage and **not** a grid of UI cards.

Current on-site version: inline SVG in `security/tenant-isolation/index.html`, plus standalone `assets/security-isolation-infographic.svg` and `assets/security-isolation-infographic.png` (2400×1400).

---

## Master prompt (paste as-is)

```text
Create a single, genuine technical infographic — an end-to-end architecture diagram titled "How one request stays inside one business." — explaining how a multi-tenant SaaS called GLOW Ops keeps each customer business isolated.

FORMAT
- 12:7 landscape canvas, 2400 × 1400 px, crisp vector-clean output, pure white background (#FFFFFF), generous outer margins.
- Flat editorial schematic style: thin dark line-work, rounded rectangles, simple geometric icons, filled coral/lime status accents. No photographs, no 3D renders, no gradients, no drop-shadow blur, no browser chrome, no webpage mockup, no UI screenshot, no grid of cards, no sticky-note callouts.

STYLE / BRAND
- Palette: ink near-black #0D130B for lines and headings; secondary text #39422F; muted labels #6A7460; soft off-white panels #FCFCF9 with hairline borders rgba(27,31,23,0.10); electric lime #D9F27B for highlights and the Business B badge; deep olive #6F7A12 for micro-labels; dark charcoal #1B1F17 for security wall bands; pale red #FBF1EF with text #8F201B for blocked/denied states.
- Typography: Archivo (clean geometric grotesk) for headings and labels; IBM Plex Mono, uppercase and letter-spaced, for micro-labels, column headers, table keys and monospace IDs. Keep real text clean, left-aligned, evenly spaced, never overlapping, never clipped.

COMPOSITION — one horizontal flow, left to right, split into two parallel tenant lanes (Business A on top, Business B below) with a continuous centerline dashed boundary between the lanes:
1) COLUMN "DEVICES" — two stacked rounded device nodes.
   - Top node: dark circular badge "A", title "Business A", subtitle "2 devices", and two rows with tiny laptop/desktop line icons: "Laptop · A-1042" and "Desktop · A-2047".
   - Bottom node: lime circular badge "B", title "Business B", subtitle "2 devices", rows "Laptop · B-3310" and "Laptop · B-3311".
   - A horizontal dashed rule between the two nodes, labelled in small mono caps: "BOUNDARY — CHECKED ON EVERY REQUEST".
2) COLUMN "IN TRANSIT" — each lane has a clear arrow from its device node to the gate, with a small rounded pill above the line containing a padlock icon and two lines of text: "HTTPS / TLS" and "encrypted in transit". Make the arrow fully visible; do not hide it behind the pill.
3) COLUMN "REQUEST GATE" — one large vertical rounded panel spanning both lanes, titled "GLOW Ops request gate" with the line "Every request runs the same four checks.", containing four numbered rows, each with a lime circular number badge and two lines:
   - 01 "Sign in" — "Identity verified on the server."
   - 02 "Check assignment" — "Only businesses assigned to you."
   - 03 "Filter the query" — "Reads scoped to that business."
   - 04 "Database lock" — "Row-level security backs it up."
   Arrows leave the right edge of the gate, one into each lane of the datastore.
4) COLUMN "STORED DATA" — one tall rounded database panel, visually divided into two compartments:
   - Upper compartment: "Business A", monospace "business_id = A", two data rows "Laptop · A-1042" and "Desktop · A-2047".
   - A solid dark charcoal horizontal security band across the middle, with a small lime padlock icon and mono caps text "RLS BOUNDARY".
   - Lower compartment: "Business B", monospace "business_id = B", two data rows "Laptop · B-3310" and "Laptop · B-3311".
   Short arrows lead from each compartment to its own dashboard.
5) COLUMN "DASHBOARDS" — two rounded browser-window cards (three small dots at the top-left of each):
   - Top: "Business A", rows "Laptop · A-1042" and "Desktop · A-2047", olive caption "Shows A only".
   - Bottom: "Business B", rows "Laptop · B-3310" and "Laptop · B-3311", olive caption "Shows B only".
6) BLOCKED REQUEST STRIP — full-width rounded pale-red bar beneath the flow, with a small red circled X icon, mono caps label "BLOCKED REQUEST", sentence "Someone at Business A asks for Business B's device ID.", and a white pill on the right reading "No data returned".
7) SUMMARY CHIPS — a single row of five small outlined rounded chips along the bottom: "Encrypted in transit (HTTPS/TLS)", "Encrypted at rest", "Hardware & health only", "Row-level security (RLS)", "One business, one boundary".

HEADER (top-left)
- Tiny olive mono kicker: "BUSINESS ISOLATION · END TO END"
- Large headline: "How one request stays inside one business."
- One-line subtitle: "A device reports only into its own business, and every dashboard read is checked against that business."

COLUMN HEADERS — small mono uppercase micro-labels aligned above each stage: "DEVICES", "IN TRANSIT", "REQUEST GATE", "STORED DATA", "DASHBOARDS".

HARD RULES
- Render every label exactly as written; spell all words correctly; no invented text, no lorem ipsum, no extra icons or badges, no "SOC 2", "ISO 27001", or "HIPAA" seals anywhere.
- The flow must read left to right with no dead ends: Device A → HTTPS/TLS → Request gate → Business A compartment → Business A dashboard; the same path exists for Business B, and the two lanes physically never cross.
- Keep arrows visible and unambiguous. Keep spacing generous so no text touches or crosses a border.
- Deliver a clean, balanced, print-quality editorial infographic that looks like it belongs on a trustworthy security page.
```

---

## Negative prompt

```text
screenshot, webpage screenshot, browser screenshot, UI mockup, website layout, grid of cards, dashboard UI screenshot, duplicate text, gibberish text, misspelled words, overlapping labels, clipped text, cut-off text, watermark, logo, certification badge, SOC 2, ISO 27001, HIPAA seal, padlock photo, stock photo, 3D render, isometric cube, gradient background, neon glow, purple, drop shadow blur, clutter, low resolution, blurry, sketch, hand-drawn, isometric wireframe, dark mode, black background
```

---

## Short version (for tools with a ~1000-character limit)

```text
Flat vector technical infographic, 12:7, white background, ink #0D130B lines, lime #D9F27B accents, Archivo type plus IBM Plex Mono micro-labels. Title "How one request stays inside one business." Left-to-right flow in two parallel lanes (Business A top, Business B bottom): two device nodes (A: Laptop A-1042, Desktop A-2047; B: Laptop B-3310, Laptop B-3311) → arrows through "HTTPS / TLS — encrypted in transit" pills → one shared "GLOW Ops request gate" panel with four checks (01 Sign in, 02 Check assignment, 03 Filter the query, 04 Database lock) → one datastore panel split into Business A and Business B compartments by a dark "RLS BOUNDARY" band (business_id = A / business_id = B) → two separate dashboards ("Shows A only", "Shows B only"). Below: pale-red strip "BLOCKED REQUEST — Someone at Business A asks for Business B's device ID. · No data returned". No screenshots, no card grid, no gradients, exact spelling.
```

---

## Vector / SVG agent prompt (for a code or design agent)

```text
Produce a standalone SVG infographic (viewBox 0 0 1200 700) for the GLOW Ops "Business isolation" section, replacing any screenshot or card grid with a true architecture diagram.

Structure (left to right, two parallel tenant lanes, y ≈ 264 for A and y ≈ 476 for B):
- Devices column (x 48–240): Business A card with badge A, "Laptop · A-1042", "Desktop · A-2047"; Business B card with lime badge B, "Laptop · B-3310", "Laptop · B-3311"; dashed boundary line y=370 between the lanes, label "BOUNDARY — CHECKED ON EVERY REQUEST".
- HTTPS/TLS pill above each lane arrow (x 252–412), padlock + "HTTPS / TLS" + "encrypted in transit"; the full arrow runs 240→417 unobstructed.
- Request gate panel (x 420–732, y 184–556): title "GLOW Ops request gate", four numbered rows — 01 Sign in / Identity verified on the server.; 02 Check assignment / Only businesses assigned to you.; 03 Filter the query / Reads scoped to that business.; 04 Database lock / Row-level security backs it up.
- Stored data panel (x 768–980, y 184–556): Business A compartment ("business_id = A", two device rows), dark #1B1F17 band with lock icon + "RLS BOUNDARY", Business B compartment ("business_id = B", two device rows).
- Dashboards column (x 1012–1152): two browser cards, "Shows A only" / "Shows B only".
- Blocked strip (y 580–636): pale red #FBF1EF, red X, "BLOCKED REQUEST", "Someone at Business A asks for Business B's device ID.", white pill "No data returned".
- Bottom chips (y 658–686): Encrypted in transit (HTTPS/TLS) · Encrypted at rest · Hardware & health only · Row-level security (RLS) · One business, one boundary.

Brand tokens: background #FFFFFF; ink #0D130B; secondary #39422F; muted #6A7460; soft panel #FCFCF9; hairline border rgba(27,31,23,0.10); lime #D9F27B; olive #6F7A12; danger #8F201B. Type: Archivo (400–600) for headings/labels, IBM Plex Mono (500–600) for uppercase micro-labels and IDs. Rounded rects 9–22px radius, 1–1.5px strokes, one soft drop shadow on the two big panels, no gradients.

Rules: every text element must fit its container with ≥10px padding; no text overlaps; arrows must have marker-end arrowheads and stay visible; include role="img", <title> and <desc> for accessibility. Output the raw SVG only, with a white background rect.
```

---

## Refinement prompts (when the first render is close)

```text
Fix the text only: keep the exact layout and illustration, correct every misspelled or garbled label, and make all labels crisp and legible. Do not change the composition, colours, or icons.
```

```text
Keep every element in the same place but widen the horizontal gaps between the five stages and the space around the blocked-request strip so the diagram breathes. Re-centre the flow arrows on each lane (Business A lane y-center, Business B lane y-center). Remove any duplicate or invented labels.
```

---

## Claim accuracy (do not let the model add these)

- The diagram states only: encrypted in transit (HTTPS/TLS), encrypted at rest, hardware & health data only, per-business row-level security isolation, and assignment-based access. No encryption algorithm names, protocol versions, or numeric guarantees beyond what the existing page says.
- No SOC 2 / SOC 3 / ISO 27001 / HIPAA certification seals for GLOW Ops. Provider attestations live in the "Compliance & providers" section of the page, not in this graphic.
