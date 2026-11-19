---
name: Sacred Order
colors:
  surface: '#fdf9f3'
  surface-dim: '#dddad4'
  surface-bright: '#fdf9f3'
  surface-container-lowest: '#ffffff'
  surface-container-low: '#f7f3ed'
  surface-container: '#f1ede7'
  surface-container-high: '#ebe8e2'
  surface-container-highest: '#e6e2dc'
  on-surface: '#1c1c18'
  on-surface-variant: '#554242'
  inverse-surface: '#31302d'
  inverse-on-surface: '#f4f0ea'
  outline: '#887272'
  outline-variant: '#dbc0c0'
  surface-tint: '#9d4047'
  primary: '#4d0211'
  on-primary: '#ffffff'
  primary-container: '#6b1a24'
  on-primary-container: '#f08187'
  inverse-primary: '#ffb3b5'
  secondary: '#904d00'
  on-secondary: '#ffffff'
  secondary-container: '#fe932c'
  on-secondary-container: '#663500'
  tertiary: '#182335'
  on-tertiary: '#ffffff'
  tertiary-container: '#2e394c'
  on-tertiary-container: '#97a2b9'
  error: '#ba1a1a'
  on-error: '#ffffff'
  error-container: '#ffdad6'
  on-error-container: '#93000a'
  primary-fixed: '#ffdada'
  primary-fixed-dim: '#ffb3b5'
  on-primary-fixed: '#40000b'
  on-primary-fixed-variant: '#7e2931'
  secondary-fixed: '#ffdcc3'
  secondary-fixed-dim: '#ffb77d'
  on-secondary-fixed: '#2f1500'
  on-secondary-fixed-variant: '#6e3900'
  tertiary-fixed: '#d8e3fb'
  tertiary-fixed-dim: '#bcc7de'
  on-tertiary-fixed: '#111c2d'
  on-tertiary-fixed-variant: '#3c475a'
  background: '#fdf9f3'
  on-background: '#1c1c18'
  surface-variant: '#e6e2dc'
typography:
  headline-xl:
    fontFamily: Newsreader
    fontSize: 40px
    fontWeight: '600'
    lineHeight: 48px
    letterSpacing: -0.02em
  headline-xl-mobile:
    fontFamily: Newsreader
    fontSize: 30px
    fontWeight: '600'
    lineHeight: 38px
    letterSpacing: -0.01em
  headline-lg:
    fontFamily: Newsreader
    fontSize: 32px
    fontWeight: '600'
    lineHeight: 40px
    letterSpacing: -0.015em
  headline-lg-mobile:
    fontFamily: Newsreader
    fontSize: 24px
    fontWeight: '600'
    lineHeight: 32px
  headline-md:
    fontFamily: Newsreader
    fontSize: 24px
    fontWeight: '600'
    lineHeight: 32px
  headline-sm:
    fontFamily: Newsreader
    fontSize: 20px
    fontWeight: '500'
    lineHeight: 28px
  body-lg:
    fontFamily: Hanken Grotesk
    fontSize: 18px
    fontWeight: '400'
    lineHeight: 28px
  body-md:
    fontFamily: Hanken Grotesk
    fontSize: 15px
    fontWeight: '400'
    lineHeight: 24px
  body-sm:
    fontFamily: Hanken Grotesk
    fontSize: 13px
    fontWeight: '400'
    lineHeight: 20px
  label-lg:
    fontFamily: Hanken Grotesk
    fontSize: 14px
    fontWeight: '600'
    lineHeight: 20px
    letterSpacing: 0.01em
  label-md:
    fontFamily: Hanken Grotesk
    fontSize: 12px
    fontWeight: '600'
    lineHeight: 16px
    letterSpacing: 0.02em
  label-sm:
    fontFamily: Hanken Grotesk
    fontSize: 11px
    fontWeight: '700'
    lineHeight: 14px
    letterSpacing: 0.04em
rounded:
  sm: 0.125rem
  DEFAULT: 0.25rem
  md: 0.375rem
  lg: 0.5rem
  xl: 0.75rem
  full: 9999px
