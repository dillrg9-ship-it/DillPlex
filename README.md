# Dillplex website

Spanish-language site for the Dillplex game: game status, a countdown to the next update, sneak peeks (pictures and text), codes, community voting, bug reports and a TikTok/YouTube creator application. You run everything from a private admin page.

```
index.html      public site
admin.html      admin panel (opens at /admin)
api/            backend (Vercel Functions)
  site.js       public data: status, codes, current poll
  vote.js       saves a vote (one per person)
  bug.js        saves a bug report
  apply.js      saves a creator application
  admin.js      admin only: edit everything, read reports and applications
  img.js        serves sneak peek pictures (cached by Vercel's CDN)
```

Data lives in an Upstash Redis database, connected through Vercel.

## Put it online

The site deploys from GitHub: every push to `main` goes live on Vercel automatically.

1. On vercel.com, import this repository (**Add New → Project → dillplex → Deploy**).
2. In the project, open **Storage**, create **Upstash for Redis** (free plan) and connect it to the project. Then redeploy (or push any change).
3. Open `https://<your-project>.vercel.app/admin`. The first visit asks you to **create your admin password**. Do this right away, because whoever opens /admin first sets it.

Forgot the password? In the project's **Settings → Environment Variables**, add `ADMIN_PASSWORD` with a new password (8+ characters) and redeploy. When it's set, it replaces the one you created.

## Your own domain (later)

After you buy the domain, add it in the project's **Settings → Domains** on vercel.com, or run `vercel domains add yourdomain.com`. Vercel shows you which DNS records to set at the place where you bought it.

## Good to know

- **Voting:** each browser can vote once per poll, and each network can cast at most 5 votes per poll. That stops most cheating but not all of it.
- **Spam:** each network can send at most 5 bug reports and 3 creator applications per hour. The forms also include a hidden spam trap.
- **Pictures:** the admin page shrinks each picture to 1600 px / about 1.5 MB before uploading. Small PNG and GIF files go up untouched so pixel art stays sharp. Up to 40 sneak peeks.
- **Admin password:** stored only as a scrypt hash in the database, never in plain text.
- **Privacy:** visitor IP addresses are never stored. Only a scrambled version is kept, and it's used only for the limits above. Creator applications ask applicants to confirm they're 13 or older.
- **Changing text:** headings, the creator perks and the other fixed text live in `index.html`. Edit the file, then run `vercel --prod` again.
