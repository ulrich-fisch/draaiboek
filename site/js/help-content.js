// Draaiboek: the help guide (shown to admins under Admin → Help guide; later the public help section).
// KEEP THIS UP TO DATE: every change to how the app works must update the matching article here,
// bump `updated`, and add a line to the "What's new" section. (Rule also in CLAUDE.md.)
// Format of `body`: a tiny Markdown — blank line = new paragraph, "## " subheading, "- " bullet, "1. " numbered step,
// "> " tip box, "**bold**", "`Ctrl+S`" for keys and buttons.
(function () {
  const S = [];
  const sec = (id, icon, title, articles) => S.push({ id, icon, title, articles });
  const art = (id, title, updated, body) => ({ id, title, updated, body: body.trim() });

  // ------------------------------------------------------------------
  sec('start', '🚀', 'Getting started', [
    art('account', 'Create an account and sign in', '2026-12-09', `
Draaiboek runs in the browser on any computer, tablet or phone. There is nothing to install.

1. Go to the Draaiboek website and click \`Create account\`.
2. Fill in your name, email address and a password of at least 8 characters.
3. Click \`Create account\`. You are signed in straight away and land on the **Overview** page.

Next time, click \`Sign in\` and use the same email address and password.

> Every new account gets a **14-day free trial of Studio**, no card needed. See "Plans, the trial and upgrading".`),
    art('plans', 'Plans, the trial and upgrading', '2026-12-10', `
Draaiboek has four plans. Storage is shared by video review uploads and the media pool. Open them from the account menu (click your initial, top right) → \`Plan\`, or from any \`See plans\` button.

## Free
For writers and students.
- Up to 3 projects.
- Every project module: script, beat board, breakdown, shot list, storyboard, schedule, call sheets, budget, cast & crew, media pool, post-production and post schedule.
- PDF, Fountain and Final Draft export.
- Video review with timed comments and the media pool, 2 GB of storage.

## Solo
For freelancers and one-person companies.
- Unlimited projects.
- Share projects with clients and crew. People you invite to a project are free guests.
- Video review with client review links, plus the media pool: 100 GB of storage.
- Crew planner, gear, locations, "ask to confirm" booking links and calendar links for crew.
- Quotes & invoices, expenses and the address book.
- Contracts with e-signature: 5 signing requests a month.

## Studio
For production companies with a team.
- Everything in Solo.
- **3 team logins** with roles (producer, coordinator, bookkeeper). Need more? Use \`−\` / \`+\` on the Studio card to add extra logins.
- Unlimited e-signatures.
- 500 GB of storage for video review and the media pool.
- Clients pipeline, profit per project and company documents with expiry warnings.

## Broadcaster
For channels and large production houses: 10+ logins, 2 TB of storage, onboarding and invoiced billing. Click \`Talk to us\`.

## Prices and currency
Switch between \`Monthly\` and \`Yearly\` (yearly = 2 months free), and between \`R · ZAR\` and \`$ · USD\`. South African visitors see rand first, everyone else dollars. Payments go through PayFast, which always charges in rand: with dollar prices the card shows a fixed rand amount (it says how much under the button) and the buyer's bank converts it.

## The trial
New accounts get 14 days of everything in Studio free, no card needed (still up to 3 projects and 5 GB of storage). Your plan and the days left show in the account menu and on the Overview page.

## Choosing, changing or cancelling
1. Open the plans, pick monthly or yearly and the currency, and (for Studio) the number of team logins.
2. Click \`Choose …\` and pay securely through PayFast. The plan switches on as soon as PayFast confirms the payment.
3. To change plan or the number of logins later, open the plans again and click \`Switch to …\` or \`Update Studio\`. Pay for the new plan; the old subscription stops automatically, so you never pay twice.

To stop paying, open the plans and click \`Cancel my subscription\` on the Free card. Your work stays. Anything your plan no longer includes opens look only.

## What happens to things your plan doesn't include
Menu items your plan doesn't include show a 🔒. They still open, so you can see your data, but look only, with a yellow banner and a \`See plans\` button. If you have more team members than your plan's logins, the people added first keep working and the rest wait ("waiting: over your plan's logins") until you add logins.`),
    art('find-way', 'Finding your way around', '2026-12-09', `
## The top bar
- **Draaiboek** logo: back to the Overview page.
- The path next to it (for example "All projects / Oom Paul") shows where you are; click a part to go back.
- ☀️ / 🌙 switches between light and dark mode.
- \`EN\` / \`AF\` switches the whole app between English and Afrikaans.
- 🔔 is the **activity bell**: what happened while you were busy (see "Activity bell").
- If someone added you to their company team, a **workspace switcher** appears on the left of the bell (see "Team logins").
- Your initial opens the account menu (plan, download data, privacy, sign out, delete account).

## The menu on the left
On the home side it has two groups:
- **Studio**: Overview, My projects, Crew planner, Gear, Locations.
- **Business**: Clients pipeline, Quotes & invoices, Expenses & profit, Contracts & releases, Address book, Company.

Inside a project the menu lists the project's modules (Write, Plan, Shoot, Manage, Finish).

Click \`« Collapse\` at the bottom (or press \`Ctrl+\\\`) to shrink the menu to icons and give the page more room. Your choice is remembered. On a phone the menu becomes a strip you can swipe sideways.

## Saving
Everything saves by itself a moment after you stop typing. The small status next to the buttons says \`Unsaved changes\` while it waits and \`Saved\` when it is safe. If you edit the same thing on two devices at once, Draaiboek warns you instead of overwriting the other change.`),
    art('language-theme', 'Language and light / dark mode', '2026-12-09', `
- Click \`EN\` or \`AF\` in the top bar. Every label, button and message changes language; your own text stays as you wrote it.
- Click ☀️ or 🌙 to switch between light and dark. The first time, Draaiboek follows your device's setting.
- Both choices are remembered on that device.`),
    art('preview', 'Preview (demo) mode', '2026-12-09', `
If the site is opened without its server (for example a preview link or the files opened straight from disk), Draaiboek switches to **preview mode**. A note on the Overview says so.

In preview mode your work is kept in that browser only. Sharing, signing links, calendar links and payments only work on the real site.`),
    art('account-menu', 'Your account: data, privacy and deleting', '2026-12-09', `
Click your initial in the top right corner:
- \`Download all my data\`: a file with all your projects and their documents.
- \`Privacy notice\`: how Draaiboek handles personal information (POPIA).
- \`Sign out\`.
- \`Delete my account\`: permanently deletes your account, projects, images and files. You must type your password. This cannot be undone, so download your data first if you want to keep it.`),
  ]);

  // ------------------------------------------------------------------
  sec('overview', '⌂', 'Overview (start page)', [
    art('overview', 'What the Overview shows', '2026-12-09', `
The Overview is the first page after signing in.

- **Greeting and date**, with quick buttons for the Crew planner and \`+ New project\`.
- **Numbers at a glance**: projects, pages written, shoot days ahead, items of gear and the money owed to you. Click a number to open that part.
- **Getting started**: a short checklist for new accounts (create a project, write a scene, add your team, list your gear). It disappears once everything is done, or click ✕ to hide it.
- **Recent projects**: your four most recently changed projects.
- **Coming up**: the next three weeks, day by day. It includes shoot days from your schedules, crew and gear bookings, deadlines, post-production deliverables that are due or late (🎞 / ⚠), gear that is due back or late, invoices due or overdue, company documents that expire, and clients to follow up. Click any line to open it.
- **Your tools** and a **tip of the day**.`),
  ]);

  // ------------------------------------------------------------------
  sec('projects', '▦', 'Projects', [
    art('create', 'Create, edit and delete a project', '2026-12-09', `
1. Click \`+ New project\` (Overview, My projects, or the dashed "New project" card).
2. Under **Start from**, pick \`Blank project\` or a template (see "Project templates" below). Picking a template also sets the type.
3. Give it a title, check the type (feature, short, series episode, music video, commercial, documentary, other) and optionally write a one-sentence logline.
4. Click \`Create\`. A blank project opens on the script; a project from a template opens on its budget.

On **My projects**, each card has ⧉ (save as template), ✎ (edit title, type and logline) and 🗑 (delete). Deleting removes the project and everything in it, permanently.

Use the search box and the sort menu (recently changed, title A–Z, most pages) to find projects.

> The free plan allows 3 of your own projects. Projects shared with you do not count.`),
    art('templates', 'Project templates', '2026-12-09', `
A template fills a new project with a sensible start so you don't build the same budget and crew list every time.

## Built-in templates
\`Corporate / brand video\`, \`Music video\`, \`TV / online commercial\`, \`Short film\`, \`Documentary / interview series\`, \`Event coverage\` and \`Podcast / studio series\`. Each one sets up:
- **Script**: a few starter scene headings with a line of action.
- **Beat board**: columns that fit the format (for example Hook, Problem, Solution, Proof, Call to action).
- **Budget**: the usual sections and lines with quantities (rates left empty for you).
- **Cast & crew**: the usual crew roles, without names.
- **Schedule**: the usual number of shoot days, without dates.
- **Post-production**: the usual deliverables with specs, and the number of feedback rounds.

Templates come in the language the app is set to (\`EN\` / \`AF\`) when you create the project.

## Your own templates
1. On **My projects**, click ⧉ on a project you're happy with.
2. Give the template a name. Tick \`Also keep the scene headings\` if you want the scene list too.
3. Click \`Save\`. It now appears under **Start from** with a ♥.

What is kept: crew roles and rates, budget lines and rates, the number of shoot days and their banners, deliverables and specs, feedback rounds, beat board columns and cards. What is left out: names, phone numbers, emails, cast, dates, budget actuals and the script text.

To delete one of your templates, click the × on it in the **Start from** list.

> Templates are private to your account.`),
    art('sharing', 'Share a project with your team', '2026-12-10', `
Sharing needs a paid plan (Solo or Studio) or the trial. The people you invite never cost extra.

1. Open the project and click \`Share\` in the top bar.
2. Type the person's email address, choose **Editor** (can change everything) or **Viewer** (can read and comment only) and click \`Invite\`.
3. If email sending is switched on they get an email. Otherwise tell them to sign in (or create an account) with that exact email address; the project then appears under their projects with "Shared by …".

Remove someone with \`Remove\` in the same dialog. People you shared with can leave a project themselves with \`Leave project\`.

Viewers see a "View only" note and can still comment.`),
    art('comments', 'Comments', '2026-12-09', `
In the script, open the comments list in the side panel. Pick a scene, type in "Comment on this scene…" and click \`Comment\`. Comments can be resolved (ticked off) and reopened, and deleted by the person who wrote them. Viewers can comment too.`),
  ]);

  // ------------------------------------------------------------------
  sec('script', '✎', 'Script editor', [
    art('writing', 'Writing: line types, Enter and Tab', '2026-12-09', `
The script is written on a real screenplay page. Every line has a type:

1. **Scene heading** (\`Alt+1\`): INT. HOUSE – NIGHT
2. **Action** (\`Alt+2\`)
3. **Character** (\`Alt+3\`)
4. **Parenthetical** (\`Alt+4\`)
5. **Dialogue** (\`Alt+5\`)
6. **Transition** (\`Alt+6\`): CUT TO:
7. **Shot** (\`Alt+7\`)

\`Ctrl+1\`…\`Ctrl+7\` also work. Or click a type in the Tools panel.

- \`Enter\` starts the next logical line (after a character comes dialogue, after dialogue a new character, and so on). An empty line + \`Enter\` drops back to Action.
- \`Tab\` switches the type of the current line.
- \`Shift+Enter\` makes a line break inside a line.
- Typing INT. or EXT. at the start of a line turns it into a scene heading.

Each scene gets a permanent number and identity, which the breakdown, shot list and schedule use, so they stay linked even when scenes move.`),
    art('panels', 'The side panels: scenes, characters, comments and tools', '2026-12-09', `
- **Left panel**: the list of scenes (click one to jump there), characters, and comments. Collapse it with \`Alt+[\`.
- **Right panel (Tools)**: line types, undo/redo, find & replace, go to scene, zoom, focus and typewriter mode, revision changes, session words and goal. Each section can be folded open or closed by clicking its title, and the whole panel can be hidden with \`Alt+\\\`. Your layout is remembered.
- The page count, scene count and estimated screen time update as you type.`),
    art('find', 'Find, replace and go to a scene', '2026-12-09', `
- \`Ctrl+F\` opens Find. Matches are highlighted on the page; \`F3\` / \`Shift+F3\` go to the next / previous one. Tick "Match case" if needed.
- \`Ctrl+H\` opens Replace: \`Replace\` changes the current match, \`Replace all\` changes every match.
- \`Ctrl+G\` goes to a scene by number.
- \`Esc\` closes Find.`),
    art('view', 'Zoom, focus mode and typewriter mode', '2026-12-09', `
- Zoom in / out with \`Alt+=\` / \`Alt+-\`, or \`Alt+0\` to fit the page to the window.
- **Focus mode** (\`Ctrl+Shift+F\`) hides everything except the page. \`Esc\` brings everything back.
- **Typewriter mode** (\`Alt+Y\`) keeps the line you are typing in the middle of the screen.`),
    art('revisions', 'Revisions and tracking changes', '2026-12-09', `
When a draft goes out and you start rewriting, start a new revision so changes can be tracked.

1. Click \`Start next revision\` in the Tools panel (or press \`Alt+R\`). Revisions follow the industry colours (blue, pink, yellow, green…).
2. Every line you change from then on gets a * in the margin.
3. \`Alt+M\` shows or hides the marks; \`Alt+↑\` / \`Alt+↓\` jump to the previous / next changed line. The panel shows how many lines changed.

The **breakdown** knows about revisions too: scenes changed in this revision get a "Rev" badge there, so you can check their breakdown.`),
    art('session', 'Session words and a writing goal', '2026-12-09', `
The Tools panel shows the words written in this session, pages and estimated screen time. Fill in a goal (number of words) and it tells you when you reach it.`),
    art('title-page', 'Title page', '2026-12-09', `
Click \`Title page\` to fill in the title, "Written by" credit, contact details and draft information. It is printed as the first page of the PDF.`),
    art('import-export', 'Import and export (Fountain, Final Draft, PDF)', '2026-12-09', `
Click \`Import / Export ▾\` at the top of the script.

- **Import**: choose a Fountain (.fountain, .txt) or Final Draft (.fdx) file. It replaces the current script (you are asked first).
- **Export PDF**: an industry-format PDF through your browser's print window (choose "Save as PDF").
- **Export Fountain**: plain-text screenplay format, opens in most screenwriting apps.
- **Export Final Draft (.fdx)**: opens in Final Draft.`),
    art('shortcuts', 'Keyboard shortcuts (and changing them)', '2026-12-09', `
Press \`Ctrl+/\` (or click \`All shortcuts\`) to see every shortcut.

To change one: click it, press the new keys, done. \`Esc\` cancels. \`Back to standard\` resets one, \`Reset all to standard\` resets them all. Some keys are kept by the browser or the system and cannot be used.

Your shortcuts are saved to your account, so they follow you to any device.

> On a Mac use ⌘ for Ctrl and ⌥ (Option) for Alt.`),
  ]);

  // ------------------------------------------------------------------
  sec('beats', '▤', 'Beat board', [
    art('basics', 'Plan the story on cards', '2026-12-09', `
The beat board (under Write in a project) is for planning before or while you write.

1. Start from a template: blank, three acts, Save the Cat, hero's journey or TV episode. It makes the columns (and colours).
2. Add cards to a column with \`+\`, and drag cards between columns or up and down.
3. Click a card to open it.

## Columns
Click a column's ⋯ menu to rename it, choose its colour (cards take that colour unless they have their own), move it, send the whole column to the script, or delete it. \`Column\` (top bar) adds one. Each column shows its page total.`),
    art('cards', 'What you can fill in on a card', '2026-12-09', `
- **Title**, scene heading and **what happens**.
- **Conflict**: who is up against whom.
- **Emotional value** from −5 (low point) to +5 (high point). If a scene leaves the charge where the previous one left it, the card shows "=" as a warning (every scene should shift something).
- **Mood** (tense, hopeful, funny…), **characters** in the scene, **story thread** (A, B, C, renameable) and **status** (idea → outlined → drafted → done).
- **Page estimate**, private **notes** and a card colour.`),
    art('story', 'Story details, threads and page target', '2026-12-09', `
Click \`★ Story\` to write the logline, theme, what the hero wants vs needs, the antagonist, genre and the target page count. Edit the story threads (names and colours) here too.

The top bar shows the total pages of all cards against your target.`),
    art('views', 'Board, Outline and Arc views; filters', '2026-12-09', `
- **Board**: columns of cards.
- **Outline**: everything as a readable list, with logline and theme at the top.
- **Arc**: a graph of the emotional ups and downs across the board, with the highest and lowest points, the biggest turn and how many scenes are flat.

The filter bar (search, character, thread, mood) dims cards that don't match.`),
    art('to-script', 'From cards to script and back', '2026-12-09', `
- Click \`To script\` on a card to add it to the script as a scene, in the right place. The card is linked and moves to "Drafted". \`Send all to script\` sends every unlinked card, and a column's ⋯ menu can send just that column.
- \`Scenes from script\` makes cards for scenes that are in the script but not on the board yet.
- "Open in script" on a linked card jumps to that scene in the editor.`),
  ]);

  // ------------------------------------------------------------------
  sec('breakdown', '⚑', 'Breakdown', [
    art('tagging', 'Break a script down', '2026-12-09', `
1. Open **Breakdown**. The scenes from the script are listed with their set, int/ext, day/night and length.
2. Pick a scene. Select words in the scene text and choose a category from "Tag as…": cast, extras, stunts, props, wardrobe, makeup, vehicles, animals, set dressing, special effects, visual effects, sound, music, equipment or notes.
3. Or type in a category's "Add…" box.
4. Write a one-line synopsis for each scene.

Characters who speak are added to Cast automatically. Scenes without tags show "to do".

Click \`Breakdown sheet\` to print one sheet per scene.

> Name an Equipment or Vehicles tag exactly like an item in your Gear list and the crew planner books it automatically on that scene's shoot days.`),
    art('revisions', 'What happens when the script changes', '2026-12-09', `
- Tags stay with their scene, even when scenes move.
- If a tagged word disappears from the scene text, the tag is flagged ⚠. Remove it (×) or click "Keep it anyway".
- Scenes changed in the current revision get a **Rev** badge; tick "Only revised scenes" to see just those.
- If a scene is deleted from the script, its breakdown is kept under "Omitted scenes" until you remove it.`),
  ]);

  // ------------------------------------------------------------------
  sec('shots', '🎞', 'Shot list and storyboard', [
    art('shots', 'Shot list', '2026-12-09', `
For each scene, \`Add shot\` and describe what we see (size, angle, movement, lens, notes). Reorder with the arrows. The total shows the number of shots and an estimate of shooting time. Scenes that left the script are kept in a separate list.`),
    art('storyboard', 'Storyboard', '2026-12-09', `
The storyboard uses the same shots. No drawing needed: add an image to each frame from a recce photo, a reference still or a screenshot. Drop or paste an image onto a frame, or click \`Add image\`. Replace or remove images any time. Images are shrunk in the browser before upload.`),
  ]);

  // ------------------------------------------------------------------
  sec('schedule', '📅', 'Schedule', [
    art('days', 'Build the shooting schedule', '2026-12-09', `
1. Click \`Add shoot day\` and set its date and call time.
2. Drag scenes from **Unscheduled** onto a day, and between days to reorder.
3. Add banners (lunch, company move) with \`Add banner\`.

\`Auto-schedule\` puts every unscheduled scene into new days, grouped by location, at about the number of pages per day you choose.

The summary shows the number of shoot days and how many scenes are scheduled. Delete a day and its scenes go back to Unscheduled.`),
    art('dood', 'Cast IDs and day out of days', '2026-12-09', `
Cast get numbers (cast IDs) used on the schedule and call sheets. The **Day out of days** shows for each actor when they start (SW), work (W), finish (WF), or do all three on one day (SWF). Print the shooting schedule as a PDF.`),
  ]);

  // ------------------------------------------------------------------
  sec('callsheets', '📣', 'Call sheets', [
    art('build', 'Make and send call sheets', '2026-12-09', `
Call sheets build themselves from the schedule: one per shoot day.

1. Fill in the production details once (company, producer, director, 1st AD, production phone).
2. Per day: crew call, shooting call, estimated wrap, location, address, parking, nearest hospital, weather, sunrise / sunset and notes.
3. Cast in that day's scenes are listed: fill in pick-up, makeup and on-set times.
4. Crew: \`Use crew from Cast & crew\` or \`Add crew member\` with role, name, phone and call time.
5. Print to PDF, or \`Email call sheet\` to people in Cast & crew who have an email address (choose who, edit the subject and message).

If email sending isn't switched on, \`Open in my email app\` prepares the email in your own program.`),
  ]);

  // ------------------------------------------------------------------
  sec('budget', 'R', 'Budget', [
    art('budget', 'Estimates, actuals and the top sheet', '2026-12-09', `
- Sections are grouped above the line, below the line, post-production and other. Add sections and lines; each line has an item, quantity, unit (day, week, flat, item) and rate.
- Fill in **actuals** as the money goes out; the over / under column shows the difference.
- Set the **contingency** percentage; the grand total includes it.
- \`Add cast & crew costs\` adds or updates lines from the rates in Cast & crew and the days in the schedule (lines filled this way are marked "From Cast & crew").
- Print the **top sheet**.

Consumables used on a project (Gear → Who has what → By project → \`Add to budget\`) land in an "Expendables" section. A planner job turned into a project brings its crew costs along.`),
  ]);

  // ------------------------------------------------------------------
  sec('contacts', '☺', 'Cast & crew (per project)', [
    art('contacts', 'The project\'s people list', '2026-12-09', `
One list per project for cast, crew, extras, locations and suppliers, with role, character, email, phone, rate and notes. Call sheets, the budget and the crew planner read from it. "Still to cast" lists speaking characters without an actor.

Only add people who agreed to it; their details stay private to your account.

> Add people from your company-wide **Address book** with one click instead of typing them again.`),
  ]);

  // ------------------------------------------------------------------
  sec('post', '🎞', 'Post-production (per project)', [
    art('overview', 'Track the edit to final delivery', '2026-12-10', `
Open a project and click **Post-production** (under **Finish** in the menu). It has three tabs: \`Versions\` (upload cuts and review them with timed comments, see "Review a cut"), \`Feedback\` (a notes list) and \`Deliverables\`. The number on each tab shows what is still open.

The tiles at the top show:
- **Latest cut** and its status.
- **Open notes**: feedback still to do.
- **Delivered**: deliverables done out of the total.
- **Next due**: the next deliverable date (orange when late).
- **Feedback rounds**: cuts sent so far / the rounds the quote includes. Type the included number in the little box. When you go over, it turns orange and says "over the limit!", handy before you agree to another round.

> Deliverables with a due date show up in **Coming up** on the Overview.`),
    art('versions', 'Versions (cuts)', '2026-12-10', `
Each version is one cut you send the client (rough cut, fine cut, final…).

## Upload a cut
1. Click \`⬆ Upload a cut\` and choose a video (MP4, MOV, WebM) or audio file (MP3, WAV, M4A). It becomes a new version named after the file.
2. A progress bar shows the upload; you can \`Cancel\`. Big files go up in pieces, so keep the page open until it says the file is ready.
3. The card then shows a thumbnail, the length, the size and how many comments it has. Click the thumbnail or \`▶ Review\` to open the review screen (see "Review a cut").

To add a file to a version you already have, click \`⬆ Upload the file\` on its card (or \`⬆ Upload a newer file\` to put a new export on the same version; the older files stay available in the review screen).

> Browsers can't play ProRes or DNxHD. Export a review copy as **H.264 MP4** (or MP3 / WAV for audio). Draaiboek checks the file before uploading and tells you if it won't play.

## Versions without a file
Click \`+ Add a cut\` to add a version by hand: **Name**, date, a **Review link** (Vimeo, Drive, Frame.io…) and what changed. \`Watch\` opens that link.

Each cut has a status you can change on the card: \`Cutting\`, \`With client\`, \`Changes asked\` or \`Approved\`. Uploading a file moves a new cut to \`With client\`; when a client approves it on their review link, it changes to \`Approved\` by itself. Click ✎ to edit or delete a version.

The bar at the top right shows how much storage you use on your plan (for example "6 MB of 100 GB used"). Review cuts and the media pool share it, across all your projects.`),
    art('review', 'Review a cut (the player)', '2026-12-10', `
The review screen fills the window: the video on the left, the comments on the right.

## Watching
- \`▶\` / \`Space\` / \`K\` plays and pauses. \`L\` plays (press again for 2× and 4×), \`J\` jumps back 5 seconds.
- \`←\` / \`→\` go one frame back or forward; with \`Shift\` one second.
- Click or drag on the timeline to jump; hovering shows the time there. Click the timecode to switch between timecode and minutes.
- Speed (0.5× to 2×), sound (\`M\`) and full screen (\`F\`) are on the right.

## Commenting
1. Pause where something needs changing (or just click in the comment box: the video pauses). The chip shows where the comment will go, e.g. \`@ 00:00:12:05\`.
2. For a stretch instead of one moment: play or step to the end point and click the chip; it shows "start → end".
3. To point at something, click \`✏\` (or press \`D\`), pick a colour and draw on the frame. \`↶\` removes the last line.
4. Type the comment and press \`Enter\` (or \`Send\`). \`Shift + Enter\` starts a new line.

Every comment shows as a coloured dot (the person's initials) on the timeline. Click a dot or a comment to jump to that exact frame and see any drawing. While playing, the comment at the current moment is highlighted.

## Working through comments
- \`Reply\` answers in a thread. \`Edit\` and \`Delete\` work on your own comments.
- Editors tick the box to mark a comment done; filter with \`All\`, \`To do\` and \`Done\`.
- New comments from others appear by themselves every few moments.
- The drop-down at the top switches between all the files of the project.

## Shortcuts
\`Space\`/\`K\` play · \`J\` back 5 s · \`L\` play / faster · \`←\`/\`→\` one frame · \`Shift\` + arrows one second · \`C\` or \`Enter\` comment · \`D\` draw · \`F\` full screen · \`M\` sound · \`Esc\` close`),
    art('review-share', 'Send a cut to the client for review', '2026-12-10', `
1. In the review screen, click \`🔗 Share for review\`.
2. Fill in **Who is it for?** (e.g. "Client"), how long the link works (\`7 days\`, \`30 days\` or \`Always\`), and tick \`They can leave comments\` and/or \`They can download the file\`. Tick \`Also include the other cuts of this project\` to share them all on one link.
3. Click \`Make the link\`, then \`📋 Copy\`, \`WhatsApp\` or \`Email\`.

The client opens the link on any phone or computer, no account needed. They type their name once, then watch, comment on moments (with drawings and ranges), edit their own comments and click \`✓ Approve this cut\` when they're happy. On a paid plan the page shows your company name and logo.

You see their comments straight away in the review screen, and the 🔔 bell tells you when they comment or approve. Under **Links already sent** in the share dialog you see how many times a link was opened, and \`Switch off\` stops it working.`),
    art('review-export', 'Hand comments to the edit (Resolve, notes, PDF)', '2026-12-10', `
In the review screen, click \`⇩ Export\`:
- \`Copy for the editor\`: the open comments as a numbered list with timecodes and replies, ready to paste into WhatsApp or an email.
- \`Add to the notes list\`: copies open comments to the **Feedback** tab (each only once), with who said it and the timecode.
- \`Markers for DaVinci Resolve (EDL)\`: type where your timeline starts (usually \`01:00:00:00\`) and download. In Resolve, right-click the timeline → Timelines → Import → Timeline Markers from EDL. Every comment becomes a marker at the right frame (open ones red, done ones green; ranges keep their length).
- \`Spreadsheet (CSV)\`: every comment with timecode, end, author, status and replies.
- \`PDF\`: a printable list. \`Download the file\` saves the cut itself.

## File settings (⚙)
Set the file's **Name**, **Frame rate** (23.976 to 60) and **Starts at timecode** so the timecodes in comments match your edit. \`Remove the file, keep comments\` frees up storage (the comments stay readable); \`Delete\` removes the file and its comments.`),
    art('feedback', 'Feedback notes', '2026-12-09', `
## Add notes one by one
In the row at the top choose the cut, type who said it (remembered for next time), an optional timecode and the note, then press \`Enter\` or \`+\`. If you start the note with a timecode (like \`01:12 make the logo bigger\`), it is moved into the timecode box for you.

## Paste a whole email
Click \`Paste notes\`, paste the client's email or list and click \`Add to list\`. Every line becomes a note; a timecode at the start of a line (\`01:12\` or \`00:01:12:05\`) is picked up. Bullets and numbers are removed.

## Work through them
- Tick the box when a note is done.
- ⊘ marks a note as \`Won't do\` (struck through, kept for the record).
- ✎ edits the timecode, who said it and the note; ✕ deletes it.
- Filter by cut and by \`To do\`, \`Done\`, \`Won't do\` or \`All\`.

\`Copy for the editor\` copies the notes you are looking at as a neat checklist, sorted by timecode, to paste into WhatsApp or an email. \`PDF\` prints them.`),
    art('deliverables', 'Deliverables checklist', '2026-12-09', `
List everything the client must receive and tick it off as it goes out.

1. Click a **Quick add** chip (Broadcast master, Web master, Social 9:16, Square 1:1, Cut-downs, Subtitles, Audio stems, Textless master, Stills / thumbnail, Archive) to add it with a typical spec, or click \`+ Add deliverable\` for your own.
2. Click a deliverable (or ✎) to change **What**, the **Spec**, the **Due** date and notes.
3. Tick the box when it is delivered. The date is noted and the progress bar fills up.

Late items show their due date in red, and appear as "Late delivery" on the Overview.`),
    art('schedule', 'Post schedule (Gantt chart)', '2026-12-10', `
Open a project and click **Post schedule** (under **Finish** in the menu). It shows every post-production task as a bar on a calendar, from the first edit day to delivery.

## Start quickly
1. Click \`⚡ Standard post schedule\` (or the same button on the empty page).
2. Pick the day post starts (it suggests the working day after your last shoot day), how many client feedback rounds the job has, and, if you like, the editor, colourist and sound person.
3. Click \`Make schedule\`. You get ingest, assembly, a cut-and-feedback loop per round, picture lock, colour grade, sound and titles side by side, online / conform, QC and delivery, each linked to the one before it.
4. Tick \`Replace the tasks that are there now\` to start over instead of adding to what is there.

## Add and change tasks
- \`+ Task\` adds a task, \`◆ Milestone\` a moment without length (like "Picture lock" or "Cut v1 to client").
- In the task window: **Name**, **Kind of work** (sets the colour), **Start**, **End** or **Working days** (weekends and South African public holidays are skipped), **Who works on it**, **In the crew planner**, **Starts after**, **Progress**, **Leads to deliverable** and **Notes**. \`🗑 Delete task\` removes it.
- On the chart: drag a bar to move it (it keeps its number of working days and lands on a working day), drag its left or right end to change the start or end, and click it to open it. Milestones drag the same way.
- A task without dates shows an empty row: click a day in that row to place it.
- \`↧ Sort by date\` puts the rows in date order. \`Days\` / \`Weeks\` zooms, \`Today\` scrolls to today. \`⎙ PDF\` prints the task list.

## Linked tasks
- **Starts after** links a task to the tasks it waits for; the chart draws an arrow from one to the other. A red arrow means a task starts before the work it waits for is done.
- With \`Keep linked tasks in order\` ticked, moving a task later pushes everything that waits for it along. Nothing is ever pulled earlier by itself.

## What else is on the chart
- Shaded columns: weekends and public holidays (grey), and this project's shoot days (amber).
- 📦 flags and red lines: deliverables with a due date (from Post-production → Deliverables). ⚑ flags: planner deadlines for this project.
- The tiles at the top show when post starts and ends, the working days, how much is done and how many tasks have crew clashes. Warnings appear when the schedule ends after a deliverable is due, or someone is busy.
> Link the Delivery task to a deliverable with **Leads to deliverable** to get a warning if it ends after the due date.`),
    art('schedule-crew', 'Post schedule and the crew planner', '2026-12-10', `
The post schedule and the crew planner work together.

## Who can you put on a task
The task window lists everyone in the crew planner's **Team** first, then this project's **Cast & crew**. Type a name under the list (\`Someone else (name)\` and \`+\`) for anyone else.

## How free are they
Next to each person the task window shows **✓ free** or **⚠** with what they are busy with on those dates: bookings in the planner, shoot days of any project they are in, other projects' post tasks, or days off. Tasks with a clash get ⚠ in the list and an orange outline on the chart.

The **Crew** rows under the tasks show each person on this schedule: their tasks here (in colour), what else they have on (grey stripes) and red where they are double-booked.

## Booking them
**In the crew planner** decides what the planner shows for the people on a task:
- \`Pencil them in\` (the default): a pencil booking.
- \`Book them (confirmed)\`: a confirmed booking.
- \`Don't book\`: nothing in the planner.

In the planner these bookings appear on each person's row with the project's colour and the task name, and count towards costs and hours like other bookings (working days only). Click one there and \`Ask to confirm\` to send the person a confirm link, or \`Open post schedule\` to change it. In the Projects view, the project gets one bar from its first post task to its last. To change the dates or the people, change the task in the post schedule.`),
  ]);

  // ------------------------------------------------------------------
  sec('media', '🗂', 'Media pool (per project)', [
    art('basics', 'Keep all the project files together', '2026-12-10', `
Open a project and click **Media pool** (under **Manage** in the menu). Keep anything the project needs here: footage, music, logos, graphics, stills, scripts, release forms, exports.

## Upload
- \`⬆ Upload files\` picks one or more files; \`📁⬆ Upload folder\` uploads a whole folder and keeps its subfolders.
- Or drag files or whole folders from your computer onto the page. Drop them on a folder tile to put them straight into that folder.
- Any kind of file, up to 20 GB each. Big files go up in parts and continue if the connection hiccups. A box at the bottom right shows the progress; \`Cancel\` stops what is still busy. Keep the page open until it says \`Uploads done\`.
- Images and videos get a thumbnail.

## Folders
- \`+ New folder\` makes a folder in the folder you are in. \`⚡ Usual folders\` makes Footage, Audio, Music, Graphics, Stills, Documents and Exports in one go.
- Click a folder to open it. The path at the top (🏠 Media pool › …) takes you back up.

## Find, sort and view
- \`Search all files\` searches names and notes in every folder; results show which folder a file is in.
- Sort by \`Name\`, \`Newest\`, \`Size\` or \`Type\`, and switch between tiles (▦) and a list (☰).
- The bar at the top right shows your storage. Review cuts and the media pool share it.`),
    art('files', 'Preview, move, rename and delete', '2026-12-10', `
## Preview
Click a file to open it. Images, videos, audio, PDFs and text files play or show right there; other files download. In the preview: \`⬇ Download\`, \`Rename\`, \`Move\`, 🗑 (delete), a **Note** (for example licence details) and a **Colour label**. The arrow keys (or ‹ ›) go to the next or previous file.

## Move
- Drag a file or folder onto a folder tile, or onto a folder in the path at the top.
- Or use ⋯ → \`Move\` and choose the folder. A folder can't go inside itself.

## Select several
Tick the box on a tile (or Ctrl/Shift-click) to select. The bar that appears lets you \`Download\`, \`Move\` or \`Delete\` them all.

## Rename and delete
⋯ → \`Rename\` or \`Delete\`. Deleting a folder deletes everything in it. Deleting can't be undone.

## Who can do what
Editors on the project can upload and change files. Viewers can look, preview and download.
> Files are private to the people on the project. Web pages and other files that could run code are only ever downloaded, never opened inside Draaiboek.`),
  ]);

  // ------------------------------------------------------------------
  sec('planner', '▤', 'Crew planner', [
    art('basics', 'How the planner works', '2026-12-10', `
The crew planner shows who works when, across all your projects and planner-only jobs.

- **Solid blocks** come from shoot days in your schedules (people in that project's Cast & crew) and from post schedule tasks (people on a task, see "Post schedule and the crew planner"). **Striped blocks** are bookings you made in the planner.
- Zoom between days, weeks and months, switch between the People and Projects views, filter by project, and click \`Today\` to jump back to today.
- Weekends and South African public holidays are shaded (a holiday on Sunday is also off on Monday).
- Clashes (someone booked twice, more gear out than you have, or booked on a day they don't work) are flagged; the header counts them.`),
    art('booking', 'Book someone', '2026-12-09', `
1. Drag across a person's row to book them for one or more days (or click a day).
2. Choose the project or planner job (or make a new job), the status, hours (leave empty for a full day) and a task.
3. Drag a booking to move it, or drag its edge to make it longer or shorter. Click it to edit or delete.

## Status
- **1st pencil / 2nd pencil**: provisional.
- **Confirmed**.
- **Declined**: kept for the record but not counted.`),
    art('confirm', 'Ask crew to confirm a booking', '2026-12-10', `
Solo, Studio or the trial.

1. Click a booking → \`Ask to confirm\`.
2. Send the link by email (if switched on), \`Copy link\`, or \`WhatsApp\`.
3. They open it on their phone, see the job and dates and tap Accept or Decline (with an optional note). No account needed.
4. The booking updates by itself, and you are emailed if email sending is on.`),
    art('team', 'Your team: rates, hours, working days and skills', '2026-12-09', `
Click \`Team\` to list your regular crew, editors and freelancers. They always appear in the planner, even without bookings.

For each person: name, role, email, phone, hours per day (capacity), rate (per day or per hour), skills / tags (used by "Who's free?"), working days (bookings outside them are flagged) and whether they **can see the planner**.

\`Calendar & phone\` gives each person:
- a private **calendar link** for Google Calendar, Apple Calendar or Outlook (pencils show as tentative, declined bookings are left out), and
- a **phone schedule** link: a simple page with their upcoming bookings and deadlines.
\`Make a new link\` stops the old one working.`),
    art('jobs', 'Planner jobs, deadlines and turning a job into a project', '2026-12-09', `
- **Planner jobs** are small jobs that don't need a full project (an edit, a corporate shoot). Give them a name, client and colour.
- \`Turn into full project\` makes a normal Draaiboek project from a job, moves its bookings over and adds its crew costs to the budget.
- **Deadlines**: add a delivery, review or other deadline to a project or job. They show in the header, on the row and on the Overview.`),
    art('tools', 'Who\'s free, repeat bookings, copying a week', '2026-12-09', `
- \`Who's free?\`: type a role or skill (e.g. Gaffer) and dates. Each match shows free, partly booked, booked or not a working day, with a \`Book\` button. Tick "Include gear & rooms" to search gear too.
- **Repeat**: when making a booking, repeat it every 1, 2 or 4 weeks. All bookings in a series can be deleted together.
- **Copy a week's bookings**: copy one week's bookings to another week (respects the project filter).`),
    art('gear', 'Gear and rooms in the planner', '2026-12-09', `
Gear and rooms appear as rows under "Gear & rooms". Drag along a row to book an item, choose how many and for which project or job. Booking more than you have is a clash.

Items named exactly like a breakdown Equipment or Vehicles tag are booked automatically on that scene's shoot days.

\`🎥 Gear\` opens a quick list; the full stock list (values, serial numbers, condition, check-outs) is on the **Gear** page.`),
    art('reports', 'Costs and reports', '2026-12-09', `
Click \`Costs\` to see rates and costs on bookings. \`Reports\` shows, per month:
- **Costs** per person and job (confirmed to pay vs still pencilled), with a "paid" tick per person.
- **Hours per person** and **hours per job**.

Manual bookings bill working days only (not weekends or public holidays); shoot days count every day. Export as PDF or Excel.`),
    art('sharing', 'Share the planner with your team', '2026-12-10', `
Solo, Studio or the trial. In \`Team\`, tick "Can see planner" for people (they need an email address). They sign in with that address and find your planner under **Team schedules** in the left menu. They see a view-only copy that updates whenever you open the planner, starting on their own schedule.`),
  ]);

  // ------------------------------------------------------------------
  sec('gear', '🎥', 'Gear', [
    art('stock', 'Your stock list', '2026-12-09', `
The **Gear** page (Studio menu) is your equipment list. The crew planner books from the same list, so nothing is typed twice.

1. Click \`+ Add item\`. Fill in the name, type (camera, lens, lighting, grip, sound, vehicle, room, other), how many, rental per day, replacement value each, serial number, where it is kept, condition (good / check before use / needs repair / out of service), own or hired (and from whom) and notes.
2. Or \`Paste a list\`: copy rows from Excel or Google Sheets (name, how many, rental per day, value, serial number) and paste. The type is guessed from the name; items already on the list are skipped.

The **Stock** tab groups items by type and shows for each one what is free today, who has it and when it is next booked. Filter by type, condition or search. The numbers at the top show items in stock, total replacement value, what is checked out (and late), consumables running low and items that need attention.

\`Excel\` downloads everything (stock, check-outs, consumables, activity, kits); \`Print / PDF\` prints the tab you are on.`),
    art('checkout', 'Check out and check in', '2026-12-09', `
1. Click ↗ on an item (or \`↗ Check out\` at the top).
2. Choose the item or a kit, who takes it, how many, the project or job (suggested from that day's booking), when it goes out and when it is due back.
3. Click \`Check out\`.

Items past their due date are flagged red on the Gear page and the Overview.

To check in: **Who has what** → \`↙ Check in\` (or \`Check in all\` for everything a person has). Set the date it came back, and optionally a new condition (e.g. needs repair) with a note, which is added to the item's notes. Each item keeps a check-out history.`),
    art('who', 'Who has what', '2026-12-09', `
- **By crew member**: a card per person with everything they have, due dates and late items, plus a list of recent returns.
- **By project**: per project or job, what is out now, what is booked, and which consumables were used and what they cost. \`Add to budget\` writes those costs into the project's budget (Expendables).`),
    art('availability', 'Availability strip', '2026-12-09', `
A grid of the next 14 or 28 days (use ‹ › to move) showing how many of each item, and how many complete kits, are free each day. Green = all free, amber = some, pink = none, red = double-booked, grey = out of service. Hover over a day to see who has it; click a day to book it.

A planner booking, an automatic breakdown booking and a check-out for the same project on the same day count as one set of gear, not three.`),
    art('consumables', 'Consumables (tape, batteries, drives…)', '2026-12-09', `
Things that get used up are kept on the **Consumables** tab.

1. \`+ Add consumable\` (or tap a quick-add idea): name, how it is counted (rolls, packs, each), how many on hand, "warn me below", cost per unit, where it is kept and where you buy it.
2. **−** logs what was used, for which project or job. **+** logs a restock (and can update the cost).
3. Items at or below their minimum show "Running low" (and "None left"), on the tab and in the numbers at the top.

Recent activity lists every use and restock.`),
    art('kits', 'Kits', '2026-12-09', `
Group gear that always goes out together (e.g. "Interview kit": camera, two lenses, lights, mics).

1. **Kits** tab → \`+ New kit\`. Name it, tick the items and how many of each.
2. Each kit card shows whether a complete kit is ready today and which item is short.
3. \`Check out kit\` or \`Book kit\` does the whole kit in one go.`),
    art('book', 'Booking gear from the Gear page', '2026-12-09', `
Click ▤ on an item, \`Book kit\`, or a day on the availability strip. Choose the project or job, status, how many and the dates. It warns if not enough is free. The booking is a normal crew planner booking.`),
  ]);

  // ------------------------------------------------------------------
  sec('locations', '📍', 'Locations', [
    art('library', 'Your locations library', '2026-12-09', `
1. Click \`+ Add location\`.
2. Add photos (they are shrunk before upload; ★ sets the cover photo), the name, type, status (idea / scouted / approved / not available), address, area, GPS, contact (from your address book or typed), fee per day or flat, tags and notes.
3. Fill in the practical details: permits, parking, power, toilets, noise, light (sun direction, windows) and access (hours, gate code, keys).

Search and filter by type or status. Each card shows the cover photo, status, fee and which projects use it.`),
    art('scripts', 'Locations from your scripts', '2026-12-09', `
\`Add … from your scripts\` (shown when the library is empty) offers the places in your scene headings (e.g. "OUPA SE PLAAS" from "EXT. OUPA SE PLAAS – DAG") as new ideas.

A location's "In your scripts" list shows projects whose scene headings use its name. Add other names it goes by in the scripts under **Tags** (comma between) so they match too.`),
    art('use', 'Using a location', '2026-12-09', `
Open a location for:
- \`Map\`: opens Google Maps at the GPS or address.
- \`Add to a project\`: adds it to that project's Cast & crew under Locations (with address, contact and parking notes), ready for call sheets.
- \`Location agreement\`: opens Contracts. In a location agreement, typing the location's name fills in its address.`),
  ]);

  // ------------------------------------------------------------------
  sec('pipeline', '◎', 'Clients pipeline', [
    art('deals', 'Track deals from enquiry to won', '2026-12-09', `
Every enquiry, pitch or quote is a **deal** on a board: Lead → Pitched → Quoted → Negotiating → Won / Lost.

1. \`+ New deal\` (or \`Add\` in a column). Fill in the deal name, client (from your address book, or make a new one), value, chance %, expected decision date, follow-up date, next step, where it came from and notes.
2. Drag a card to the next column as it moves along. Each move is logged; add your own notes to the activity log ("called, sent deck…").
3. The chance % follows the column (10 / 25 / 50 / 75 %) unless you type your own.

The numbers at the top: open pipeline value, the weighted forecast (value × chance), won this year, win rate this year and follow-ups due. Due follow-ups also show on the Overview.`),
    art('won', 'Quotes, winning and losing', '2026-12-09', `
- Open a deal → \`Make a quote\`: a new quote opens with the client and title filled in, linked to the deal (the card shows its number).
- Drag a deal to **Won**: Draaiboek offers to make the project straight away.
- Drag a deal to **Lost**: note why (price, timing…), so you can spot patterns.`),
    art('clients', 'Clients view', '2026-12-09', `
The **Clients** tab lists every client with their number of deals, open and won value, how much you invoiced them and what they still owe. Click a client to see their deals on the board; ＋ adds a deal for them.`),
  ]);

  // ------------------------------------------------------------------
  sec('invoices', '🧾', 'Quotes & invoices', [
    art('setup', 'Before your first quote', '2026-12-09', `
1. Fill in your company details, logo and banking details on the **Company** page; they print on every quote and invoice.
2. Click \`⚙ Settings\`: VAT registered (adds VAT to new documents), VAT %, payment terms (days), how long quotes are valid, number prefixes and next numbers (e.g. INV-0001), and standard notes for quotes and invoices.`),
    art('make', 'Make a quote or invoice', '2026-12-09', `
1. \`+ New quote\` or \`+ New invoice\`.
2. Choose the client (from the address book, or \`＋ New client\`; it is saved in the address book too), the project or job, a reference, the date and the due / valid-until date.
3. Add lines: description, quantity, unit (day, hour, week, item, flat, km) and rate. Add headings to group lines (e.g. Pre-production, Crew). Reorder with ↑ ↓.
4. Or \`Fill from…\`: lines from the **project's budget** (lines with a rate) or from **crew and gear booked in the planner** (working days × rate; public holidays skipped). Check the quantities and rates afterwards.
5. Optional discount % and VAT. Totals, VAT and balance are worked out for you.
6. Write notes and terms.

Everything saves by itself.`),
    art('send', 'PDF, email and statuses', '2026-12-09', `
- \`PDF\` prints a proper document with your logo, details, the client's details and VAT number, the lines, totals and (on invoices) your banking details with the invoice number as payment reference. It says **TAX INVOICE** when VAT is on and your VAT number is filled in.
- \`Email\` opens your email app with a ready-written message to the client. Attach the PDF yourself.
- \`Mark as sent\` when it has gone out.

Quotes: Draft → Sent → Accepted / Declined (Expired after the valid-until date). \`Turn into invoice\` copies every line into a new invoice.

Invoices: Draft → Sent → Part paid → Paid; Overdue after the due date.`),
    art('payments', 'Payments, cancelling and copies', '2026-12-09', `
- \`＋ Record payment\`: amount and date (part payments are fine). When the balance reaches zero the invoice marks itself Paid.
- Payments are listed on the invoice and can be removed.
- ⋯ menu: \`Duplicate\`, \`Back to draft\` (to edit a paid invoice), \`Cancel invoice\` (keeps the number, best practice for sent invoices) and \`Delete\`.

The numbers at the top: owed to you, overdue, paid this month and the value of open quotes.

> Have your bookkeeper glance at your first invoice to make sure it meets SARS's tax invoice requirements for your business.`),
  ]);

  // ------------------------------------------------------------------
  sec('money', '📈', 'Expenses & profit', [
    art('expenses', 'Record expenses and receipts', '2026-12-09', `
Open **Expenses & profit** in the Business menu.

1. Click \`Snap a receipt\` (opens the camera on a phone) or \`+ Add expense\`.
2. Fill in **What**, the **Supplier**, the date and the **Amount (incl. VAT)**. Leave \`Includes 15% VAT\` ticked if the slip has VAT on it; the VAT part is worked out for you.
3. Pick a **Category** and **For**: a project, a planner job, or \`Company overhead\`.
4. Under **Paid by**, choose \`The company paid\` or \`Someone paid from their own pocket\`. For the second, type who paid.
5. Click \`Save\`.

Use \`Add receipt photo or PDF\` in the dialog to attach the slip later (photos are shrunk to save space). Click any row to edit or delete it; 📎 opens the receipt, ⚠ means it still needs one.

The tiles show what you spent this month, the VAT you can claim, what you owe people and how many recent expenses have no receipt. Filter by month, project and category, or search. \`Excel\` downloads the month you are looking at for your bookkeeper.`),
    art('reimburse', 'Paying people back', '2026-12-09', `
The \`To pay back\` tab groups everything crew paid from their own pocket by person, with the total. When you've paid someone, click \`Paid back R …\` on their card and those expenses are marked as paid back.`),
    art('profit', 'Profit per project', '2026-12-10', `
Profit per project comes with Studio (and the trial). On Solo the tab explains it and offers \`See plans\`.

The \`Profit per project\` tab shows, for every project and planner job:
- **Budget**: the project budget's grand total (with contingency).
- **Quoted**: sent or accepted quotes (excl. VAT).
- **Invoiced**: invoices that are not drafts or cancelled (excl. VAT).
- **Costs**: expenses (excl. VAT) + confirmed crew bookings at their rates + confirmed gear bookings at their day rates + consumables used.
- **Profit** and **Margin** (profit as a part of what you invoiced).

Click a row to see the costs split up and how much has been received. **Company overhead** (expenses not linked to a project) is subtracted in the **All together** line.

> Profit is only as good as the numbers behind it: give crew and gear rates in the planner, and link expenses and invoices to the right project.`),
  ]);

  sec('contracts', '✍', 'Contracts & releases', [
    art('make', 'Make a contract from a template', '2026-12-09', `
1. \`+ New contract\` and pick a template: crew deal memo, talent release, location agreement, extras release or NDA (or one of your own templates).
2. Choose the language (English or Afrikaans), the project, and the person (from the address book, or type the name, email and phone).
3. Fill in the details the template needs (role, fee, dates, payment days, location, address or purpose). The contract text fills itself in as you type.
4. Edit the text directly if you need to. \`Rebuild from template\` throws your edits away and fills the template in again.

⋯ → \`Save as my template\` saves the current text as a reusable template (names, fees and dates become fill-in fields again).

> The templates are a plain-language starting point, not legal advice. Have a lawyer check the versions you use, especially for big jobs, minors or anything unusual.`),
    art('sign', 'Send for signing (on a phone)', '2026-12-10', `
Solo (5 signing requests a month), Studio (no limit) or the trial (5 a month). Your company details must be filled in first. When Solo's 5 are used up, Draaiboek offers Studio.

1. Click \`✍ Send for signing\`. If the person has an email address and email sending is switched on, the link is emailed; otherwise use \`Copy link\`, \`WhatsApp\` or \`Email\`.
2. They open the link on any phone or computer, read the document (they must scroll to the end), tick "I agree" and the POPIA consent, type their name and sign with a finger or mouse. No account or app needed.
3. The status updates by itself: Sent → Opened → Signed. You are emailed when they sign (if email sending is on).

Changed the text after sending? \`Resend link\`: the old link stops working and they sign the new version. ⋯ → \`Cancel the signing link\` stops it altogether.

Once signed, the text is locked.`),
    art('pdf', 'Countersign and the signed PDF', '2026-12-09', `
- \`Sign for the company\` lets you sign in the app too, so the PDF carries both signatures.
- \`PDF\` prints the contract with your logo, the text exactly as signed, both signatures and an audit line: who signed, when, when it was opened, their IP address and a SHA-256 "fingerprint" of the text. The fingerprint proves the signed text was not changed afterwards.`),
  ]);

  // ------------------------------------------------------------------
  sec('people', '☎', 'Address book', [
    art('people', 'Everyone you work with', '2026-12-09', `
One company-wide list of crew, cast, clients, suppliers and others.

1. \`+ Add person\`: name, type, company, role, skills and kit (comma between), phone, email, rate and per day / hour / flat, and notes. For clients and suppliers also the VAT number and address (used on invoices). Tick ★ Favourite to pin people.
2. Or \`Import\`: picks up everyone in your crew planner team and your projects' Cast & crew lists who isn't in the address book yet; untick anyone you don't want.

Search, filter by type and sort (name, type, favourites first). Each row has 📞 call, 💬 WhatsApp (South African numbers like 082… are converted automatically) and ✉ email.

Open a person to see the projects they worked on, their planner bookings and (for clients) what you invoiced them, and to:
- \`Add to a project\`'s Cast & crew,
- \`Add to planner team\`,
- \`New quote\` (clients).

\`Excel\` downloads the whole address book.`),
  ]);

  // ------------------------------------------------------------------
  sec('company', '🏢', 'Company', [
    art('details', 'Company details and logo', '2026-12-09', `
Click \`✎ Edit\` on Company details: registered name, trading name, registration number, VAT number, address, phone, email, website and banking details (bank, account holder, account number, branch code, account type). Click the logo box to upload your logo.

These appear on quotes, invoices and contracts. Banking details only appear on invoices.

> The **Team logins** card on this page is where you add your producer, coordinator or bookkeeper (see "Team logins").`),
    art('documents', 'Company documents and expiry warnings', '2026-12-10', `
Company documents come with Studio (and the trial). Company details and your logo work on every paid plan.

Keep the documents clients ask for in one place: tax compliance status (SARS), B-BBEE certificate or affidavit, COIDA letter of good standing, Central Supplier Database (CSD) report, CIPC registration, VAT and UIF registration, public liability and equipment insurance, bank confirmation letter, or anything else.

1. Click a chip under "Usually asked for" (or \`+ Add document\`).
2. Fill in the number or PIN, the issue date and the expiry date. Each type shows a hint (where to get it, how long it is valid).
3. \`Upload file\`: a PDF or photo up to 10 MB. Files are private to your account.

Documents are sorted with expired ones first. Anything expiring within 30 days is flagged here, in the numbers at the top and on the Overview. Click 👁 to open a file, ⇪ to replace it.`),
  ]);

  // ------------------------------------------------------------------
  sec('team', '👥', 'Team logins', [
    art('add', 'Add your team', '2026-12-10', `
Let the people who work for you use your company's Draaiboek with **their own login**, so nobody shares your password.

1. Open **Company** in the Business menu.
2. In the **Team logins** card, click \`+ Add someone\`.
3. Type their **Email**, **Name** and choose a **Role**: Producer, Coordinator or Bookkeeper.
4. Click \`Add to team\`. If email sending is switched on they get an email; otherwise tell them yourself.
5. They sign in (or create a free account) **with that same email address**. Until they do, the list says "hasn't signed up yet".

The card shows how many logins you use (for example "2 of 3 logins used"). Click \`Add more logins\` to add logins to your Studio plan.

To change someone's role, pick a new one in the drop-down next to their name. To take away their access, click ✕ and \`Remove\`: it works straight away.

> Team logins come with Studio (3 included; add more logins on the plans screen) and the 14-day trial (3). If your plan ends or has fewer logins than people, those added first keep working and the rest wait until you renew or add logins; nothing is deleted. A team can have up to 25 people.`),
    art('roles', 'What each role can do', '2026-12-09', `
Click \`What can each role do?\` on the Team logins card for the full table. In short:

- **Producer**: everything: projects, crew planner and gear, contracts, locations, address book, clients pipeline, quotes & invoices, expenses and company details.
- **Coordinator**: projects (change), crew planner and gear, contracts, locations and the address book. Company details look only. No money pages (pipeline, invoices, expenses).
- **Bookkeeper**: quotes & invoices, expenses, company details and the address book. Projects, crew planner, gear and the pipeline look only. No contracts or locations. A bookkeeper can't start projects.

Menu items a role can't use are simply not shown. On pages a role may only look at, a yellow banner says "You can look at this, but as … you can't change it", and nothing they do there is saved.

Only you, the owner, can delete projects, share a single project, manage the team and change the plan. Everyone keeps their own keyboard shortcuts.`),
    art('switch', 'Working in someone else\'s workspace', '2026-12-09', `
Once someone adds you to their team, a button appears in the top bar, on the left of the bell. It shows **My own account** or the company name and your role.

1. Click it and choose the company. The page reloads in that workspace: their projects, planner, books and so on (whatever your role allows).
2. To go back to your own projects, click it again and choose \`My own account\`.

Anything you create in a company workspace (a project, an invoice, a receipt) belongs to that company, not to you. Draaiboek remembers the workspace you were last in.

To stop working for a company, open the switcher while you are in its workspace and click \`Leave …\`. If the owner removes you, Draaiboek takes you back to your own account the next time you do something.`),
  ]);

  sec('activity', '🔔', 'Activity bell', [
    art('bell', 'What the bell shows', '2026-12-10', `
The 🔔 in the top bar shows a red number when something new happened. Click it to see the list, newest first:

- A crew member **confirmed** or **declined** a booking request (with their note).
- Someone **opened** or **signed** a contract you sent.
- A **comment** on one of your projects (or a project shared with you).
- Your team **changed** part of a project (for example "Coco changed the budget of Koffie ad") or **updated** a business page (quotes & invoices, expenses…). Autosave doesn't flood you: the same person and page shows at most once every half hour.
- A team member **started a new project**.
- Someone **commented on** or **approved** a cut in video review (from the app or a client review link), or a team member **uploaded** a cut. Clicking it opens the review screen.

Click a line to jump straight there. Opening the bell marks everything as read; new lines have a dot until the next time you look. Your own actions never show up in your bell.

In a company workspace the bell shows that company's activity, limited to what your role can see.`),
    art('desktop', 'Desktop alerts', '2026-12-09', `
Tick \`Desktop alerts\` at the top of the bell's list to get a pop-up on your computer when something happens while Draaiboek is open in a background tab.

1. Tick the box. Your browser asks whether Draaiboek may show notifications: choose **Allow**.
2. Leave Draaiboek open in a tab. It checks for news every minute.

> If the browser says notifications are blocked, allow them in the browser's site settings (the padlock next to the web address), then tick the box again. The setting is per browser, so tick it on each computer you use.`),
  ]);

  sec('admin', '⚙', 'Admin (owner only)', [
    art('accounts', 'Accounts and plans', '2026-12-10', `
Only the owner (OWNER_EMAIL) and admins (ADMIN_EMAILS) see Admin; everyone else gets "not found".

The **Accounts** tab shows numbers at a glance (users, paying, gifted, trials, sign-ups, active users, projects, planners, requests), a setup checklist (owner set, payments, email sending, file storage) and every account. Search accounts and, per account: \`Give a plan\` (choose Solo, Studio or Broadcaster, plus extra team logins) as a gift, \`Change gift\`, \`Remove plan\`, extend a trial or end a trial. People who pay through PayFast can't be changed here; they change or cancel their own plan.`),
    art('test-site', 'The test site', '2026-12-09', `
The test site (draaiboek-dev) has its own database and files and a striped "TEST SITE" banner. New features appear there first. Try them with your own account, then merge the pull request on GitHub; Cloudflare puts it on the live site automatically.`),
    art('help', 'This help guide', '2026-12-09', `
The **Help guide** tab collects how to use every part of Draaiboek. It is updated with every change and will become the public help section. Search it, jump between sections, or \`Print / PDF\` the whole guide.`),
  ]);

  // ------------------------------------------------------------------
  sec('trouble', '🛟', 'Troubleshooting', [
    art('faq', 'Common questions', '2026-12-10', `
## "Unsaved changes" doesn't go away
You may be offline. Keep the page open; it saves as soon as the connection is back.

## "The server is having a moment"
The site was just updated and is getting its database ready, which takes a few seconds the first time. Draaiboek keeps trying by itself (you see a countdown) and opens as soon as the server is back; you can also click \`Try again\`. If it stays for more than a few minutes, let the site owner know.

## "The server is still getting ready"
Same cause, shown on a single page or button instead of the whole app. Draaiboek already asks again a few times by itself before showing it; wait a few seconds and try again.

## Someone else changed it
If the same document was changed on another device or by a teammate, Draaiboek shows the newest version instead of overwriting their work.

## A shortcut doesn't work
Some keys are taken by the browser or your system (especially Ctrl+1…7 on some browsers; Alt+1…7 always work). Change it with \`Ctrl+/\`. On a Mac use ⌘ and ⌥.

## Emails don't arrive
Email sending must be switched on by the site owner (see the setup checklist in Admin). Until then use "Open in my email app", "Copy link" or WhatsApp.

## Links (signing, confirm, calendar) stopped working
A link stops working when a new one is made, when it is cancelled, or (for sharing and calendars) when the owner's paid plan or trial ends.`),
  ]);

  // ------------------------------------------------------------------
  sec('new', '✨', "What's new", [
    art('log', 'Changes, newest first', '2026-12-10', `
## 10 December 2026
- New homepage: a script page that turns into a shoot day, a tour of every stage (write, plan, shoot, crew & gear, post, business), the full list of tools and live prices in rand or dollars.
- Post schedule (under Finish in every project): a Gantt chart of the edit up to delivery, with linked tasks, milestones, a one-click standard schedule and warnings when delivery is late. People on a task are pencilled in or booked in the crew planner, and the chart shows when they are busy elsewhere.
- Media pool (under Manage in every project): upload any files and whole folders, organise them in folders, preview images, video, audio and PDFs, add notes and colour labels. It shares your plan's storage with video review.
- Studio is now R549 / $39 a month (R5 490 / $390 a year).
- Steadier start after an update: pages wait and ask again while the server gets ready, instead of showing "Something went wrong".
- Video review in Post-production: upload cuts, comment at the exact frame (with ranges and drawings), reply and tick off comments, send clients a review link to comment and approve without an account, and export comments as DaVinci Resolve markers, CSV, PDF or the notes list. Storage per plan: Free 2 GB, Solo 100 GB, Studio 500 GB, Broadcaster 2 TB.
- New plans: Free, Solo, Studio (3 team logins, add more) and Broadcaster, monthly or yearly (2 months free), with prices in rand or dollars. Tools your plan doesn't include show a 🔒 and open look only.
- Admin can give any plan, with extra team logins, as a gift.

## 9 December 2026
- Team logins: add a producer, coordinator or bookkeeper with their own login; they switch into your company's workspace and only see what their role allows.
- Activity bell: crew confirmations, contracts opened and signed, comments and your team's changes, with an unread count and optional desktop alerts.
- Post-production in every project: cuts with review links, client feedback notes (paste an email, timecodes picked up), feedback rounds, and a deliverables checklist that shows up on the Overview.
- Expenses & profit: snap receipts, VAT worked out, paying crew back, and profit per project (invoiced minus expenses, crew, gear and consumables).
- Project templates: start a new project as a corporate, music video, commercial, short, documentary, event or podcast, or save any project as your own template.
- Clients pipeline, Contracts & releases (signing on a phone with POPIA consent and an audit trail) and a Locations library.
- Quotes & invoices, Address book and Company (details, logo, banking, documents with expiry warnings).
- Gear: check out / check in, who has what, availability strip, consumables and kits.
- Admin: this help guide.
- Fixed: Cast & crew's "New person" button showed "New contract".

## 8 December 2026
- Home side redesigned: menu on the left with Overview, My projects, Crew planner and Gear.
- Beat board: column colours, emotional value and Arc view, conflict, mood, characters, story threads, status, page estimates, Story details and filters.
- Beat board added; breakdown follows revisions (⚠ changed tags, Rev badges, omitted scenes, to do).
- Light / dark mode, customisable shortcuts, collapsible scenes list.
- Script writing tools panel; collapsible menus.`),
  ]);

  window.HelpGuide = { sections: S, updated: S.flatMap((s) => s.articles.map((a) => a.updated)).sort().pop() };
})();
