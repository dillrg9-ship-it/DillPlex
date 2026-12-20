# Dillplex website

Spanish-language site for the Dillplex game: game status, codes, community voting, bug reports and a TikTok/YouTube creator application. You run everything from a private admin page.

```
index.html      public site
admin.html      admin panel (opens at /admin)
api/            backend (Vercel Functions)
  site.js       public data: status, codes, current poll
  vote.js       saves a vote (one per person)
  bug.js        saves a bug report
  apply.js      saves a creator application
  admin.js      admin only: edit everything, read reports and applications
```

Data lives in an Upstash Redis database, connected through Vercel.

## Put it online (about 10 minutes)

Run these in a terminal, inside this `dillplex` folder:

1. **Install the Vercel CLI and log in** (skip if you already did):
   ```
   npm install --global vercel@latest
   vercel login
   ```
2. **Create the project.** When it asks which scope, choose your team (`latambloxs-projects`). Accept the other defaults.
   ```
   vercel
   ```
3. **Add the database.** On vercel.com, open the dillplex project, go to **Storage**, choose **Upstash for Redis** (free plan), create it, and connect it to the project. Or from the terminal, run `vercel install upstash` and pick Redis.
4. **Set your admin password.** Choose a long password that only you know, with 8 or more characters. The command asks you to type it:
   ```
   vercel env add ADMIN_PASSWORD production
   ```
5. **Publish:**
   ```
   vercel --prod
   ```
6. Open `https://<your-project>.vercel.app/admin`, log in with your password, then set the game status, add codes and create your first poll.

## Your own domain (later)

After you buy the domain, add it in the project's **Settings → Domains** on vercel.com, or run `vercel domains add yourdomain.com`. Vercel shows you which DNS records to set at the place where you bought it.

## Good to know

- **Voting:** each browser can vote once per poll, and each network can cast at most 5 votes per poll. That stops most cheating but not all of it.
- **Spam:** each network can send at most 5 bug reports and 3 creator applications per hour. The forms also include a hidden spam trap.
- **Privacy:** visitor IP addresses are never stored. Only a scrambled version is kept, and it's used only for the limits above. Creator applications ask applicants to confirm they're 13 or older.
- **Changing text:** headings, the creator perks and the other fixed text live in `index.html`. Edit the file, then run `vercel --prod` again.
