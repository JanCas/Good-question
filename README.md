# Good Question

Live trivia for up to 12 friends on their own phones. Six categories, 120 questions (60 Classic and 60 Hard), 5-, 10-, 15- or 20-question games, timed questions, a leaderboard, and solo practice. No player account or ChatGPT login is required.

Choose **Hard** for the new challenging set, **Classic** for the original set, or **Mixed** to draw from both. Each category has ten questions at each level. Longer games use unique questions: choose Everything at any difficulty, or a single category with Mixed difficulty, for 15 or 20 questions. Single-category Hard and Classic games offer 5 or 10 questions.

## GitHub Pages

The complete static site is checked into `docs/`. Enable it in this repository:

1. Open Settings → Pages: https://github.com/JanCas/Good-question/settings/pages
2. Under Build and deployment, choose **Deploy from a branch**.
3. Select **main** and **/docs**, then Save.
4. Wait for GitHub's Pages deployment to finish. The expected URL is https://jancas.github.io/Good-question/ . It is not live until Pages is enabled and deployment succeeds.

One person creates a room and shares its invite link or six-letter code. Friends join on their own devices. The host starts and advances rounds.

### Keep the host online

The host's browser runs the room. Keep its game tab open and in the foreground, and keep the device awake. The game uses PeerJS Cloud to help browsers establish WebRTC connections. Some restrictive networks or NAT configurations can prevent a connection; try another network. There is no privately configured TURN relay. Room state is saved in the host's browser so refreshing can restore it, and players can reconnect. Closing the host tab stops the room until it is reopened. Switching the host to another device does not transfer the room.

This is a casual friends game: question data ships with the static site, and the host controls its clock and scoring. It is not designed to prevent someone from inspecting the source or tampering with their own browser. No microphone or camera access is used.

## Edit and test the Pages game

Use Node.js 24 or newer. There are no build dependencies for the Pages version.

- `npm run build:pages` regenerates docs/ from the shared interface, question bank, and pages/ logic. Commit docs/ after editing.
- `npm run test:pages` checks scoring, deadlines, token handling, host controls, full games, reconnecting, and the message transport using simulated peers.

Sources: `worker/game.html` for the shared interface; `worker/questions.json` for questions; `pages/core.mjs` for browser-hosted game rules; `pages/network.mjs` for connections; `scripts/build-pages.mjs` for the static build.

Live WebRTC connectivity and visual browser QA were unavailable in the original build environment. Simulated multiplayer tests passed.

PeerJS documentation: https://peerjs.com/client/getting-started and https://peerjs.com/client/faq . The page loads PeerJS 1.5.5 from unpkg and uses the public PeerJS signaling service and the library's default ICE configuration. Players need internet access to these services.

## Optional server-backed deployment

The original Cloudflare Worker implementation remains available. It uses D1 for room state and server-side scoring, so the host tab is only needed for advancing questions. It requires a Cloudflare account owned by the publisher.

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/JanCas/Good-question)

Accept the detected `npm run build` and `npm run deploy` commands. Deployment provisions D1 and substitutes its ID in wrangler.json. `npm run deploy` applies database migrations before deploying. The all-zero database_id is a template placeholder, not an account credential.

For a manual deployment, run `npm install`, `npx wrangler login`, and `npx wrangler d1 create good-question-trivia`. Put the returned database ID in wrangler.json. Then run `npm run build` and `npm run deploy`. Review Cloudflare's current terms, pricing and service limits before publishing.

`npm run build` builds the Worker and `npm test` tests the server-backed game. Rooms expire after 24 hours; expired database records are not automatically deleted.
