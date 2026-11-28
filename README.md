# labtrack-web

[![CI](https://github.com/juanbezerra1/labtrack-web/actions/workflows/ci.yml/badge.svg)](https://github.com/juanbezerra1/labtrack-web/actions/workflows/ci.yml)

**A browser dashboard for the LabTrack API: React and strict TypeScript, types generated from the API's own OpenAPI
document, and tests that run on answers recorded from the real API.**

It is the third piece of a small chain. [labtrack-db](https://github.com/juanbezerra1/labtrack-db) is the PostgreSQL
schema of an invented biosignal lab, [labtrack-api](https://github.com/juanbezerra1/labtrack-api) is the REST API over it,
and this is the screen on top: studies, sessions, recordings, devices and their calibration. Every row it shows is
synthetic. What it is for is not the pages but the edges between a browser and an API: types that cannot drift from the
contract, errors shown in the API's own words, a lab that keeps its own clock whatever the time zone of the browser, a
key that never reaches a build, and tests that I have seen fail on purpose.

Português: [README.pt-BR.md](README.pt-BR.md)

![The overview: a card for each study, the calibration alerts and the sessions completed per month](docs/img/overview.png)

## At a glance

|                                                   |          |
| ------------------------------------------------- | -------: |
| Pages                                             |       11 |
| Operations of the API that it uses                | 18 of 23 |
| Of them, operations that change data              |        3 |
| Answers of the real API that the tests run on     |       28 |
| Runtime dependencies                              |        5 |
| Ways the tests are broken on purpose, all noticed |       26 |

If you only have five minutes, read [`docs/design-notes.md`](docs/design-notes.md) (why it looks like this, and the traps
I fell into), then [`tests/fixtures.test.ts`](tests/fixtures.test.ts), where every recorded answer is checked against the
OpenAPI document of the API.

## Quick start

You need [Node.js](https://nodejs.org/) 22.22.2 or newer (24.15 or newer, if you use the 24 line), which is what jsdom 31,
the environment of the tests, asks for, and the API running with its demo data (see the quick start of
[labtrack-api](https://github.com/juanbezerra1/labtrack-api); it listens on port 8000).

```bash
git clone https://github.com/juanbezerra1/labtrack-web.git
cd labtrack-web
npm ci
npm run dev
```

Open <http://localhost:5173>, leave the address as `/api`, paste a key of the API and press **Connect**. The demo key of
labtrack-api is public (it is in its `docker-compose.yml`), so do not publish the port of a computer that matters.

Things that go differently on your machine:

- **The API is not at `http://127.0.0.1:8000`.** Tell the dev server where it is:
  `LABTRACK_API_URL=http://localhost:8001 npm run dev`. On PowerShell the variable comes first:
  `$env:LABTRACK_API_URL = "http://localhost:8001"; npm run dev`. The `LABTRACK_API_URL=...` line also works in a file
  called `.env.local` (see `.env.example`), and the shell wins over the file.
- **You want to see what a read-only key sees.** Start the API with two keys, as `name:scope:key` separated by commas
  (`LABTRACK_API_KEYS=me:write:a-long-key-for-me-0001,viewer:read:a-long-key-to-view-0002`, keys of 16 characters or more) and connect with the
  `viewer` one: every button that would change something is off, and says why.
- **There is no Node on the computer.** Install the LTS version from nodejs.org, or on Windows 10 and 11
  `winget install OpenJS.NodeJS.LTS`, and open a new terminal. I have not run this app on Windows.

`npm run build` writes the static site to `dist/`, and `npm run preview` serves it on port 4173, forwarding `/api` to
the API like the dev server does.

## The pages

| Page                      | Address                                | What it does                                                                                                                                                             |
| ------------------------- | -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Overview                  | `/`                                    | A card for each study (enrolled of planned, and how far the participants are), the devices that need calibration, and the sessions completed per month, stacked by study |
| Sessions                  | `/sessions`                            | Every session, newest first, with filters (study, participant, status, room, from and to a day) that live in the address; "load more" follows the cursor of the API      |
| Schedule a session        | `/sessions/new`                        | A form that books a room, a researcher (only those employed on that day) and devices; the API's refusals appear under the fields they are about                          |
| Session                   | `/sessions/:id`                        | One session with its devices and recordings; a scheduled one can be cancelled or marked as no-show                                                                       |
| Recording                 | `/recordings/:id`                      | Channels, the quality control (passed, flagged, rejected), and the trials with or without their features                                                                 |
| Study                     | `/studies/:code`                       | Its participants and how far each is, filtered by group and progress                                                                                                     |
| Participants, Participant | `/participants`, `/participants/:code` | Everyone, by code only (they are pseudonymised); one participant's studies and sessions                                                                                  |
| Devices, Device           | `/devices`, `/devices/:id`             | Every device and whether a passed calibration covers it today or on a day you choose; one device with its calibrations                                                   |
| Reports                   | `/reports`                             | The two reports the database answers: monthly throughput (as a chart and as a table), and recordings made on days no calibration covered                                 |

## How it deals with the API

**Types come from the document of the API; errors do not.** `openapi/openapi.json` is a copy of what the running API
serves, and `src/api/schema.d.ts` is generated from it (`npm run api:types`). The calls go through `openapi-fetch`, so a
route, a parameter or a field that the document does not have is a compile error. The error answers are the exception:
the API answers every failure with a problem document (RFC 9457) that lists `where`, `message` and `type` for each wrong
field, but its OpenAPI document declares FastAPI's own error body (`loc` and `msg`) on thirteen routes, and declares no
401 or 403 at all. So the client reads an error body as `unknown` and checks it, and a test says which parts of the
document are wrong, so that the day the API fixes them the test is the one to say so.

**The contract is checked from three sides.** Every one of the 28 recorded answers is validated against the schema that
its operation declares (a JSON Schema validator, Ajv, reading the OpenAPI document itself). The requests that the app
sends (a new session, a cancellation, a quality-control result) are validated against the request schemas. And the
generated types are regenerated in a test and compared with the committed ones. A fourth kind of test runs against a
live API (below).

**A browser cannot call the API directly.** The API sends no CORS headers, so a page from another address is refused
before its request leaves. The dev server and the preview server therefore forward everything under `/api` to the API,
and the app talks to its own address. In production any reverse proxy can do the same job (see below).

**What a key may do is asked once.** There is no "who am I" route, so after a new connection the app tries a change
that the API is bound to refuse, on a session number that cannot exist: a read key is answered `403 read-only-key`, a
write key `404 session-not-found`, and nothing changes either way. The answer is kept with the connection, so a reload
does not ask again. The cost is one red line in the console of the browser when you connect, which the Connect page
says. A read key can look at everything; what would change something is switched off, with the reason.

**The key lives in `sessionStorage`**, in the tab that typed it, and goes only to the address typed next to it. It is
never in a build or in `localStorage`. Anything that can run a script in the page can read it, so use a read key for a
dashboard; the app loads no script from anywhere else.

**The lab's clock is the clock of the screen.** The lab is in `America/Sao_Paulo`; the API wants every moment with a UTC
offset and answers in UTC. Everything is shown on the wall clock of the lab, whatever the time zone of the browser, and
the form turns what you type into a moment with the offset of that day (`2018-12-01` is `-02:00`, because Brazil had
summer time then). The tests run with the clock of Tokyo for that reason, and CI repeats them in three other zones.

**Lists are pages.** Every list follows `next_cursor`; the app asks for 25 at a time. The API allows 200, but only 50
when the trials come with their features, and a test reads both limits from the OpenAPI document so that the page size
cannot outgrow them.

**Colour never carries a meaning alone.** A study has its own colour in the chart, whichever studies a filter leaves on
screen, and the chart has a legend and can be shown as a table. Light and dark follow the system.

**Accessibility, as far as I checked it.** The lint has the `jsx-a11y` rules. Besides that, I ran axe-core in a real
Chrome, with scripts that are not in this repository, over every page, the Connect page with a wrong key, the schedule
form with its errors showing, and the pages as seen with a read key, in light and dark, at 1360 and at 390 pixels: 72
runs, no violation. It found two things, both fixed and kept by a test: a table that scrolls sideways has to take focus
and have a name (`ScrollTable`), and the block that says what is connected is a named group. Because axe cannot decide
on text over SVG, I also measured the contrast of every piece of text from what Chrome painted: 3,446 pieces, and the
only one below the threshold was the Connect button while it is disabled (in light and in dark), which WCAG exempts. No
screen reader was used.

## Tests

```bash
npm test                               # everything below except the live tests and the mutation check
LABTRACK_TEST_TZ=America/Sao_Paulo npm test    # the same, with the clock of the lab
npm run check                          # types, lint, formatting, tests and build, as CI does
```

On PowerShell set the variable first: `$env:LABTRACK_TEST_TZ = "America/Sao_Paulo"; npm test`.

They cover each page against the recorded answers of the real API, with a stand-in for `fetch` that checks keys the way
the API does and remembers every call, so a test can say what the app asked for; the lab's time (clock changes
included) and the filters, as plain functions; the form to schedule a session and the API's refusals, shown under the
fields; what a read key can and cannot do; the contract, as above; and this documentation: the numbers in the table,
every link and path, the scripts that are named, and that the two READMEs have the same commands.

**Against a live API.** `npm run test:live` asks a running API (it needs `LABTRACK_API_URL`, `LABTRACK_READ_KEY` and
`LABTRACK_WRITE_KEY`) for every kind of answer, walks every list to its last page, checks each answer against the
document, checks that the document the API serves is still the one in `openapi/`, and checks the errors. It changes
nothing: the only writes it makes are the ones the API is bound to refuse. `npm run api:update` saves the document of
the running API and regenerates the types.

**Breaking the app on purpose.** `npm run mutation-check` copies the project, breaks the copy in 26 plausible ways (a
day taken in UTC, a retired device called late, a read key that may cancel a session, a cursor that is dropped...), and
checks that the test named next to each one fails. The last run caught 26 of 26 (in 32 seconds, on my machine). Two
other mutations that I tried were not kept, because they change nothing the tests could see (see the design notes), and
one that survived at first led to a new test: the second look at the clock after a clock change.

[`.github/workflows/ci.yml`](.github/workflows/ci.yml) runs the types, the lint, the formatting check, the tests and the
build on Node 22, 24 and 26, and the tests again in `America/Sao_Paulo`, `UTC` and `Asia/Kolkata`.

## Run it for real

`npm run build` makes a static site in `dist/`. Serve it from anywhere, with two rules: a path that is not a file answers
`index.html` (the pages are routes of the app), and `/api/` is forwarded to the API with the prefix removed. For nginx,
something like this; **I have not run it**, only its twin, `npm run preview`:

```nginx
server {
    listen 80;
    root /var/www/labtrack-web;   # the contents of dist/

    location /api/ {
        proxy_pass http://127.0.0.1:8000/;   # the slash at the end removes /api
    }
    location / {
        try_files $uri /index.html;
    }
}
```

The key travels in a header, so put HTTPS in front of it as soon as it leaves your own computer. To build for an API at
another address, set `VITE_LABTRACK_API_BASE` (the address the Connect page offers first); never a key, since a key in a
build is a key for everyone.

## Repository layout

| Path                            | What is in it                                                                                                                                               |
| ------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/api/`                      | The client (`client.ts`), the errors (`problem.ts`), the hooks of TanStack Query, the friendly types, and the generated `schema.d.ts`                       |
| `src/connection/`               | What is connected, where the key is kept, and the probe of its scope                                                                                        |
| `src/lib/`                      | Plain functions: the lab's time, the filters, the schedule form, the throughput series, formatting                                                          |
| `src/pages/`, `src/components/` | One file per page, and the pieces they share                                                                                                                |
| `openapi/openapi.json`          | The document of the API that the types are generated from                                                                                                   |
| `tests/`                        | The tests; `fixtures/` holds the 28 recorded answers, `support/` the stand-in for `fetch` and the contract helpers, `live/` the tests against a running API |
| `scripts/capture-fixtures.mjs`  | Records the answers of a running API into `tests/fixtures/` (`npm run fixtures`)                                                                            |
| `scripts/fetch-openapi.mjs`     | Saves the document of a running API (`npm run api:update`)                                                                                                  |
| `scripts/mutation-check.mjs`    | Breaks the code in 26 ways and checks that the tests notice (`npm run mutation-check`)                                                                      |
| `docs/design-notes.md`          | The decisions and the traps                                                                                                                                 |

## Limits

- **Five of the 23 operations of the API are not in the screen**: registering a participant, enrolling one, completing a
  session by delivering its recording, and storing recordings and trials. They are what an instrument or a script does,
  not a person at a dashboard; [labtrack-api](https://github.com/juanbezerra1/labtrack-api) has a guided tour for them.
- **Where it has been run.** Linux, and Chrome (driven by scripts that are not in this repository). The tests passed on Node
  22.22.2, 22.23.5, 24.15.0, 24.22.3 and 26.13.1 (not on 20: jsdom 31 does not load there), and in six time zones, on
  that machine. The workflow ran on GitHub on 27 November 2026, on the first commit, and the run is green (Node 22, 24
  and 26, and three time zones). Not run: Windows, Firefox, Safari, a screen reader, a real nginx.
- **Clock changes of the past.** Brazil has had no summer time since 2019, so nothing in 2026 depends on this: the form
  and the filters give the right offset for any day, the hour that was skipped is not refused, and on the one midnight
  that did not exist, "from that day" starts an hour early.
- **The document of the API is a snapshot.** If the API changes, `npm run test:live` says so, and `npm run api:update`
  is the way to follow it.
- **`npm ci` prints a notice that ESLint 9 is deprecated.** ESLint 10 does not install together with
  `eslint-plugin-jsx-a11y`, whose latest version (6.10.2) declares support only up to ESLint 9. I kept the notice instead
  of forcing a combination that the plugin does not list.
- **One red line in the console on Connect** (see above).
- **The data is synthetic**, and so is every name and code on screen.

## License

[MIT](LICENSE).
