import { mapsKey } from '../core/geo/google';
export function MapPrivacy() {
  return mapsKey ? (
    <>
      Google Maps receives addresses as you type and sees the map areas you view. This browser saves
      a place ID that identifies the location, not Google’s coordinates or imagery. Opening the
      aerial requests it again.{' '}
      <a href="https://policies.google.com/privacy">Google Privacy Policy</a> ·{' '}
      <a href="https://maps.google.com/help/terms_maps/">Google Maps terms</a>
    </>
  ) : (
    <>
      Photon suggests addresses as you type. Nominatim gets the address when you submit it.
      Government imagery services receive the map area. This app doesn’t save your search text.
    </>
  );
}
export function Privacy() {
  return (
    <main class="privacy-page">
      <a href="/">Four Seasons Total Gardening</a>
      <h1>Privacy</h1>
      <p>
        No app account. We don’t use analytics or set cookies. Your gardens stay in this browser
        unless you save a file, share them or choose Google Drive.
      </p>
      <p>
        Clearing site data can erase gardens in this browser. Save to Drive or a file to keep a
        backup.
      </p>
      <h2>Google Drive</h2>
      <p>
        When you choose a Drive action, Google loads its sign-in tool and sees your IP address and
        this site. Google may use cookies to sign you in. Access lasts until you close this tab or
        disconnect, unless it expires sooner. We never see your Google password.
      </p>
      <p>
        Google stores the file name and garden, including notes, in your Drive. Only this app can
        access its private folder, which doesn’t appear in your Drive file list. We can’t see your
        gardens or read your other files. Use “Open from Google Drive” to open, rename or delete a
        copy.
      </p>
      <p>
        Drive saves leave out the address search, map coordinates and aerial or plan picture. You
        can include the picture, which may show your address.
      </p>
      <h2>Maps and AI</h2>
      <p>
        <MapPrivacy />
      </p>
      <p>
        AI is optional. Yard photos go only to your own chat or, if you choose, to OpenAI with your
        key. The planner saves the sketch, not those photos.
      </p>
      <p>
        Questions?{' '}
        <a href="https://github.com/nock4/four-seasons-total-gardening/issues">
          Open a GitHub issue
        </a>
        . Issues are public, so leave out personal details.
      </p>
    </main>
  );
}