spacing:
  gutter: 1.25rem
  gutter-mobile: 0.75rem
  margin: 2rem
  margin-mobile: 1rem
  space-xs: 0.25rem
  space-sm: 0.5rem
  space-md: 1rem
  space-lg: 1.5rem
  space-xl: 2.5rem
---

## Brand & Style

This design system is tailored for the Divine Mercy parish ministry management platform. It balances liturgical reverence and administrative efficiency. The brand personality conveys devotion, dignity, transparency, and communal trust.

The aesthetic is Modern Liturgical: an interplay of classical ecclesiastical colors—regal deep maroon, warm sanctuary gold, and warm ivory paper tones—with high-functioning, contemporary web app ergonomics. Surfaces feel like polished archival stationery, avoiding stark clinical whites and synthetic cold grays. Micro-interactions are deliberate and grounded, offering assurance to parish staff, coordinators, and parishioners placing group and individual orders.

## Colors

The palette draws directly from traditional liturgical symbolism, tailored for clarity and accessibility in high-density administrative interfaces.

- **Primary (`#6b1a24` / Deep Maroon):** Used for primary actions, navigational headers, brand anchors, and prominent modal titles. Communicates sacred devotion and authority.
- **Secondary (`#d97706` / Warm Amber Gold):** Used for focal accents, secondary callouts, summary highlights, and pending status indicators.
- **Tertiary & Neutral Dark (`#1e293b` & `#0f172a` / Charcoal Slate):** Provides high-contrast, fatigue-free readability for receipts, order data tables, and forms.
- **Neutral Surface (`#fffbf5` & `#fef7ee` / Warm Cream):** The foundational canvas for the app, evoking natural parchment and sanctuary warmth.
- **Card Containers (`#ffffff`):** Pure white blocks providing clean contrast against the cream backdrop.
- **Semantic Status Badges:**
  - *Disahkan (Confirmed / Success):* Emerald green (`#15803d` text on `#dcfce7` fill, border `#bbf7d0`).
  - *Menunggu / Tunai (Pending / Cash on Delivery):* Amber gold (`#b45309` text on `#fef3c7` fill, border `#fde68a`).
  - *Ditolak / Batal (Rejected / Cancelled):* Crimson red (`#b91c1c` text on `#fee2e2` fill, border `#fecaca`).

## Typography

The typographic hierarchy pairs `Newsreader`, an authoritative serif with refined liturgical grace, with `Hanken Grotesk`, a modern, crisp neo-grotesque that excels at data density and interface legibility.

- **Headlines (`Newsreader`):** Used for parish page headings, order confirmation banners, and modal headers. Optical sizing should favor warm, literary editorial presence with slight tightening in letter spacing.
- **Body & Data (`Hanken Grotesk`):** Set at weight 400 for long-form parish announcements, size chart specifications, and customer instructions.
- **Labels, Status Badges & Form Elements (`Hanken Grotesk`):** Medium to bold weights (600–700) ensure clarity in high-volume order tallies, size matrices (XS–4XL), payment modes, and administrative status tracking.

## Layout & Spacing

The layout adopts a 12-column responsive grid on desktop with a maximum content container width of `1280px` to maintain focused dashboard scanning and order review.

- **Desktop (>=1024px):** 12 columns, `1.25rem` gutter, `2rem` outer canvas margin. Order summary sidebars pin to 4 columns while order entry tables span 8 columns.
- **Tablet (768px - 1023px):** 8 columns, `1rem` gutter, `1.5rem` canvas margin.
- **Mobile (<768px):** 4 columns, `0.75rem` gutter, `1rem` canvas margin. Summary panels stack beneath input forms.

Component padding adheres strictly to the 4px baseline rhythm (`space-xs` through `space-xl`). Dense administrative tables use compact padding (`space-xs` vertical, `space-sm` horizontal), while public customer-facing shirt order forms employ generous breathing room (`space-md` to `space-lg`).

## Elevation & Depth

