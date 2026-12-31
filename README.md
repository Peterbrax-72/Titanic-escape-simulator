# The SS Meridian Escape (Microsoft Store)

## Build the MSIX
1. The Partner Center product is **The ss meridian escape** (Store ID 9NTJ5T52TMPT).
2. Create a GitHub repository and push this folder to it.
3. The Store identity is already filled in (`store/build-msix.ps1`). The package name must be exactly a
   name reserved in Partner Center. To use another reserved spelling, add a repository variable
   `MSIX_DISPLAY_NAME` (Settings > Secrets and variables > Actions > Variables).
4. Actions > **Windows MSIX** > Run workflow. Download the artifact and unzip it.
5. Upload the `.msix` (not the zip) in Partner Center. It is unsigned on purpose; Microsoft signs it.

## Test offline
Open `ui/index.html` in Chrome or Edge. After changing anything in `src/`, run `npm ci` once, then `npm run ui`.

## Test the Windows app before submitting
Run `npm ci` then `npx tauri dev` (needs Node 20+ and Rust).

## Next version
`python store/bump-version.py 1.0.1`, commit, push.

## Store listing
Text, privacy policy, box art, poster, hero art and screenshots are in `store/listing/`.
Partner Center may ask for the privacy policy as a web link.
