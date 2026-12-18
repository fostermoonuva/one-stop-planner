# One Stop Planner — Design System (`DESIGN.md`)

> **Instructions for AI Coding Agents (Cline / Cursor / Copilot):**
> Treat this document as the single source of truth for all UI, layout, and styling decisions. Do **not** invent ad-hoc colors (e.g., random indigo buttons, neon pink, or cold Tailwind grays). Always use the tokens, radii, and responsive rules defined below.

---

## 1. Visual Identity & Aesthetic
* **Theme:** *Digital Naturalism* — warm, tactile, calm, and high-contrast. Inspired by Things 3, Arc, Monarch Money, and Strong.
* **Core Principle:** Solid, readable surfaces for data and text; translucent frosted glass **only** for floating navigation, overlays, and modal backdrops.

---

## 2. Color Tokens (Light & Dark Mode)

### Base Surfaces & Text
| Token | Light Mode | Dark Mode | Usage |
| :--- | :--- | :--- | :--- |
| **Canvas (`bg-canvas`)** | `#FAF8F5` (Warm Alabaster) | `#0E1412` (Deep Pine Obsidian) | Full viewport / root background |
| **Card Surface (`bg-card`)** | `#FFFFFF` | `#161D1A` (Elevated Pine Slate) | Bento cards, widgets, list panels |
| **Subtle Tile (`bg-muted`)** | `#F3F1EC` | `#1E2723` | Inner metric tiles, inputs, inactive pills |
| **Border (`border-subtle`)** | `rgba(0, 0, 0, 0.06)` | `rgba(255, 255, 255, 0.08)` | 1px crisp card & input borders |
| **Primary Text** | `#141715` | `#F4F6F5` | Headings, primary metrics, active labels |
| **Muted Text** | `#5C6460` | `#94A09A` | Metadata, timestamps, empty state copy |

### Brand & Domain Accents
* **Primary Brand Accent (CTAs, Active Nav, Checkmarks):**
  * Light: **Forest Sage** `#2D5A27` (Hover: `#23471E`)
  * Dark: **Sage Mint** `#4ADE80` (Text on button: `#0A140D`)
* **Domain Tints (Use at 10%–15% opacity for badges/icon wells, solid for icons/progress bars):**
  * **Calendar / Events:** Cobalt (`#2563EB` light / `#60A5FA` dark)
  * **Tasks:** Teal (`#0D9488` light / `#2DD4BF` dark)
  * **Fitness / Nutrition:** Terracotta (`#EA580C` light / `#FB923C` dark)
  * **Goals / Habits:** Violet (`#7C3AED` light / `#A78BFA` dark)
  * **Budget / Finance:** Emerald (`#059669` light / `#34D399` dark)
  * **Destructive / Over-Budget:** Crimson (`#DC2626` light / `#F87171` dark)
* **Active Workout Focus Mode:** Deep dark canvas (`#0E1412`) with **Terracotta (`#F97316`)** or **Sage Mint (`#34D399`)** accents—never hot pink.

---

## 3. Typography & Data Formatting
* **Headings (`h1`, `h2`):** Bold (`font-semibold` or `font-bold`) with tight tracking (`tracking-tight`).
* **Section Eyebrows / Micro-Labels:** `text-[11px] font-semibold uppercase tracking-wider text-muted`.
* **Numbers & Metrics:** Always apply `tabular-nums` to currency (`$2,500.00`), calories/macros (`0 / 2000`), timers (`00:07`), and percentages.
* **No Awkward Wrapping:** Label + value pairs (like `CALORIES` and `0 / 2000`) must sit on a single `flex items-center justify-between gap-2 whitespace-nowrap` row.
* **User Names:** Always apply `capitalize` to display names in greetings.

---

## 4. Responsive Architecture (Web ↔ Mobile)
Never lock the root app inside a `max-w-sm` or fixed-height phone frame on desktop.

* **Mobile (`< 768px`):**
  * Single-column layout with `px-4` horizontal padding and `pb-28` bottom clearance so floating navigation never overlaps bottom cards.
  * **Navigation:** Floating frosted-glass bottom pill (`BottomNav`).
  * **Modals:** Bottom sheet (`items-end`, `rounded-t-3xl`, drag handle at top).
* **Desktop (`>= 768px`):**
  * **Two-Pane Shell:** Fixed left sidebar (`w-64 shrink-0 hidden md:flex flex-col`) + scrollable main canvas (`flex-1 overflow-y-auto`).
  * **Content Container:** Centered `max-w-6xl mx-auto px-6 py-8 lg:px-10`.
  * **Navigation:** Hide `BottomNav` (`md:hidden`). Left sidebar holds brand title, 5 nav links, primary `+ Quick Add` button, and profile/theme toggle at bottom.
  * **Modals:** Centered dialog (`md:items-center md:justify-center md:max-w-lg md:rounded-2xl`) with `backdrop-blur-sm`.
  * **Multi-Column Grids:**
    * *Home:* Responsive Bento Grid (`grid-cols-1 md:grid-cols-2 lg:grid-cols-12 gap-5`).
    * *Calendar & Budget:* Split view on desktop (`lg:grid-cols-12`, primary view `col-span-7` or `8`, secondary agenda/accounts panel `col-span-5` or `4`).

---

## 5. Geometry, Depth & Motion
* **Border Radii:**
  * Cards & Modals: `rounded-2xl` (16px)
  * Inputs, Buttons & Inner Tiles: `rounded-xl` (12px)
  * Badges, Chips & Nav Pills: `rounded-full`
* **Elevation:**
  * Cards use crisp `1px` borders + subtle ambient shadow (`shadow-[0_2px_12px_rgba(0,0,0,0.03)]` in light mode).
  * Floating Nav / Overlays use `backdrop-blur-xl` + `bg-white/80` (light) or `bg-[#161D1A]/80` (dark).
* **Micro-Interactions:**
  * Interactive cards: `transition-all duration-200 hover:border-black/15 dark:hover:border-white/15 hover:shadow-md`.
  * Buttons, pills, and habit checkboxes: `active:scale-[0.98] transition-transform`.

---

## 6. Retention & Empty State Rules
* **No Dead Ends:** Every empty state must include a 1-tap inline action wired to its existing modal or tab (e.g., `+ Schedule Event`, `+ Log Meal`, `Start Workout`, `+ Add Daily Goal`).
* **Direct Hub Actions:** Users should be able to check off today's habits and launch quick-add flows directly from the Home Command Center without extra navigation.