Visual hierarchy uses tonal surface stacking paired with warm-tinted ambient shadows and subtle borders to maintain a grounded paper feel.

- **Level 0 (Canvas):** Base background tone `#fffbf5` or `#fef7ee`.
- **Level 1 (Cards & Data Panels):** Solid `#ffffff` surface, bounded by a delicate hairline border (`1px solid #f1e9de`), lifted by an ultra-soft amber-tinted shadow: `0 1px 3px 0 rgba(88, 28, 36, 0.04), 0 1px 2px -1px rgba(88, 28, 36, 0.03)`.
- **Level 2 (Dropdowns, Popovers, Order Filter Bars):** `#ffffff` surface with `0 4px 6px -1px rgba(88, 28, 36, 0.07), 0 2px 4px -2px rgba(88, 28, 36, 0.05)`, edged with border `#e8decb`.
- **Level 3 (Modals, Proof of Payment Preview, Dialogs):** `#ffffff` elevated with `0 20px 25px -5px rgba(30, 41, 59, 0.1), 0 8px 10px -6px rgba(30, 41, 59, 0.06)`, framed over a warm dark maroon backdrop overlay (`rgba(30, 10, 15, 0.5)`).

## Shapes

The design system employs a soft, restrained corner radius (`roundedness: 1` — base `0.25rem` / `4px`, `rounded-lg` at `0.5rem` / `8px`, `rounded-xl` at `0.75rem` / `12px`).

This subtle geometry reinforces the structured, institutional character of an official parish ledger or sacrament record, avoiding overly casual pill shapes while eliminating harsh, sharp brutalist edges. Status badges and size selector chips maintain this disciplined 4px to 6px radius.

## Components

### Buttons
- **Primary:** Deep Maroon background (`#6b1a24`), text `#ffffff`, border `1px solid #581c24`, radius `0.375rem`. Hover state transitions to `#54141c`. Focus ring is `2px` offset with Warm Gold (`#f59e0b`).
- **Secondary:** Warm Amber Gold fill (`#d97706`), text `#ffffff`. Hover `#b45309`.
- **Outline / Neutral:** Background `#ffffff`, text `#1e293b`, border `1px solid #e2d9cc`. Hover background `#fef7ee`.

### Status Badges
Pill-bracket format (radius `0.25rem`, padding `0.25rem 0.625rem`, uppercase label-sm font):
- **Disahkan (Confirmed):** Background `#dcfce7`, text `#15803d`, border `1px solid #86efac`.
- **Menunggu / Tunai (Pending / Cash):** Background `#fef3c7`, text `#b45309`, border `1px solid #fcd34d`.
- **Ditolak / Batal (Rejected):** Background `#fee2e2`, text `#b91c1c`, border `1px solid #fca5a5`.

### Input Fields & Selects
White background (`#ffffff`), border `1px solid #d8cbba`, text `#0f172a`, radius `0.375rem`, padding `0.5rem 0.75rem`. Label positioned top-left in Slate `#334155` (`label-md`). Focus state: border color `#6b1a24`, glow ring `3px rgba(107, 26, 36, 0.12)`.

### Cards & Order Containers
Pure white background (`#ffffff`), border `1px solid #ede3d5`, radius `0.5rem`, padding `1.25rem`. Section header dividers use an etched `1px solid #f4ece1`. Summary cards feature a top accent band in Deep Maroon (`3px solid #6b1a24`).

### Size & Variant Selector Chips
Interactive toggles for shirt sizes (XS, S, M, L, XL, 2XL, 3XL). Unselected: `#ffffff` surface, border `1px solid #d8cbba`, text `#475569`. Selected: Maroon surface (`#6b1a24`), text `#ffffff`, border `#6b1a24`, subtle gold inset glow.

### Receipt & T-shirt Order Detail Tables
Clean alternating or border-separated row layout. Header row: Warm Cream background (`#fbf5eb`), border bottom `2px solid #e7dbca`, text Slate `#475569` in `label-sm` tracking. Body cells: padded `0.75rem`, text Slate `#1e293b`.
