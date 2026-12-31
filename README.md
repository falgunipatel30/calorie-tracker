# Calorie and weight tracker

A phone-friendly web app for logging meals, water, weight, waist and hips. It has more than 500 Indian and world foods, works offline, and installs to the home screen. There is nothing to build: these files are the app.

The app opens at https://falgunipatel30.github.io/calorie-tracker/ once GitHub Pages is on. It links to its companion, [Gym coach](https://falgunipatel30.github.io/gym-coach/).

Both apps share one web address, so clearing browser data for `falgunipatel30.github.io` deletes the entries of both.

## Put it online with GitHub Pages

1. Create a new **public** repository on GitHub, for example `calorie-tracker`.
2. Choose **uploading an existing file**, drag in everything from this folder, and commit. `index.html` must sit at the top level, not inside another folder.
3. Open **Settings > Pages**. Under **Build and deployment**, choose **Deploy from a branch**, then `main` and `/ (root)`, and save.
4. Wait a minute or two. The app is at `https://falgunipatel30.github.io/calorie-tracker/`.

The code is public. Your entries are not: they stay in the browser on your phone.

## Install it on a phone

- **Android:** open the address in Chrome, then menu > **Add to Home screen**.
- **iPhone:** open it in Safari, then Share > **Add to Home Screen**.

Entries do not sync between devices. Use **Edit plan > Download backup** and **Restore backup** to move them.

## Turn on photo lookup (optional)

Photo lookup uses the Claude API, which is paid. The API key must never go in this repository or in the app, so a small Cloudflare Worker holds it.

1. Get an API key from the Claude Console and set a monthly spend limit there.
2. In `worker/wrangler.toml`, replace `falgunipatel30`.
3. In the `worker` folder, run:

       npx wrangler login
       npx wrangler secret put ANTHROPIC_API_KEY
       npx wrangler secret put APP_CODE
       npx wrangler deploy

   `APP_CODE` is a long password you make up. Anyone who has it can spend your API credit.
4. In the app, open **Edit plan > Connect photo lookup** and enter the worker's address and the same code.

This setup suits you and people you trust. A public app needs sign-in and a usage limit for each person.

## Changing the app

After you edit a file, also change `VERSION` in `sw.js`, so installed copies refresh their offline files.

Calorie figures are approximate. This app does not give medical advice.
