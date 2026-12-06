# Deploy Xaven Property API

## What this Worker does
- `/health` — service health check
- `/geocode?q=...` — address-to-coordinate lookup for Malaysian project addresses
- `/nearby?lat=...&lon=...&category=education` — cached school/university search and 15-minute driving-time results
- Supports `healthcare` and `shopping` POI categories through the same endpoint
- Uses Cloudflare edge cache; no per-project coordinate lists or secrets are required

## Deploy
1. Open Cloudflare Dashboard → Workers & Pages → Create → Worker.
2. Name it `xaven-property-api`.
3. Open Edit Code and replace the starter code with the complete contents of `worker.js`.
4. Deploy.
5. Open Settings → Domains & Routes → Add → Custom Domain.
6. Enter `api.xavenproperty.com` and confirm. Cloudflare will configure the DNS record and HTTPS for the Worker.
7. Test `https://api.xavenproperty.com/health`. It should return `{"ok":true,"service":"Xaven Property API","version":"1.0"}`.

## Notes
- The Worker fetches OpenStreetMap Overpass and Valhalla from the server side, avoiding browser-to-Overpass CORS restrictions.
- Nearby POI responses are cached at the Cloudflare edge. The cache key includes coordinates and category.
- Driving times are route estimates, not live traffic. No result is claimed as within 15 minutes unless Valhalla returns a route within that limit.
- The current public map frontend uses the Worker for Education. Healthcare and Shopping can be switched to this shared endpoint after the Worker is live and tested.
- Project geocoding endpoint is ready for the Admin workflow; existing project Admin still needs its address-first form integrated separately.
