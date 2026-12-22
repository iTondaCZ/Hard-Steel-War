# Hard Steel News

`news.html` is a static page linked from the game. Articles, categories, publication dates and plain-text sections live in `news-data.js`. Add new entries there; the newest one automatically becomes the lead story and the rest are grouped by month. Each article has a shareable `https://news.hswar.cz/#post=<id>` URL. The community lives at `https://news.hswar.cz/#community`.

The portal keeps the game's dark olive/gold palette and has complete CZ/EN translations in `news-i18n.js`. It has four sections: News, Roadmap, Suggestions (`#community`) and Videos. A guest who clicks a vote button signs in first and the vote is then sent. No advertising network is connected.

## news.hswar.cz

The subdomain is served by Endora from the FTP folder `/_sub/news`; hswar.cz itself stays on GitHub Pages. Pushing to GitHub does not update the subdomain. Run `scripts/build-news-site.ps1`, upload `output/news-site.zip` and `output/unpack.php` to that folder in Endora's file manager with overwrite selected, then open `https://news.hswar.cz/unpack.php` once. It unpacks the site (`news.html` becomes `index.html`) and deletes both uploaded files. The subdomain has its own free, self-renewing Let's Encrypt certificate at Endora and redirects http to https. `hswar.cz/news.html` forwards to the subdomain and keeps article links working. Links to the game are absolute. Browser storage is separate for each address, so players sign in and choose cookies once on each.

## Roadmap / to-do list

Apply migrations 003, 004 and `202612130001_roadmap_delete.sql` in order after the existing News migrations. The public route is `news.html#roadmap`. Empty columns are intentional until editors create real tasks. No sample tasks or votes are stored in the production migrations.

Only the two addresses explicitly supplied by the owner are registered in the private `hsw_roadmap_editors` table. Both users must sign into an existing game account with a confirmed email. The server resolves their email from `auth.users`; nicknames, client flags, user metadata and submitted addresses cannot confer editor access. Browser roles cannot read or modify the allowlist.

News has a sign-in dialog using the same account and session format as the game. Passwords are sent only to Supabase Auth and never stored. Registration and password recovery open the game's existing account screen. Two article categories are displayed: News and Information.

The public `hsw_roadmap` RPC exposes tasks, aggregate upvote/downvote counts, score, the current user's own vote and a server-calculated editor permission. `hsw_roadmap_save` requires an authorized editor, locks the row, checks revisions and writes a private audit entry. `hsw_roadmap_delete` has the same editor and revision checks, removes the task with its votes, and keeps the deleted row in the audit (`after_data` null). Status accepts only todo, doing or done. Text is escaped in the browser; the server also rejects HTML, control characters and selected prohibited-content patterns. This pattern guard is supplementary, not a general language moderation guarantee; authenticated editor authorization is the primary protection.

`hsw_roadmap_vote` accepts registered player accounts and one vote per task: +1, -1, or 0 to withdraw. Retries are idempotent. The former 1–5 rating API is revoked. Deleted accounts cannot write and do not contribute to counts. Private tables have RLS enabled and no direct browser access.

Done tasks disappear from the public feed seven days after completion, including via direct RPC. Text edits do not restart the clock; reopening a task clears completion time. Records remain privately stored for history. No scheduled deletion job is necessary.

See [SECURITY-ROADMAP.md](SECURITY-ROADMAP.md) for executable adversarial checks and their limits. All four News migrations were applied to the live Hard Steel War EU project (`qbgneskwttgxmcktqkfr`) on 2026-12-12 in one transaction and recorded in `supabase_migrations.schema_migrations`. Both designated editor accounts were confirmed and active. Guest edit/vote access and direct task writes were verified disabled, and the public roadmap, proposal feed and comments RPCs returned HTTP 200. `202612130001_roadmap_delete.sql` was applied to the same project on 2026-12-13 (recorded as version `20261213205500`); `hsw_roadmap_delete` is executable only by `authenticated`, refuses non-editors with `roadmap_editor_required`, and no existing tasks were changed.

### Automatic translation

