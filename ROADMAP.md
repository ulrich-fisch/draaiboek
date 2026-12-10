# Draaiboek roadmap

## Phase 1: foundation + script (DONE in first build)
- Accounts (email + password), sessions, data export (POPIA)
- Projects dashboard (create, edit, delete), English/Afrikaans switch
- Script editor: auto-formatting (scene heading, action, character, parenthetical, dialogue, transition, shot),
  Enter/Tab flow like Final Draft, BINNE./BUITE./INT./EXT. detection, character autocomplete, scene and character panels,
  undo/redo, autosave with conflict protection and offline backup, title page, A4/Letter, scene numbers,
  import/export Fountain and Final Draft (.fdx), PDF via print
## Phase 2: breakdown, shot list, storyboard (DONE)
- Scenes have permanent ids, so breakdowns and shots stay attached when scenes are added or moved
- Breakdown: select words in the scene to tag them (15 standard categories), speaking cast added automatically,
  synopsis, all-elements overview with scene numbers, printable breakdown sheets
- Shot list: per scene, numbered 1A/1B..., size, angle, movement, lens, description, minutes, done; print (landscape)
- Storyboard: same shots drawn as frames; upload/drag/paste images (stored in R2 bucket `draaiboek-files`),
  automatic framing sketch per shot size for people who don't draw; aspect ratios; print
## Phase 3: schedule + call sheets (DONE)
- Stripboard: shoot days with date and call time, colour-coded strips (INT/EXT x day/night), drag and drop or "move to",
  banners (lunch, company move), auto-schedule by location and pages per day, cast ID numbers, print
- Day out of days (SW / W / WF / SWF / H) per cast member, print
- Call sheets per shoot day: production details, call/wrap times, location, hospital, weather, sunrise/sunset,
  scenes, cast with actor names and pick-up/makeup/on-set times, crew with call times, live A4 preview, PDF
- Sign-in page shows who makes Draaiboek + links to home and privacy notice; bilingual POPIA privacy notice page;
  "Delete my account" (password-confirmed) removes account, projects and images
- Still to do: emailing call sheets (needs Cast & crew contacts and an email service, phase 4)
## Phase 4: budget, cast & crew, call sheet email, crew planner (DONE)
- Cast & crew: cast, crew, extras, locations, suppliers; link actors to characters; email, phone, rate per day/week/flat;
  shows characters still to cast
- Budget in rand: SA indie template (above/below the line, post, other), lines with qty x rate, actuals and variance,
  contingency %, top sheet, print; "Add cast & crew costs" uses rates from Cast & crew and days from the schedule
- Call sheets: actor names and crew filled from Cast & crew; "Email call sheet" to chosen people in Cast & crew.
  Server only emails people in that project's Cast & crew list, escapes everything, max 60 per send / 150 per day.
  Needs MAIL_FROM + either RESEND_API_KEY (Resend free tier) or a Cloudflare Email Sending binding EMAIL (Workers Paid).
  Without that it offers "Open in my email app" with everyone filled in.
- Crew planner (like Float): one timeline across all projects; automatic bookings from shoot days + Cast & crew,
  manual bookings (shoot/prep/hold/unavailable) incl. gear, clash detection; stored in per-user doc `planner`

## Phase 5: teams, plans, comments, revisions, page breaks (DONE)
- Share a project by email as "can edit" or "can view & comment"; invites work before the person signs up;
  shared projects appear on their dashboard; viewers get a read-only workspace; members can leave
- Comments per scene in the script editor (viewers can comment), resolve/reopen, counts on scenes
- Revision colours (Blue, Pink, Yellow ... Cherry): start a revision, changed lines get * in the margin,
  printed pages show the revision and date
- Page breaks measured from the real page layout (A4/Letter), keeps character names with their dialogue;
  exact page count on the project card
- Plans: Free (3 projects) and Pro (unlimited projects, team sharing, emailing call sheets). PayFast subscription
  (monthly with 14-day trial, or annual), ITN activation, cancel. PRICES ARE PLACEHOLDERS (R99 / R990) in
  src/payfast.js. OWNER_EMAIL secret makes the owner account Pro for free.

## Crew planner redesign (Float-style)
- Light timeline: people grouped by department with avatars and days booked, bookings as bars spanning days,
  stacked when they overlap, Days / Weeks / Months zoom, People / Projects views, project filter, search,
  drag across a row to book, drag a booking to move it or its edge to resize, today line, clash outlines

