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
## Phase 4: budget, cast & crew, crew planner (Float-style)
- Budget in rand with categories and totals; contacts for cast/crew/locations/suppliers
- Crew planner: one calendar across all projects showing who/what is booked when, clashes and open days
## Phase 5: collaboration + business
- Share projects with team members (roles), comments, revision colours, real page-accurate pagination
- Plans and PayFast payments (like Stroom); link with Stroom/Stream Cinema Club creators