The roadmap shows every task in the visitor's chosen language, with a switch to the original. `scripts/news-translate.php` runs on Endora as `https://news.hswar.cz/translate.php`. It reads the public roadmap, detects the language (its own check for Czech, otherwise the service's), translates through the free MyMemory API and keeps the result in `cache/`, so each text is sent once. Editing a task translates it again. Visitors choose only the language; no visitor data and no arbitrary text reaches the service. If it is unavailable or its daily limit is used up, the original stays visible and is retried after ten minutes.

## Instagram and TikTok videos

`news.html#videos` contains three published Instagram Reels from hswar.game and eight game-related TikToks from the connected neplytegr.cz profile. Actual published IDs and dates are in `news-videos.js`. Each embed connects only after the visitor plays that video; the notice above the list says what the provider receives. Closing the player window or leaving the video section removes the frame. Visit analytics consent does not enable external embeds. Original video links remain available if a provider blocks embedding or requires login. The Instagram profile returned unavailable during the 2026-12-12 check, so playback availability cannot be guaranteed.

This is the verified connected archive, not an automatic future sync. Add verified new published permalinks to the array as they are posted. No Buffer credentials or private asset URLs are shipped to the browser. TikTok uses its [official embed player](https://developers.tiktok.com/docs/en/embed-player).

## Enable the shared community

Apply `migrations/202612120001_news_community.sql`, then `migrations/202612120002_email_proposals_comments.sql` in the same Supabase project's SQL Editor, after the existing account migrations through `202611240002`. If the first News migration is already applied, apply only the second. The frontend uses the same public project key as the game. No secret key belongs in frontend code.

The migrations create proposals, votes and per-article comments:

- `hsw_news_feed`: public proposals, counts and the signed-in player's vote state. No emails or account IDs.
- `hsw_news_propose`: email-only submission without registration or game sign-in. One submission per five minutes per normalized email, at most five per rolling 24 hours.
- `hsw_news_vote`: authenticated; one support vote per account per proposal. Setting the desired state is idempotent and a vote can be withdrawn.
- `hsw_news_comments`: public comments for one article slug. Returns the most recent 200 visible comments in chronological order, with no email addresses.
- `hsw_news_comment`: email-only comment with an optional display name (default: `Čtenář`). One comment per 30 seconds per normalized email, at most 20 per rolling 24 hours.

All three tables have RLS enabled and no direct browser access. Only the RPCs expose the required operations. Contact emails are stored privately and never included in public feeds; there is no public email lookup. Email entry does not verify address ownership. Names on comments are chosen by visitors and do not imply a verified identity. Concurrent submissions for one email share a database lock and cooldown. This is a per-email limit, not a guarantee against someone supplying different addresses.

Vote counts exclude accounts waiting for deletion. Deleting a game account removes its linked votes and legacy account-linked proposals. New email-only proposals and comments are independent of game accounts; administrators manage them separately by their private contact email. Public user text is escaped when rendered.

On a new project before migrations are applied, the news archive works and the community displays an explicit unavailable/preparation message with a retry button. It does not invent vote totals or pretend to save locally. The live project listed above already has these migrations applied; do not rerun them there.

## Moderate and review

Use the Supabase table editor as an administrator. New player submissions are public with `status = idea`; use `hidden = true` to remove inappropriate entries from the feed and voting. Available statuses are `idea`, `planned`, `in_progress`, `done`, and `declined`. Completed and declined entries no longer accept new support, but existing votes can be withdrawn. Do not grant table writes or moderation privileges to browser roles.

Comments are keyed by article slug (`news.html#post=<id>`). Hide a comment by setting `hidden = true` in `hsw_news_comments`. Changing an article slug changes its comment thread, so keep published slugs stable.

Two clearly labeled editorial discussion topics are seeded with zero votes. They are concepts, not promised additions. Remove or hide them if they are no longer relevant.

## Verify after applying

Open `news.html#community` as a guest and submit a proposal with an email, without signing in. Check that the public feed shows `Komunitní návrh` and never exposes the address. Open two different articles and check their separate comment threads. Submit a comment with an email and optional name; refresh and check it remains under the same article. Invalid emails and immediate repeat submissions should fail. Hidden proposals/comments must disappear. Sign in to test voting; guests still cannot vote. No live submissions are made by the automated Node tests.