## Planner on its own + Pro trial
- Planner jobs (no script needed: edits, corporate shoots...), with client and colour; "Turn into full project"
- Team list (regular crew, editors, freelancers) with hours per day; always shown in the planner
- Tasks: Pre-production, Shoot, Editing, Colour, Sound, Travel, Admin, Hold, Unavailable; hours per day per booking;
  overbooking = more hours than the person has that day (or booked while unavailable); utilisation per person
- Team members marked "Can see planner" (with email) see a read-only snapshot of the planner (Pro / trial)
- 14-day Pro trial for every new account, no card: Pro features but still 3 projects; PayFast monthly trial removed

## Crew planner: confirm, calendar, costs (DONE)
- [x] Pencil / 2nd pencil / confirmed / declined bookings, striped bars and badges
- [x] "Ask to confirm" by email, copied link or WhatsApp; public Accept/Decline page
- [x] Private calendar link per team member (Google, Apple, Outlook)
- [x] Rates per day/hour, cost view, monthly crew costs report with Paid ticks + CSV
- [x] Job -> project carries crew costs into the budget

## Admin + test site (DONE)
- [x] Owner-only admin page: stats, setup check, users, give Pro / trial days
- [x] Separate test site (draaiboek-dev) with its own database
- [x] No more silent drop into Demo mode when the server is busy

## Crew planner: gear, holidays, deadlines (DONE)
- [x] Gear & rooms as bookable items (qty, clash warnings, rental per day, report, budget)
- [x] Gear auto-booked from breakdown Equipment / Vehicles on shoot days
- [x] South African public holidays shaded (and not billed); working days per team member
- [x] Delivery / client review deadlines as flags on the timeline

## Crew planner: who's free, my schedule, reports, repeat (DONE)
- [x] "Who's free?" search by role/skill and dates
- [x] My schedule: phone page per team member (private link) + default view for shared team members
- [x] Reports: costs, hours per person, hours per job; PDF and Excel
- [x] Repeat bookings (every 1/2/4 weeks) and copy a week

## Writing: beat board, revision-aware breakdown (DONE)
- [x] Beat board with templates, drag and drop, outline view, send to / pull from the script
- [x] Breakdown follows revisions: removed words flagged, revised scenes, omitted scenes, to-do markers

## Later
- Link with Stroom / Stream (Cinema Club creators)
- Changes from Ulrich after testing
- [x] Beat board writer aids: column colours, emotional value + arc view, conflict, mood, characters, story threads, status, page estimates vs target, story dialog (logline, theme, want/need), filters
- [x] Home hub: left menu with Overview (stats, coming up, getting started, tips), Projects (search/sort), Crew planner, Gear stock list (value, serial, condition, availability, paste from Excel, export); room for Address book and Locations
- [x] Gear tracking: check out / check in to crew with due dates and history, who has what (by person / by project), availability strip, consumables with stock levels and low warnings (feeds project budget), kits
- [x] Business batch 1: Quotes & invoices (VAT, payments, PDF tax invoices, fill from budget/bookings), Address book (import, push to projects/planner), Company details + documents with expiry warnings
- [x] Business batch 2: Clients pipeline, Contracts & releases (e-sign on phone, POPIA consent, audit trail), Locations library
- [x] Admin → Help guide (every feature documented; updated with every change) + i18n duplicate/missing check (tools/check-i18n.mjs)
- [x] Round 1: Post-production per project (cuts, client feedback notes, feedback rounds, deliverables on the Overview), Expenses & profit (receipts, VAT, pay-backs, profit per project), Project templates (7 built-in + save your own)
- [x] Round 2: Activity bell (confirmations, contracts, comments, team edits; desktop alerts) + Team logins with roles (producer, coordinator, bookkeeper) in company workspaces
- [x] Plans: Free / Solo / Studio (+ extra logins) / Broadcaster, rand + dollar prices, plan locks, Admin gifts
- [x] Video review: uploads, frame-accurate timed comments with drawings and ranges, client review links with approval, Resolve marker export
- [x] Post schedule (Gantt) linked to the crew planner + project Media pool (files, folders, previews); Studio R549 / $39
- [ ] Post schedule extras: drag to link tasks, task templates per project template, "Coming up" on the Overview
- [ ] Media pool extras: send a video to Review, share a folder with a link, version stacks
- [ ] Review extras: side-by-side compare of two cuts, extra storage add-on, watermarking, image/PDF review
- [ ] Dollar billing through a merchant of record (e.g. Paddle) so international buyers pay in USD
- [x] New homepage: animated hero, workflow tour, full tool list, live pricing (`/api/prices`), FAQ
- [ ] Public help section (from the same guide, translated to Afrikaans)
