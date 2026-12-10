# Solar Water Heater Digital Twin — Remote Monitor + Home Keypad

## Architecture
- `index.html`: monitor and home-user keypad dashboards.
- `Code.gs`: bound Google Apps Script web app. Creates Sheets tabs, stores the latest state and telemetry, queues home requests, and returns queued commands to the master.
- `netlify/functions/sync.js`: public Netlify proxy to the Apps Script web app. No shared master token is used.

## Google Sheets / Apps Script
1. Open the target Google Sheet → Extensions → Apps Script.
2. Paste `Code.gs` into `Code.gs` and save.
3. Run `setupSolarTwin` from the editor once and authorize it. It creates `Live_Status`, `Telemetry_History`, `Sensor_Readings`, `Events_Log`, `Parameter_History`, and `Home_Requests`.
4. Deploy → New deployment → Web app. Execute as **Me**. Set access to **Anyone** (the endpoint is public and does not require a shared secret). Deploy and copy the `/exec` URL.

## Netlify
Set one environment variable:
- `APPS_SCRIPT_URL`: deployed Apps Script `/exec` URL.
`MASTER_TOKEN` is no longer used and can be removed. Redeploy the site after changing the function or environment variables.

## Use
1. On the monitor computer, open the hosted Netlify site or open `index.html` directly from your computer. Click **Connect this device as master**; no token is requested. A local file automatically sends sync requests to the hosted Netlify function.
2. Open the same Netlify URL on the home user's phone and select **Home user**.
3. Submit temperature and volume. The phone queues the request in `Home_Requests`; the master polls every ~2 seconds, applies it to the original simulation, and acknowledges it.
4. Monitor clients receive state snapshots about every 5 seconds. The simulation physics loop remains 100 ms on the master only.

## Security warning
- This option removes all shared-secret authentication. The Apps Script web app and Netlify sync endpoint are public; anyone who discovers the endpoint may read the current state, submit commands, or write data. Use only for a prototype/test deployment.

## Important
- Keep the master browser tab open and online. This browser currently runs the authoritative simulation; closing it stops the simulation.
- Google Sheets is near-real-time storage, not a high-frequency time-series database. Physics runs at 10 Hz locally; snapshots are batched every 5 seconds.
- `Sensor_Readings` and `Parameter_History` tabs are created for the schema; the current `publish` path stores full telemetry snapshots and queued events. Extend explicit sensor/parameter append calls if you require a row for every individual adjustment.
- Public home requests are constrained by input validation but do not include individual household login/PIN in this starter. Add user authentication/rate limits before using with real users.
- This is a software simulation only, not a safety-certified controller for a real water heater.
