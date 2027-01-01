# Updating fracton.me

```
npm run deploy
```

This pushes the current commit to the `live` branch. The rest happens by itself:

1. GitHub builds the website and its sample server ([website.yml](../../.github/workflows/website.yml)) and offers the result in the [Website build](https://github.com/MeFracton/Fracton/releases/tag/website) release.
2. A cron job on the web host looks there every 10 minutes and installs a new build with `scripts/update-site.mjs`. It first makes the new pill and statistics data while the old version still runs, then switches.
3. When the pages or the API don't answer within five minutes, the version before it comes back by itself.
4. The run on GitHub turns green when fracton.me is on the new version, or red when it isn't.

A version tag does the same before it publishes the apps, because those use fracton.me's server. "Run workflow" under Actions > Update fracton.me also works.

## On the web host

- `~/fracton-app` has the server and the built site, `~/fracton.me` what visitors get. An update replaces `scripts/`, `src/lib/`, `data/statistics/`, `public/substance-search.json` and `dist/`. It never touches the samples (`data/live-samples/`), their photos, `.htaccess` or other files there.
- `~/fracton-backups` has the three versions before this one. To go back to one by hand, move its folders over the same ones in `fracton-app`, copy its `dist/` to `~/fracton.me` and restart the app under Setup Node.js App in cPanel. To install an older commit instead: `git push --force origin <commit>:live`.
- `~/fracton-app/update.log` says what was installed and what went wrong. A build that didn't work isn't tried again; run the workflow once more for that.
- New npm packages that the server needs aren't installed by an update. Add them under Setup Node.js App first.
- The cron job:

```
3,13,23,33,43,53 * * * * cd ~/fracton-app && /usr/bin/flock -n tmp/update.lock ~/nodevenv/fracton-app/20/bin/node scripts/update-site.mjs >> ~/fracton-app/update.log 2>&1
```

No password or key of the web host is stored on GitHub. Anyone who can push to this repository can change the site.
