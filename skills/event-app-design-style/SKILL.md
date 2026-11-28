---
name: event-app-design-style
description: Use when designing or building the visual layer (colours, type, layout, components, motion) of a mobile-first event web app such as a conference, tech fest, college fest, sports fest or hackathon app, in the calm, glassy, pastel-and-one-accent style of the Devcon event app.
---

# Event app: visual design system

A portable style guide for event web apps (schedule, speakers, map, tickets, announcements). Plain markdown, tech-stack neutral. Examples use CSS and Tailwind-style class names, but any framework works.

The look in one line: **white and near-white surfaces, one confident accent colour, hairline borders, pastel colour-coding for categories, soft glass bars, one rounded geometric sans-serif, tiny line icons, calm motion.** It is made to be read in 3 seconds, standing up, in a crowded hall, on a phone, often with weak signal.

Starter values below come from a real, shipped event app (see Reference). Treat them as a **starter palette**: keep the structure and ratios, swap the brand colours per event (section 2).

## 1. Principles

1. **One accent, many pastels.** One saturated brand colour does all the "act here" work (primary buttons, active tab, stars, links, live counts). Everything categorical (tracks, sports, venues) is a soft pastel, never a second saturated accent.
2. **Quiet surfaces, loud type.** Cards are white with a 1px hairline border and almost no shadow. Hierarchy comes from weight (bold titles, muted metadata), not boxes and colour blocks.
3. **Colour is information.** A pastel means a category and appears the same way everywhere (card rail, badge, filter chip, timeline block, detail banner). Never use a category colour for decoration.
4. **Glass chrome, solid content.** Header, bottom tab bar and map controls are translucent white with a light blur so content scrolls under them; content cards stay opaque.
5. **Thumb first.** Primary navigation at the bottom, controls at 40-44px minimum hit area, no hover-only affordances.
6. **Rounded, friendly, precise.** Pills for actions, 8-12px radii for cards, small 2-4px radii for tags. Consistent radii are what make it feel designed.
7. **Show state honestly.** Live, offline, completed, featured, unread and "mine" each have one visual treatment and it never changes between screens.
8. **Light theme first.** The reference app ships light only. Do not promise dark mode unless you will test every pastel and the map in it (see section 10).

## 2. Colour: starter palette and how to re-theme

