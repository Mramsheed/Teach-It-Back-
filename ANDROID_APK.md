# Build the Teach It Back Android APK on GitHub

This repository includes:
- **Installable PWA** (works directly from Chrome on Android and Safari on iOS via the **Install** button in the header).
- **Capacitor Android config** (`capacitor.config.json`).
- **GitHub Actions APK workflow** (`.github/workflows/build-apk.yml`).

## Get your APK in 3 steps

1. Push this project to GitHub using the **GitHub** button in AI Studio.
2. Open your repository on GitHub and go to the **Actions** tab.
3. Wait for the **Build Android APK** workflow to finish (or click **Run workflow** manually), then download **`TeachItBack-APK`** from the **Artifacts** section.

## Optional: Use a custom published domain

By default, the APK wraps your live Teach It Back server URL from `capacitor.config.json` so AI features, live voice transcription, translation, and Firebase sync all work on mobile.

To point the APK to a different deployed URL:
- In GitHub, go to **Settings → Secrets and variables → Actions → Variables** and create a variable named `CAPACITOR_SERVER_URL` with your URL.
- Or pass a URL when clicking **Run workflow** in the Actions tab.

## Attach APK to a GitHub Release

Push a version tag (for example `v1.0.0`):

```bash
git tag v1.0.0
git push origin v1.0.0
```

The workflow will automatically build `TeachItBack-debug.apk` and attach it to a new GitHub Release.
