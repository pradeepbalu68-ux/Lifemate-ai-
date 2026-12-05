# Leet Mind

Leet Mind is a browser-based prototype for organizing personal memories, recording meetings with browser-supported speech recognition, and finding saved notes and transcripts.

## Run it

Open `index.html` in a modern browser; it loads the application logic from `app.js`. Microphone capture generally requires HTTPS or localhost and explicit permission. Speech recognition support depends on the browser.

The static site can be hosted on GitHub Pages. Data is kept in browser storage on the device and browser profile in use. The local workspace and each business-preview work email use separate storage keys and IndexedDB databases, so notes, preferences, Recovery items, recordings, and files do not appear in another preview profile on the same browser.

## Prototype limits

- The assistant searches local text only. Quick, Balanced, and Thorough adjust the number/detail of search matches; they are not generative AI models, and no generative AI API is connected.
- Business sign-in is a local preview profile identified by work email, not verified authentication. Profile data is only separated in this browser; it is not encrypted, synced, or protected from other people using the same browser profile. Do not use it to protect business or confidential information.
- A production business deployment needs a backend, secure identity provider, access controls, shared data storage, backups, and a retention policy.
- Meeting detection and automatic recording are not included. Recording starts only after the user presses Start and grants microphone permission. Get consent from participants.
- Memories/settings use browser storage. Meeting audio and added files use IndexedDB. Recovery can restore items until they are permanently deleted or browser data is cleared.
- Export downloads notes and transcripts as JSON; original audio and file contents are not included in that export.

## GitHub

To publish the static prototype, create a repository, add these files, push the default branch, and enable GitHub Pages for that branch. The current workspace is not a Git repository and Git is not installed in the current environment, so no remote or push has been configured.
