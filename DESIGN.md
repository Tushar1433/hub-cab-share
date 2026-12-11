# HubRide Design System (`DESIGN.md`)

Extracted from Stitch Project **"HubRide - Smart Cab Sharing"** (`projects/13537719204485865693`) & Design System **"HubRide Vibrant Mobility System"** (`assets/12292870106918165022`).

## 1. Visual Philosophy & Mood
- **Theme Mode:** Bright Light Mode (`LIGHT`, `VIBRANT` color variant).
- **Surface Hierarchy:** Sunlit, crisp slate-white surfaces that prioritize outdoor transit readability at airports, railway stations, and bus terminals.
- **Mobile-First Shell:** Centered `max-w-md` (448px) primary mobile shell on desktop viewports, or clean responsive split-pane with persistent MapLibre GL preview and 4-step workflow tabs (`Setup`, `Matches`, `Lobby`, `Safety`).

## 2. Color Palette Tokens

| Token | Hex | Usage |
|---|---|---|
| `--bg-canvas` (`background` / `surface`) | `#F5F7F9` / `#F8FAFC` | App canvas background |
| `--surface-card` (`surface-container-lowest`) | `#FFFFFF` | Elevated cards, TopAppBar, BottomNavBar |
| `--surface-subtle` (`surface-container-low`) | `#EEF1F3` | Inputs, unselected chips, nested info panels |
| `--surface-border` (`surface-container-high`) | `#DFE3E6` / `#E2E8F0` | Subtle 1px card & input borders |
| `--primary` (Teal Accent) | `#0D9488` (dim `#00675E` / `#005A52`) | Primary CTAs, OSRM route polyline, verified savings pills |
| `--primary-container` | `#CCFBF1` / `#83EFE1` | Verified profile badge, female-verified tag |
| `--secondary` (Indigo Accent) | `#4F46E5` (dim `#3D30D4`) | Transit hub pins, arrival window active chips, Women-Only toggle, Drop-Off timeline |
| `--secondary-container` | `#E0E7FF` / `#CFCDFF` | Women-Only card tint, secondary badges |
| `--tertiary` (Amber Accent) | `#F59E0B` (`#F8A010` / `#815100`) | Fare savings highlights, luggage active selection, drop B pin |
| `--emerald` (Trust / Safety) | `#10B981` | Verified shield badges, active live pickup indicator, WhatsApp share action |
| `--text-primary` (`on-surface`) | `#1E293B` / `#2C2F31` | Headings, passenger names, fare totals |
| `--text-secondary` (`on-surface-variant`) | `#64748B` / `#595C5E` | Labels, subtext, metadata |
| `--error` | `#B31B25` | Validation errors & constraint alerts |

## 3. Typography
- **Headlines & Labels:** `Plus Jakarta Sans` (Weights `600`, `700`, `800`), tight tracking (`-0.02em`) on titles and price badges.
- **Body & Inputs:** `Inter` (Weights `400`, `500`, `600`).
- **Numeric Precision:** `font-variant-numeric: tabular-nums` on all INR fares (`₹142`), detour distances (`+0.7 km`), arrival times, and overlap minutes.

## 4. Shape, Spacing & Elevation
- **Corner Radius:** `12px` (`rounded-xl`) for cards, inputs, and primary buttons; `16px` (`rounded-2xl`) for hero summary/map containers; `9999px` (`rounded-full`) for status chips, gender pills, and window badges.
- **Spacing Scale:** `16px` (`px-4`) outer horizontal gutter, `16px` (`space-y-4`) vertical card rhythm, `20px` (`p-5`) card inner padding.
- **Elevation:** Soft daylight `shadow-sm` + `1px` `#E2E8F0` borders instead of heavy drop shadows.

## 5. Screen Architecture (4 Stitch Screens)
1. **Screen 1 — Demo Login & Hub Ride Setup** (`screens/435f0450356b4d2facdb4dec40a3c1c7`):
   - TopAppBar with HubRide mark + Verified Demo Profile pill.
   - Quick Demo Login card (Name, Gender pills, Phone, Verified toggle, Instant Demo Login CTA).
   - Hub Ride Setup card (Transit Hub select, Drop Locality select + interactive MapLibre GL click-to-pin mini map, Arrival Time + `±15m` / `±30m` / `±45m` chips, Luggage `1–3` units, Women-Only switch with female validation, Shared vs Private switch, `Find Co-Passengers & Fair Split` CTA).
2. **Screen 2 — Corridor Match Results** (`screens/3bb84d63709b499885b9138328da4cce`):
   - MapLibre GL vector map (OpenFreeMap Bright style) plotting Hub pin (Indigo), Drop A & Drop B pins (Teal/Amber), and glowing combined OSRM route GeoJSON polyline.
   - Co-passenger cards with Verified badge, Women-Only tag, luggage `X/4` capacity, arrival overlap, detour `km`, and highlighted `Solo Fare vs. Shared Fare (% Saved)` banner + `Join Shared Ride` CTA.
   - Private Ride Fallback card when zero matches or private mode is active.
3. **Screen 3 — Live Match Lobby** (`screens/8e6f7d59d9e449ba93a894273bca41e9`):
   - Confirmed Gate 2 pickup status header & co-passenger live readiness chips.
   - Vertical Drop-Off Order Timeline (`Hub -> Drop A -> Drop B`).
   - Distance-Weighted UPI Fare Split Breakdown card with one-tap `Copy UPI Split Breakdown`.
   - Pickup Gate Coordination Chat with quick preset reply chips and `Open Trip Safety Summary` navigation.
4. **Screen 4 — Trip Safety Summary** (`screens/417aef0f95c94bc1bb2611aff7eb9af6`):
   - Verified shield header & shareable safety card (Trip ID, Pickup Hub, Co-Passenger Verified details + masked phone, Route & detour summary, Fare split savings, Active SOS Helpline 112 indicator).
   - One-tap `Copy Safety Summary` (Indigo) and `Share via WhatsApp` (Emerald/Teal) buttons.
