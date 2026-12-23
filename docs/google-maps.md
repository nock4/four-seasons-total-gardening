# Optional Google address search and satellite view

Without `GOOGLE_MAPS_KEY`, the web build uses Photon suggestions, explicit Nominatim searches and the existing regional imagery, NAIP and USGS sources. With a key, address search uses Places (New) and the aerial opens in the Maps JavaScript API. There is no automatic fallback from Google to a government map. An uploaded drawing works without either provider.

## Set up a restricted browser key

1. In [Google Cloud Console](https://console.cloud.google.com/), open the project picker, choose **New project**, name it `FSTG Maps`, create it and select it. Under **Billing**, link a billing account. This can incur charges.
2. In **APIs & Services → Library**, enable **Maps JavaScript API** and **Places API (New)**. Leave Geocoding, legacy Places and Map Tiles off.
3. In **APIs & Services → Credentials → Create credentials → API key**, edit the key. Under **Application restrictions → Websites**, add only `https://four-seasons-total-gardening.pages.dev/*` and `http://localhost:*/*`. If the console requires a numeric port, use `http://localhost:5173/*` for Vite instead. Do not allow every Pages site. Under **API restrictions → Restrict key**, select only **Maps JavaScript API** and **Places API (New)**. Save. Wait a few minutes for restrictions to propagate.
4. In **Google Maps Platform → Quotas** select each enabled API. Filter for the method, select the daily quota and choose **Edit quotas**. Start with 200 Autocomplete requests/day, 50 Place Details requests/day and 50 Dynamic Maps loads/day. Submit each limit and check the effective value. Some methods only expose per-minute quotas. If so, set conservative limits (20, 5 and 5 per minute respectively where available); those do **not** enforce daily caps. Check daily usage in **Metrics** and disable the key if necessary.
5. In **Billing → Budgets & alerts → Create budget**, scope to this project, select monthly, set a fixed **$5** amount, and notify billing admins at 50%, 90% and 100% actual spend and 100% forecast. Confirm the email recipients. Alerts can arrive late and do not stop spending.
6. Supply `GOOGLE_MAPS_KEY` to the process running `pnpm --filter @fstg/web build` or `pnpm --filter @fstg/web dev` from the repository root. Open `localhost`, not `127.0.0.1`, for the live check. The browser key is public in compiled JavaScript. Never commit a key or use a server key. Remove the variable and rebuild to switch back.

## Usage and storage

One address search uses one session token and typically a few debounced Autocomplete requests (one per typing pause, plus an explicit submit). A selection calls Place Details once for `location` and `viewport`. No details for unpicked candidates. A search abandoned before selection can still be billed per request. Predictions sometimes omit ZIP codes; the picker shows what the provider supplies rather than querying every candidate.

Opening the satellite costs one Dynamic Maps load. Reopening a saved aerial in **Aerial photo** fetches fresh details by place ID and loads a new live map. No map loads for ordinary editing with the aerial closed. The app keeps only the ID and user drawings, including the pin adjustment in metres, not a Google address, geocode, viewport, screenshot or tile cache. The ID can identify the property. Google imagery is for live reference and positioning proposed beds, not digitizing existing buildings or property boundaries. Use your own survey for tracing. Files, Drive and plan pictures omit the Google reference.

[Monthly free usage caps by SKU](https://developers.google.com/maps/billing/pricing): 10,000 Autocomplete Requests, 10,000 Place Details Essentials, 10,000 Dynamic Maps, 10,000 Geocoding and 100,000 2D Map Tiles. The last two are **not used** here. The tiles allowance does not cover JavaScript map loads. Caps are shared across projects on a billing account. Check the [session pricing rules](https://developers.google.com/maps/documentation/places/web-service/session-pricing) and [Places policies](https://developers.google.com/maps/documentation/places/web-service/policies) before enabling.

## Check before release

From the repository root, with the normal Playwright browser available, run the intercepted browser test without credentials:

```sh
GOOGLE_MAPS_KEY=mock-only pnpm --filter @fstg/web build
GOOGLE_MAPS_KEY=mock-only pnpm --filter @fstg/web exec playwright test e2e/aerial.spec.ts -g 'Google build:'
pnpm --filter @fstg/web build
```

With a restricted real key, try `100 N Capitol Ave, Lansing, MI` and a spelling mistake. Check the predictions, Google logo and attribution, drag the pin, place a bed, save locally and reopen the aerial. Check billing metrics and verify a downloaded project contains neither the identifier nor coordinates. No app account is needed.