Semantic tokens (names are suggestions; values are the reference app's):

| Token | Value | Use |
| --- | --- | --- |
| `--fg` | #160b2b | body text, icons |
| `--fg-strong` | #1a0d33 | headings, card titles |
| `--muted` | #594d73 | metadata, helper text |
| `--hairline` | rgba(34,17,68,0.10) | card and row borders |
| `--input-border` | #dddae2 | form fields |
| `--accent` | #7235ed | primary button, active tab chip, links, star fill |
| `--accent-strong` | #5914e2 | applied filter chips |
| `--accent-hover` | #6730d5 | primary button hover |
| `--accent-soft` | #e8defc | icon-button hover, star hover |
| `--accent-wash` | #efe7fd | ghost-button hover |
| `--on-accent` | #f9f8fa | text on accent |
| `--tint` (lavender) | #f5f1fe | tab bar track, segmented track, selected card |
| `--panel` | #f9f8fa | quiet panels, close-button fill |
| `--live` | #d7282b on #fff0f0 | "live now", errors |
| `--error` | #b42124 (border #ef4444) | form errors |
| `--success` | #009b27 on #d5f4dd | success toast |
| `--featured` | #ffa366 | "Featured" tag (organiser-curated) |
| `--offline` | #d65600 on #fff0e6 | offline status pill |

Page background: fixed layer, `linear-gradient(to top, #e5ebff, #fbfafc 80%)` (near-white at top fading to a pale blue at the bottom). Hero cards: `linear-gradient(to top, #fbfafc 20%, #fff5fa)` (near-white to very pale pink) with a hairline border.

**Category pastels (the reference app's nine track colours):** #f3cafd (pink-lilac), #fff3ac (butter), #e9cba1 (sand), #f2f1f4 (grey), #e9e5f6 (lilac), #e7f0f9 (ice), #dde3fe (periwinkle), #ffdfe0 (blush), #b4fff1 (mint). Items with no category use white plus a hairline border. Unknown categories should hash deterministically into the set so new data still looks designed.

**Re-theme per event, in this order:**
1. Pick the accent from the event's logo or poster. It must reach **4.5:1 contrast against white** for text and against `--on-accent` for button labels; darken it until it does.
2. Derive the supporting tints from the accent hue: `--accent-soft` about 90% lighter, `--accent-wash` slightly lighter than that, `--tint` (about 96% lightness, same hue), `--accent-hover` about 6-10% darker.
3. Neutrals: tint your greys toward the accent hue (here a deep violet-black, not pure black). Keep `--fg` near-black, `--muted` about 45% lightness.
4. Pastels: one per category, all at about 85-92% lightness with similar saturation, so they sit evenly on white. Verify dark `--fg-strong` text on every one at 4.5:1. 6 to 9 categories is the working range; merge beyond that.
5. Keep `--live` red and `--success` green fixed across events: they carry meaning, not brand.
6. Keep one "featured" warm colour (orange/amber) distinct from the accent.

Sports fest: accent = team or college primary, pastels = one per sport or team. Hackathon: pastels = tracks or sponsor challenges. College fest: pastels = clubs or event categories (cultural, technical, sports, workshops).

## 3. Typography

One family, many weights. Reference: **Poppins** (400, 500, 600, 700, 800), self-hosted so it works offline; greyscale font smoothing (`-webkit-font-smoothing: antialiased`). Substitute any geometric sans with similar proportions (e.g. Plus Jakarta Sans, Outfit, DM Sans) and self-host it. If the audience reads a non-Latin script, load one extra weight of that script only for the greeting/headings.

| Role | Size / line | Weight | Notes |
| --- | --- | --- | --- |
| Hero greeting | 32 / 1.5 | 800 | tracking -1px, accent colour, optional local-language variants |
| Section heading | 20 / 28.8 | 700 | tracking -0.5px |
| Card title (mobile) | 14 / 20 | 700 | 2-line clamp |
| Card title (desktop) | 16 / 24 | 700 | |
| Detail title, header title | 16 / 24 | 700 | header tracking -0.25px |
| Body | 14 / 20 | 400 | `--fg-strong` |
| Metadata | 12 / 16 | 400 | `--muted`, with 14px icon |
| Badge | 10-12 / 1 | 600 | UPPERCASE, tracking 0.5px |
| Button label | 16 or 14 | 700 | 14 for the 40px small size |
| Tab label | 12 / 1 | 500, 700 active | |

Never go below 12px except the 10px badge. Titles are sentence case; only badges and small group labels (e.g. "TODAY") are uppercase.

## 4. Spacing, layout, grid

- Base unit 4px; common steps 8, 12, 16, 24, 32. Card inner padding 16 (20 on hero cards, 24-32 on desktop).
- Phone: 16px side gutters, single column, sections separated by 32px. Desktop: sections 48px apart.
- Content column: reading pages 680-720px wide; app pages (schedule, speakers, map) widen to a **max 1312px** box with 32px side padding.
- Breakpoint at 1024px: below it, bottom tab bar and phone layout; above it, top navigation bar and master-detail (list left, detail panel right; or 2-3 card grids).
- Safe areas: always pad with `env(safe-area-inset-*)` (top header, bottom bar, and left/right in landscape). Publish the measured tab-bar height as a CSS variable and offset every floating control by it.
- Phone landscape: hide header and tab bar, give the content the full height, keep notch padding.
- Sticky order on list screens (top to bottom): header, toolbar pills, day tabs. Content scrolls beneath, so these must be opaque or glass, never transparent.

## 5. Shape and elevation

- Radii: tags/badges 2-4px; chips and tab cells 4px; cards 8px; hero and info cards 12px; sheets and tab bar top corners 16px; buttons, pills, avatars, header circles fully round.
- Borders: 1px `--hairline`. Hover on a card = border becomes accent at 40% opacity (not a shadow).
- Shadows are tiny: floating controls `0 1px 3px rgba(22,11,43,.10), 0 1px 2px rgba(22,11,43,.10)`; glass bars add a 1px white ring and `0 -1px 4px rgba(0,0,0,.06)` upward.
- Glass recipe: `background: rgba(255,255,255,.75)`, `backdrop-filter: blur(4-8px)`, 1px hairline border. Provide a solid-white fallback (no blur) for browsers or modes without backdrop-filter.

## 6. Components

**Bottom tab bar (mobile).** Fixed, full width, 5 equal cells (Home, Schedule, People, Map, Me); top corners 16px; background `rgba(255,255,255,.33)` with 6px blur; bottom padding `max(12px, safe-area)`. Cell = 16px line icon over 12px label; **active cell is a solid accent chip with white bold label**, inactive is `--fg` medium. Light up the tapped cell on press, before navigation completes. Max 5 items; extra destinations go in the header (bell) or inside Me.

**Header (mobile).** 56px plus safe-top, glass, hairline bottom. Left: logomark and page title (bold 16). Right: up to two 32px circles (white, hairline) such as a Sign in pill and a bell with a 16px accent count pill (10px semibold, tabular numbers). On detail screens the logomark becomes a back arrow.

**Top nav (desktop).** 65px, glass, hairline; logo left, 5-6 text links centred (active = accent text with underline), actions right.

**Toolbar pills.** On list screens a row of three round pills (40px, 14px label, line icon): Search, My Plan/Interests (star icon, shows a count and a "+1" pulse when something is added), Filter. Active state = lavender fill plus accent border.

**Day tabs.** Lavender strip, horizontally scrollable text tabs ("Nov 3", "Nov 4", ..., "All"), active = accent bold text with an accent underline; a 48px fade on the right edge signals scroll.

**Segmented control.** Two or three options (Tracks / Community, List / Timeline): inset lavender track, white 4px-radius thumb that slides in 150ms, 14px label, optional 20px icon.

**Session / event tile (the core card).** White, hairline border, 8px radius, overflow clipped.
- Left **rail** in the category pastel: 8px wide on phone; 60px wide on desktop holding a 44px category illustration.
- Content: title (bold, 2-line clamp); meta row of 12px muted items with 14px icons: clock + time range, person + names, pin + place; the row wraps.
- Right: star toggle (36px hit area, outline when off, filled accent when on, never navigates).
- Badges: category chip bottom-right (UPPERCASE 10px, pastel fill); "FEATURED" corner tab top-right (#ffa366, square, 2px radius on its inner corner).
- Selected (desktop master-detail) = accent border + lavender fill. Community or secondary-programme items flip the rail to the right and use round pill badges, so they are recognisable at a glance.
- Times are always shown in the **event's** time zone, never the viewer's.

**Group headers in lists.** "10:00 - 5 sessions" (bold time, regular count). Past items collapse into a "Completed sessions" group with a Hide/Show link.

**Floating "Live now" button.** Bottom-right, 16px above the tab bar, white pill, red clock icon, 14px bold label; scrolls the list to the current time.

**Buttons.** Primary: accent fill, `--on-accent` label, full round, 16px bold, 14px vertical padding, 32px sides; hover = `--accent-hover`; hover `scale(1.03)`, press `scale(.97)` (only when motion is allowed). Small: 40px tall, 14px. Secondary: white 80% + hairline, lavender hover. Ghost: accent text, wash hover. Close: 28px circle in `--panel`, soft-accent hover. Disabled = a pale tint of the accent (approximation from screenshot).

**Hero / promo cards.** 12px radius, hairline, pale gradient (see section 2); photo or illustration on top (mobile) or right (desktop) faded into the card; title 20 bold, 1-2 lines of muted body, one primary button. Dismissible ones have a 32px dark-translucent round close button over the art. One call to action per card.

**Carousels.** Horizontal snap scroll, the next card peeks past the gutter; page dots: active = 28px accent bar, others 6px dots; no dots on desktop where cards fit side by side.

**Bottom sheet (filters, settings).** Scrim `rgba(0,0,0,.64)`, sheet top inset about 81px, slides up 200ms (exit faster), drag handle optional, sticky footer with Reset (primary) and Close (secondary). Desktop turns it into a side panel.

**Chips and filters.** Selected = accent fill with white text (applied-filter variant uses the darker accent); unselected = white with hairline. Facets are multi-select, grouped under bold headings.

**Inbox / announcement card.** White, hairline, 12px radius, top row = small UPPERCASE kind label + unread dot (accent) + relative time ("1 hr ago"), then bold title, 2-3 lines body, accent "Open ->" link. Reminders use a lavender fill so kinds are distinguishable. Group by TODAY / YESTERDAY / date.

**Info disclosure.** 48px summary row, bold 16, accent chevron rotating 180deg; used for FAQs and venue rules on Home.

**Ticket / pass card.** Tinted pale background per ticket type, perforated tear line (two 12px-radius notches cut from the edge with CSS masks; use `drop-shadow`, not `box-shadow`, so the cutouts stay clean), large QR on white, status pill (e.g. Checked in), perks listed beneath.

**Maps.** Venue plan drawn as flat, stacked or isometric floors, light grey base, category-coloured areas (stages in blue, food in warm tones, etc.), 2px dark-navy outlines, simple line icons or logos on areas, floor labels in bold at the edge. Controls are glass pills: **Find** and **Search** bottom-left (44px), floor selector bottom-right (vertical, "L3 L2 L1 L0 All"), a small legend strip top. Selected area = highlighted fill plus a card; others dim. Include a one-line gesture hint strip on first view. For a single-floor or outdoor venue, a flat zoomable image with tappable hotspots is enough.

**Offline pill.** 32px round, orange text/icon on `#fff0e6`, label "Offline", tooltip with data freshness ("schedule from 14:05").

**Toasts.** Bottom, 14px medium, 24px icon, success = green-soft fill + green border, error = live-bg fill + red border.

**Skeletons.** The exact shape of the real card in `rgba(26,13,51,.07)` bars with a gentle pulse (disabled for reduced motion). Never show a spinner for lists.

**Avatars.** Round; if the photo fails or is offline, show initials on a pastel.

**Empty / error states.** Centre-aligned icon (28px accent, red for critical), one bold line, one muted line, one action. Never raw error text.

## 7. Imagery and illustration

- **One illustration system per event**: a family of simple, flat, outlined badges or mascots, one per category (the reference uses octagonal "gem" badges with a dark navy outline, one pastel each). Use them at 44px on tiles and large in detail banners.
- Photography: real attendees or venue, cropped wide, faded into the card with a bottom gradient; white logo overlay when needed.
- Cultural pattern art (local motifs) is used as background for hero cards only, never behind text-heavy areas.
- Mirror every remote image into your own storage and cache it; always render a placeholder rather than a broken image.

## 8. Motion

- Default transition 150ms ease-out for colour, scale, border. Sheets 200ms in, faster out.
- Easing for entrances: `cubic-bezier(0.32, 0.72, 0, 1)`.
- Delight is small: the star "+1" bubble (about 1.6s), the greeting that rotates languages every 5s, a ticket tear-off on check-in.
- Navigation feels instant: switch tabs without reloading pages, open details in place.
- **Respect `prefers-reduced-motion`**: remove scale effects, replace slides with fades, stop auto-rotating content.

## 9. Mobile-first rules

1. Design at 360-390px wide first; every screen must work one-handed.
2. Hit targets 44px (a 32px visual circle can use an invisible 44px extension).
3. No hover-dependent information. Keep pinch-zoom available on the map (and prefer leaving it on everywhere for accessibility; the reference app disables page zoom in its viewport meta, which is a trade-off, not a model to copy).
4. Pad for notches and the home indicator; test installed (standalone) mode, where the status bar area becomes part of your page.
5. Keep list items scannable: one title, one meta row. Details go on the detail screen.
6. Long lists render progressively; images below the fold are lazy.
7. Provide the same content on desktop with a master-detail layout, not a stretched phone column.

## 10. Dark mode (optional)

The reference app has none. If you add it: invert neutrals first, keep the accent but lighten it to keep 4.5:1, re-derive every pastel as a darker, desaturated twin (about 25-30% lightness) and re-check text contrast, replace shadows with 1px lighter borders, dim illustrations slightly, and test the map and ticket QR (QR must stay black on white).

## 11. Do and don't

Do:
- Keep one accent and nine or fewer pastels.
- Use hairline borders rather than shadows to separate cards.
- Put the category colour in the rail, badge, chip and timeline block consistently.
- Use real event photos and a consistent illustration family.
- Show live, offline and unread states with their own fixed colours.
- Use plain, human copy in buttons ("Install app", "Send one-time code", "Show on map").

Don't:
- Don't add gradients to buttons or heavy drop shadows.
- Don't use more than two font families (one is better) or more than five weights.
- Don't use the category pastels for text; they are fills only.
- Don't use pure black or pure grey; tint neutrals toward the accent.
- Don't hide primary navigation behind a hamburger on phones.
- Don't rely on colour alone: pair it with a label or icon (badges carry text).
- Don't use carousels for critical information (schedule changes go in the inbox and a banner).

## 12. Optional default stack (clearly optional)

Next.js + Tailwind CSS (v4 `@theme` tokens or v3 `theme.extend.colors`), a self-hosted geometric sans via the framework's font loader, `lucide` line icons, `sonner` toasts, `framer-motion` for the few animations above. Define tokens once as CSS variables (`--color-*`), reference them everywhere, and re-theme by changing only that block.

## 13. Checklist before shipping

- [ ] One accent, 4.5:1 on white and for button labels; tokens defined in one place.
- [ ] Category pastels all legible with dark text; unknown categories fall back gracefully.
- [ ] Tab bar: 5 or fewer items, active chip clear, safe-area padding.
- [ ] Session tile: rail, 2-line title, meta row, star, badge, featured tag, selected state.
- [ ] Live, past, offline, unread and mine states each visible and consistent.
- [ ] Skeletons match real shapes; empty and error states written.
- [ ] Images have fallbacks; no layout shift when they load.
- [ ] Reduced-motion variant tested; no auto-rotating content without it.
- [ ] Checked on a 360px phone, installed mode with notch, phone landscape, and a 1440px desktop.
- [ ] Event time zone used for all times.
- [ ] Contrast and tap-target audit done.

## Reference

Inspired by the Devcon event app (app.devcon.org, Ethereum Foundation), open source at github.com/efdevcon/monorepo (package `event-app`; tokens in `src/app/globals.css` and `src/components/schedule/trackTheme.ts`). Values in section 2 to 6 are taken from that source; the exact illustration style, map chrome and spacing not stated in source were described from screenshots and are approximate. "Devcon" is a trademark of its owner: reuse the principles and structure, not its logos, art or name.
