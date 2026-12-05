# Putting Jugnu online

About 10 minutes. Supabase keeps the logins and each person's data; GitHub holds the code; Vercel gives Jugnu its link.

## 1. Supabase (logins and saving)

1. Go to supabase.com, sign up, and create a **New project**. Name it Jugnu, pick the **Mumbai** region, set a database password (save it somewhere) and wait a minute or two while it starts.
2. Open **SQL Editor → New query**. Paste everything from `supabase-setup.sql` (in this folder) and press **Run**. It should say "Success".
3. Open **Authentication → Sign In / Providers → Email** and turn **Confirm email** off, then save. Your parents can then sign in straight after signing up, without waiting for an email.
4. Press **Connect** at the top of the project (or open **Project Settings → API Keys**). Copy two things:
   - the **Project URL** (looks like `https://abcd1234.supabase.co`)
   - the **Publishable key** (starts with `sb_publishable_`; older projects call it the **anon public** key)
5. Paste both into `config.js` in this folder (between the quotes), or send them to Claude to do it.
   Both are meant to be public. Never share the **secret** key or the database password.

## 2. GitHub + Vercel (the link)

1. On GitHub, create a **New repository** called `jugnu`. Private is fine.
2. On the empty repository page, click **uploading an existing file**. Open the jugnu folder on your Mac, press Cmd+A to select every file, and drag them onto the page. There are no subfolders, so this works in any browser. Then click **Commit changes**.
3. On Vercel: **Add New → Project**, import the `jugnu` repository. Framework preset: **Other**. Leave the build command empty. Click **Deploy**. You get a link ending in `.vercel.app`.
4. Back in Supabase: **Authentication → URL Configuration → Site URL**, paste your Vercel link and save. This makes "Forgot password" emails open Jugnu.

To update Jugnu later: upload the changed files to the GitHub repository (or let Claude push them). Vercel redeploys by itself in a minute.

## 3. On each phone

- **iPhone:** open the link in Safari → Share → **Add to Home Screen**.
- **Android:** open the link in Chrome → ⋮ → **Install app** (or **Add to Home screen**).

Each person taps **Create account**, enters their email and a password, then answers the short setup. Everyone's data is private to their own account.
