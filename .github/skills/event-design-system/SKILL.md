---
name: event-design-system
description: Aarohan 3.0 brand rules - colors, Anton/Montserrat typography, proportions, dark-first theme, spacing and component rules. Use whenever creating or editing any UI, page, component, Tailwind class, shadcn/ui component, theme, icon, hero, card, badge or layout, even if the user does not mention "design system", "colors" or "fonts".
---

# Aarohan 3.0 Design System

Brand in one line: **a charcoal arena with three playing surfaces.** Tokens are in `references/tokens.css`, full tables in `references/palette.md` and `references/typography.md`. Never hardcode hex in components; use token classes.

## Dark first
- Every page background is Arena Charcoal `#212629`. Light (Paper ground, Ink text) is for print handouts and certificates only.
- Proportion on any screen: ~60% charcoal, ~20% black-and-white photography, ~15% one hero colour (Court Blue OR Field Green, not both as equals), ~5% motion ribbon.

## Color rules
1. **Court Blue / Field Green are fills, not text on charcoal** (low contrast, roughly 2:1). Use them as button/card/badge fills with white text (white on Court Blue is 7.2:1).
2. Text on charcoal: white or Paper. Text on Paper: Ink `#1A1E20`; Field Green on Paper is OK for headings (6.7:1).
3. **Trophy Gold `#B8913A` is for prizes, results, winners only.** OK on charcoal (5.2:1), never as text on Paper (2.6:1).
4. **Motion ribbon** (`#D0321F #E3A21A #2F8F3A #DE5D9C #1F9A9A`) is only ever used all five together, as streaks/decoration (hero, loaders, live-match accents). Never as a single fill, button or text colour.
5. Pick one hero colour per page/section and stay with it.
6. Team/sport accents come from data and never replace these tokens.

## Typography rules
- **Anton** (display): headlines only, ALWAYS UPPERCASE, single weight, never below 20px, never for paragraphs.
- **Montserrat** (text): Regular 400 and Bold 700 only. Left-aligned on screens. Never stretch, italicise or outline it.
- Scale (size/line-height): Hero 120/0.92, Heading 40/1.0, Title/numeral 26/1.1, Tagline 18/1.4, Body 14/1.6, Caption 12/1.4. Scale hero down fluidly on mobile (clamp) but keep ratios.
- Date lockup: Montserrat Bold, tracked 0.12em, e.g. "DECEMBER 2026"; ordinals are superscript (25<sup>th</sup>).
- Load fonts with `next/font/google` (Anton, Montserrat 400/700), `display: swap`.

## Components
Use shadcn/ui primitives from `components.json`, restyle via tokens. Touch targets 44px+, visible focus ring, hover/active/disabled/loading states, motion 150-250ms and `prefers-reduced-motion` respected. Numerals for sport lists use Anton ("01 Athletics").

## Imagery
Black-and-white athlete photography with the colour ribbon streaks; torn-paper (Paper) panels for lists. Reuse existing assets in `public/`; do not invent logos. Use the IIM Ranchi logo only as supplied.

## Checklist
No raw hex in JSX; blue/green never used as text on charcoal; gold only for results; Anton uppercase and 20px+; checked at 360/768/1280px.
