# Draaiboek (READ FIRST)
Screenwriting + production planning web app (like StudioBinder / Celtx), by Fischbowl Productions.
Owner: Ulrich Fischer. He is not a coder: explain in plain language, small steps, with a one-line "what this does and why".
Working title "Draaiboek" (Afrikaans for screenplay); the name may still change.

## Stack (same pattern as Stroom/Stream)
- Cloudflare Worker `draaiboek` (`src/worker.js`) answers `/api/*`; static files in `site/` (no build step, plain JS + CSS).
- D1 database `draaiboek-db` (binding `DB`). Tables: users, sessions, attempts, projects, docs, user_docs, members, comments, orders, planner_access, requests, cal_feeds, settings.
- R2 bucket `draaiboek-files` (binding `FILES`) for storyboard images, keys `p<projectId>/<random>.jpg`, served only to the project owner.
- Scene elements in the script carry a permanent `id`; breakdown and shots point at scenes by that id.
- Script editor writing tools: right-hand panel `.se-tools` (line types, undo/redo, find & replace with CSS Highlight API, go to scene, zoom, focus mode, typewriter mode, revision changes nav, session words/goal). Shortcuts: Alt+1…7 (Ctrl+1…7 too) types, Ctrl+F/H/G, F3, Ctrl+/, Alt+= / Alt+- / Alt+0 zoom, Ctrl+Shift+F focus, Alt+Y typewriter, Alt+M marks, Alt+↑/↓ changes, Alt+R new revision, Alt+\ panel. View prefs in localStorage `draaiboek_se_*` (incl. folded sections). Module menu (`.rail`) collapses to icons on every project page (`.ws.rail-min`, Ctrl+\, localStorage `draaiboek_rail_min`).
- Home shell (app.js `homeShell`, `HOME_TABS`): left menu on every non-project page: Overview `#/` (greeting, stats, getting-started steps (hide = localStorage `draaiboek_onboard_hide`), recent projects, "Coming up" 3 weeks of shoot days + planner bookings + deadlines, tools, daily tip `ov_tips` split on |), Projects `#/projects` (search, sort `draaiboek_pj_sort`), Crew planner `#/planner`, Gear `#/gear`, soon pages `#/soon/addressbook|locations`, shared planners + Admin. Add new home tools to HOME_TABS. Project crumbs link to `#/projects`.
- Gear tab (`site/js/gear.js`): edits the planner doc's `gear[]` (same list the planner books from) with extra stock fields value, serial, location, condition ok|check|repair|out, source own|hired, supplier, notes; planner keeps unknown fields when it saves. Shows out today / next booking (manual + automatic from breakdown tags), paste a list (tab/; separated), Excel + print.
- Light / dark mode: `html[data-theme]` set in each page's <head> (localStorage `draaiboek_theme`, first visit follows the device); `site/js/theme.js` makes the ☀️/🌙 buttons (app top bar + `[data-theme-slot]` on static pages); light colours = `html[data-theme=light]` block at the end of app.css.
- Shortcuts are defined once in `site/js/hotkeys.js` (ids, defaults, user overrides). Users change them in the shortcuts dialog (Ctrl+/); saved in localStorage `draaiboek_hotkeys` and the user doc `prefs` ({ hotkeys }). Script panels: scenes list collapses (Alt+[ , pref `side_min`).
- Beat board (`site/js/beats.js`, doc kind `beats`): columns + cards (templates: blank, three acts, Save the Cat, hero's journey, TV). Cards are sent to the script as scenes (inserted after the nearest earlier linked card) and keep `sceneId`; "Scenes from script" makes cards for unlinked scenes. "Open in script" uses sessionStorage `draaiboek_goto` (scene id) which the script editor reads on load.
- Beat board writer aids: columns have `color`; cards carry value (-5..+5 emotional charge, "=" warns when unchanged from the previous valued card), conflict, mood, chars[], thread (story threads A/B/C, editable), status idea|outline|draft|done, pages estimate, notes. `story` = logline, theme, want, need, antagonist, genre, target pages. Views: Board / Outline / Arc (SVG emotional graph + facts). Filter bar (search, character, thread, mood) dims non-matching cards.
- Breakdown and revisions: tags stay with scene ids; tags whose words left the scene text are flagged (⚠, keep list `keep`), scenes changed since `script.revision.base` get a Rev badge + filter, breakdowns of deleted scenes show as "Omitted" until removed, untagged scenes show "to do". `Production.loadScenes()` returns `.revision`; `Production.elHash()` = the editor's line fingerprint.
- Shot list and storyboard share the `shots` document. Cast & crew is the `contacts` document (people[]).
- Per-user documents live in table `user_docs` (`/api/me/docs/<kind>`, kinds: planner). `/api/planner` returns every project's script/breakdown/schedule/contacts.
- Access: `accessProject()` gives owner | editor | viewer (table `members`, keyed by invited email). Viewers read + comment only. Comments in table `comments`.
- Plans: users.plan free|pro; Pro via PayFast (`src/payfast.js`, ported from Stroom, needs nodejs_compat) or OWNER_EMAIL. Free = 3 own projects, no sharing. New accounts get users.trial_ends = +14 days: Pro features (sharing) but still 3 projects (`proFeatures()` vs `isPro()`).
- Planner doc: bookings (status pencil|pencil2|confirmed|declined, statusAt), jobs (planner-only jobs), team (capacity, share, email, phone, rate + unit day|hour, calToken), paid ('YYYY-MM|personKey' -> true), showCosts, snapshot (what shared team members and calendar feeds see; table `planner_access`).
- Planner extras: gear[] ({id,name,kind,qty,rate/day}; bookings with `gear` id + `units`; clash when units > qty; items named like a breakdown Equipment/Vehicles tag are auto-booked on that scene's shoot days), deadlines[] ({target 'p:id'|'j:id', date, kind delivery|review|other, label}; flags in the header and on project/job rows), team `days` [1..7] working days (bookings outside are flagged). SA public holidays are computed in planner.js (`holidays(year)`, Sunday -> Monday rule), shaded, and not billed like weekends.
- Planner tools: "Who's free?" (role/skill search over team `tags` + roles, per-day free/partly/booked), repeat bookings (`series` id, every 1/2/4 weeks), copy a week, Reports dialog (costs / hours per person / hours per job; PDF via print, Excel via `site/js/xlsx.js`, no libraries).
- My schedule: public `site/my.html?t=<calToken>` reads `/api/cal/<token>.json` (upcoming bars + deadlines for that person); `site/js/mysched.js` renders it, also used in the shared planner view (defaults to the viewer's own row).
- Pencil/confirm: `/api/planner/requests` creates a token (table `requests`); crew answer on public `site/confirm.html` via `/api/confirm/:token`. Answers overlay the snapshot by bar `ref` and are applied to manual bookings by the client.
- Calendar sync: team member calToken -> table `cal_feeds`; public `/api/cal/<token>.ics` builds all-day events from the snapshot (pencils TENTATIVE, declined left out). Needs proFeatures.
- Crew costs: rates per team member (or contacts rate); manual bookings bill weekdays only; monthly report in the planner; "Turn into full project" writes Crew lines into the budget (`Budget.template()`).
- Admin: `isAdmin()` = OWNER_EMAIL or ADMIN_EMAILS (comma list). `/api/admin/overview|users|users/:id` (grant_pro -> plan_period 'gift', remove_pro, extend_trial, end_trial; paying PayFast users can't be downgraded here). Screen `#/admin` (`site/js/admin.js`); non-admins get 404.
- Test site: `wrangler.jsonc` env `dev` = Worker `draaiboek-dev` with its own DB `draaiboek-dev-db` + bucket `draaiboek-dev-files`, var STAGE=dev (striped banner, noindex). Cloudflare builds branch `dev` with `npx wrangler deploy --env dev`.
- If `/api/me` answers 5xx the app retries, then shows "try again"; it only falls back to local/demo mode when there is no server at all.
- Email (`/api/projects/:id/email`): optional secrets MAIL_FROM + RESEND_API_KEY, or a `send_email` binding named EMAIL. Only emails people in that project's contacts.
- Each project module stores ONE JSON document in `docs` (kind = script | breakdown | shots | storyboard | schedule | callsheets | budget | contacts), with optimistic version locking.
- Code and API names are English. All UI text lives in `site/js/i18n.js` in English AND Afrikaans: add every key in both. Keep the humour light and tasteful.
- With no server (preview link / opened from disk) `site/js/store.js` switches to local mode and keeps data in the browser.

## Test
- Server: `node --experimental-sqlite tools/test-worker.mjs`
- Run locally: `node --experimental-sqlite tools/dev-server.mjs` then open http://localhost:8787

## Workflow
Claude pushes a branch and opens a pull request, and also force-pushes that branch to `dev` so it appears on the test site (draaiboek-dev). Ulrich tries it there with his own account, then merges; Cloudflare deploys `main` to the live site automatically.
See ROADMAP.md for the phases.
