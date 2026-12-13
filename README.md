# Good Question

Live trivia for up to 12 friends, playing on their own phones. Six categories, 60 questions, five- or ten-question games, 20-second questions, a live leaderboard, and solo practice. Players enter only a nickname and a room code; they do not need ChatGPT, GitHub, or Cloudflare accounts.

## Publish a public game

The owner needs a Cloudflare account. Once this public repository is uploaded, use:

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/JanCas/Good-question)

Review the deployment settings and the host's service terms and limits, then deploy. The setup provisions a D1 database and replaces the example database ID in wrangler.json. Accept the detected build command `npm run build` and deploy command `npm run deploy`. The deploy script applies the three database migrations before publishing the Worker. After deployment, share the public URL printed by Cloudflare; your friends use that URL to join rooms without an account.

If you use a different repository name, update the button URL above.

GitHub stores the code. Cloudflare runs the game and database. GitHub Pages alone cannot run this game's server.

This external deployment has not yet been executed. 

## Manual deployment

Use Node.js 24 or newer. Run `npm install` and `npx wrangler login`. Create a new database with `npx wrangler d1 create good-question-trivia`. Replace the example database_id in wrangler.json with the returned ID, keeping the binding named DB. Then run `npm run build` and `npm run deploy`.

## Source and checks

- worker/game.html: interface and client logic.
- worker/server.js: room API, authorization, deadlines and scoring.
- worker/questions.json: question bank, with the correct answer first in each source entry; options are shuffled for players.
- drizzle/: ordered schema migrations.

Run `npm run build` to generate index.js. Run `npm test` for a full two-player game and checks for hidden answers, authorization, scoring, duplicate answers, stale rounds, timeouts, room capacity and expiration. Tests run with Node 24 and no third-party dependencies. Browser visual QA was unavailable in the original build environment.

Correct answers earn 500–1,000 points based on server receipt time. Rooms expire after 24 hours; expired database rows are not automatically deleted. Player session secrets are stored on each player's device for reconnecting and are never included in shared room responses.

Official deployment documentation: https://developers.cloudflare.com/workers/platform/deploy-buttons/
