# Titanic Escape Simulator (Microsoft Store)

## Build the MSIX
1. In Partner Center, create a new product (MSIX app) and reserve the name **Titanic Escape Simulator**.
2. Create a GitHub repository and push this folder to it.
3. The Store identity is already filled in (`store/build-msix.ps1`). If the reserved name is not
   "Titanic Escape Simulator", add a repository variable `MSIX_DISPLAY_NAME` with the exact reserved name
   (Settings > Secrets and variables > Actions > Variables).
4. Actions > **Windows MSIX** > Run workflow. Download the artifact and unzip it.
5. Upload the `.msix` (not the zip) in Partner Center. It is unsigned on purpose; Microsoft signs it.

## Test on your PC before submitting
Run `npm ci` then `npx tauri dev` (needs Node 20+ and Rust).

## Next version
`python store/bump-version.py 1.0.1`, commit, push.

## Store listing
Text, privacy policy, box art, poster, hero art and screenshots are in `store/listing/`.
Partner Center may ask for the privacy policy as a web link.
