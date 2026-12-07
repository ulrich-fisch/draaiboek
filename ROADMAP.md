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

## Phase 5: collaboration + business
- Share projects with team members (roles), comments, revision colours, real page-accurate pagination
- Plans and PayFast payments (like Stroom); link with Stroom/Stream Cinema Club creators
