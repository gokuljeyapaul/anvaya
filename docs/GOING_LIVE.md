# Going live

How to put Anvaya on the internet for the first time. You need a browser and a password manager, and no terminal. Do the steps in order, all on one day: once the keys are saved, a clean-up runs every night, and it fails until step 7 has made the tables.

**Nobody has followed this guide yet.** Everything was tested against stand-ins, never against the real services. [What isn't proven](#what-isnt-proven) lists where it may go wrong.

There is no website to look at yet, only the part behind it. At the end, one address answers `{"ok":true}`.

Only want a page there for now, that says what is coming? See [Only the teaser](#only-the-teaser).

## Only the teaser

One page, `teaser/index.html`, at the address where Anvaya will be. It needs GitHub and Cloudflare, and nothing else in this guide. The nightly clean-up stays quiet, because it does nothing until its own keys are saved.

1. Do step 1 below: the environment `production`.
2. In step 3, do **The address** and **The account's number**, and make the token **For deployments**, with all four permissions. Later the app uses the same one. Now two secrets are saved: `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN`.
3. In the repository, open **Settings**, then **Secrets and variables**, then **Actions**, then the tab **Variables**. Choose **New repository variable**. Name `TEASER`, value `on`. It must be a variable of the repository, not of the environment `production`.
4. Open **Actions**, then **Teaser**, then **Run workflow**, on `main`. When it has a green tick, open `https://anvaya.dabll.ing`.

From now on the page is published again whenever it changes on `main`. To stop that, set `TEASER` to `off`. The page that is there stays.

| It says                                        | Do this                                                                                           |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| Nothing, and the run was skipped               | `TEASER` isn't exactly `on`, or it was saved in the environment and not in the repository         |
| Not saved in the environment called production | Save the one it names                                                                             |
| Cloudflare didn't say who has the address      | Check the account's number, and the permissions of the token                                      |
| Cloudflare refused the address                 | Remove the DNS record called `anvaya`, and check that the domain is **Active**. Then run it again |
| Anvaya itself is at the address now            | All is well. Set `TEASER` to `off`                                                                |

**When Anvaya itself goes live,** set `TEASER` to `off` before step 7. **Deploy** then takes the address from the teaser by itself, so remove nothing first. If you forget, the teaser still never takes it back. Afterwards you can delete the Worker called `anvaya-teaser` at Cloudflare.

## Before you begin

You need an account at each of these:

| Where                                     | What for                          |
| ----------------------------------------- | --------------------------------- |
| [GitHub](https://github.com)              | Holds the code, and runs the work |
| [Cloudflare](https://dash.cloudflare.com) | Runs Anvaya, and keeps the files  |
| [Supabase](https://supabase.com)          | The database, and signing in      |
| [Sarvam](https://dashboard.sarvam.ai)     | The AI                            |
| [Resend](https://resend.com)              | Email. Optional, and can wait     |

On GitHub, you must be allowed to change the settings of the Anvaya repository.

The keys you collect open everything. Keep them in your password manager. Never put one in a chat, an email, an issue or a file in the repository.

## 1. Make a safe place for the keys, on GitHub

1. Open the repository, then **Settings**, then **Environments**, then **New environment**.
2. Call it exactly `production`. The workflows look for that name.
3. Under **Deployment branches and tags**, choose **Selected branches and tags**. Add one rule, the branch `main`, so nothing else may use it.

From here on, "save it as `NAME`" means: open that environment, choose **Add environment secret**, type the name exactly as written, paste the value, and save. GitHub never shows a value again, but you can always replace it.

## 2. The database, at Supabase

1. Make a new project. Choose Mumbai as its region if your families are in India.
2. Let Supabase make the database password, or make a long one with **only letters and digits**. Keep it.
3. If it asks whether to turn on the **Data API**, say no. Anvaya doesn't use it.
4. Wait until the project is ready.

Then collect four things:

| Save it as            | What it is, and where                                                                                                                                                                                  |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `SUPABASE_URL`        | The project's address, like `https://abcdefgh.supabase.co`. In the project's settings, or under **Connect**                                                                                            |
| `SUPABASE_SECRET_KEY` | In the project's settings, under **API Keys**: a **secret key**. It starts with `sb_secret_`                                                                                                           |
| `DATABASE_URL`        | **Connect**, at the top of the page, then **Transaction pooler**. It ends in `:6543/postgres`. Put your password where it says `[YOUR-PASSWORD]`, and leave no brackets behind                         |
| `DATABASE_CA`         | In the **Database** settings, under **SSL Configuration**: download the certificate and open it with a plain text editor. Paste all of it, with the `-----BEGIN CERTIFICATE-----` and `-----END` lines |

Under **SSL Configuration**, also switch on **Enforce SSL on incoming connections**.

In the **Authentication** settings, under the sign-in providers, switch off **Allow new users to sign up**, and every provider except **Email**. People open their account through Anvaya, which makes the login itself. Nobody else should be able to make one: whoever took the email of somebody in your family there would keep them from opening an account here. **Set up** checks this in step 6, and stops while it is still on.

In the **Authentication** settings, under **Rate Limits**, switch on **IP address forwarding**. Anvaya tells Supabase which internet connection each wrong password came from. Without this, Supabase counts all of them as ours, and one person who keeps guessing could stop everybody from signing in with a password. It works only with a key that starts with `sb_secret_`.

## 3. Cloudflare

### The address

Anvaya will live at `https://anvaya.dabll.ing`.

1. `dabll.ing` must be listed under **Domains** in your Cloudflare account, and be **Active**. If it isn't there, add it, and follow what Cloudflare says about changing its nameservers.
2. Under its **DNS** records, make sure there is **no** record called `anvaya`. The deployment makes it. If the teaser is there already, its record is fine: leave it.
3. `dabll.ing/anvaya` leads to the same place only if `dabll.ing` itself has a DNS record with the orange cloud (**Proxied**). If it has none, that short address won't work, but everything else will.

### The account's number

Press `Ctrl K` (`Cmd K` on a Mac), type `Copy account ID`, and choose it. Save it as `CLOUDFLARE_ACCOUNT_ID`.

### A place for the files

1. Open **R2 object storage**. The first time, Cloudflare asks you to sign up for R2, and may ask for a card.
2. Make a bucket called exactly `anvaya`. Leave its location on **Automatic**, and don't choose a jurisdiction.
3. Don't give it a public address: no **Public Development URL**, no **Custom Domain**. Leave its **CORS policy** alone too. Step 6 sets that.
4. Back in the overview of R2, choose **Manage** beside **API Tokens**, then **Create Account API token**. Permission: **Object Read & Write**. Apply it to the bucket `anvaya` only.
5. Cloudflare shows the keys once. Save them:

| Save it as             | What it is                                                                                                     |
| ---------------------- | -------------------------------------------------------------------------------------------------------------- |
| `R2_ACCESS_KEY_ID`     | The **Access Key ID**                                                                                          |
| `R2_SECRET_ACCESS_KEY` | The **Secret Access Key**                                                                                      |
| `R2_ENDPOINT`          | `https://`, then the account's number, then `.r2.cloudflarestorage.com`. Nothing after it, not even the bucket |

### Two tokens

A token lets GitHub do something at Cloudflare for you. One is for every deployment. The other can change more, so it is only for step 6 and is deleted straight afterwards.

Choose your profile icon, then **Settings**, then **API tokens**, then **Create token**, then **Start from scratch**. Do that twice. What Cloudflare's website calls **Edit** is sometimes called **Write**.

**For deployments.** Save it as `CLOUDFLARE_API_TOKEN`.

| For                         | Permission          | Access |
| --------------------------- | ------------------- | ------ |
| Your account                | **Workers Scripts** | Edit   |
| Your account                | **Hyperdrive**      | Read   |
| The domain `dabll.ing` only | **Workers Routes**  | Edit   |
| The domain `dabll.ing` only | **Zone**            | Read   |

**For setting up.** Let it expire after 7 days. Save it as `CLOUDFLARE_SETUP_TOKEN`.

| For          | Permission                        | Access |
| ------------ | --------------------------------- | ------ |
| Your account | **Hyperdrive**                    | Edit   |
| Your account | **Account: SSL and Certificates** | Edit   |
| Your account | **Workers R2 Storage**            | Edit   |

There is another permission called **SSL and Certificates**, for a domain. That one isn't enough.

## 4. The AI, and two secrets of our own

1. At Sarvam, make an API key. Save it as `SARVAM_API_KEY`.
2. In your password manager, make two different passwords. Each has exactly **64 characters, only letters and digits**, no signs.
3. Save one as `LINK_SECRET`. Private links and invitations are made with it. If it ever changes, every question link and every invitation that was sent stops working, and a story that a parent is just looking at for their child has to be looked at once more. All counts begin again, such as wrong tries and new accounts. Passwords, passkeys, recovery codes and people who are signed in aren't touched. A link for a new password isn't made with it either, and still works for its hour.
4. Save the other as `SARVAM_CALLBACK_TOKEN`. It proves that a message really comes from Sarvam.

## 5. Email, now or later

Without email, Anvaya still works: whoever invites somebody gets a link to pass on. But nobody who forgets their password can choose a new one.

**Later:** do nothing.

**Now:**

1. At Resend, add a domain of yours to send from. Resend shows a few DNS records: add them at Cloudflare, and wait until Resend says **Verified**.
2. Make an API key that may only send. Save it as `RESEND_API_KEY`.
3. Save who the emails come from as `EMAIL_FROM`, like `Anvaya <hello@your-domain>`. Use the domain you added.
4. In the environment `production`, choose **Add environment variable**, not a secret. Name `EMAIL`, value `resend`.

## 6. Set up

This connects Cloudflare to the database, and lets the website put files in the bucket.

1. On GitHub, open **Actions**, then **Set up**, then **Run workflow**. Leave the branch on `main`.
2. Open the run and wait. The first time can take ten minutes. When all is well it ends with a green tick, and has said:

```text
Only Anvaya can open accounts at Supabase: yes
Cloudflare has the certificate: yes, it was just handed over
Hyperdrive may use the certificate: yes
The app has a login of its own: yes
Hyperdrive reaches the database directly: yes
The connection was saved as it should be: yes
Hyperdrive is safe to use: yes
The bucket has no public address: yes
The website may put files in the bucket: yes
```

`directly: no`, followed by `through the pooler: yes`, is fine too.

The app gets its own login at the database here, which can only read and write its rows. Its password is made anew each time and goes straight to Cloudflare, so there is nothing to save.

If it stops, its last line says why. Put that right, and run it again. It can be run as often as you like, and makes nothing twice.

| It says                                              | Do this                                                                                                                                                                                                         |
| ---------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Not saved in the environment called production       | Save the one it names                                                                                                                                                                                           |
| Only Anvaya can open accounts at Supabase: no        | In Supabase's **Authentication** settings, switch off **Allow new users to sign up**                                                                                                                            |
| Supabase didn't accept SUPABASE_SECRET_KEY           | Copy the secret key again                                                                                                                                                                                       |
| Supabase didn't answer as it should                  | Look whether Supabase has paused the project                                                                                                                                                                    |
| Cloudflare didn't show something                     | Check the account's number, and the three permissions of the token for setting up                                                                                                                               |
| Hyperdrive may use the certificate: not yet          | Wait a quarter of an hour                                                                                                                                                                                       |
| DATABASE_URL did not get into the database           | Look whether Supabase has paused the project. Then put the password in again. If it has signs in it, make a new one with only letters and digits, in Supabase's **Database** settings. Save `DATABASE_URL` anew |
| The database doesn't know the app's new password yet | Run it again in a minute                                                                                                                                                                                        |
| Cloudflare could not reach the database either way   | Look whether Supabase has paused the project                                                                                                                                                                    |
| Everybody could read it                              | In the bucket's settings, switch off its **Public Development URL**, and remove any **Custom Domain**                                                                                                           |

3. When it is green, delete the token for setting up **in both places**: at Cloudflare, under **API tokens**, and on GitHub, the secret `CLOUDFLARE_SETUP_TOKEN`.

## 7. Deploy

1. On GitHub, open **Actions**, then **Deploy**, then **Run workflow**, on `main`.
2. Wait. It runs every test, makes the tables, checks the connection, puts Anvaya on the internet, and asks whether it is well. It is stopped after 30 minutes.
3. Open `https://anvaya.dabll.ing/api/health`. It should say `{"ok":true}`.

Nothing goes live unless every step before it worked. If only the last one fails, the address may still be waiting for its certificate: open it yourself a few minutes later.

## 8. The same day

1. On GitHub, run **Clean up** once, with the choice **show**. It only says what it would clear.
2. At Cloudflare, open the Worker called `anvaya`, and look at its logs for errors.

After this, **Clean up** runs by itself every night at about 3 in the morning in India. It keeps every lost file and fails when there are unusually many: more than 20, or more than one in ten. It removes nothing at all once the database was put back from a backup, because that has forgotten the newest recordings. Find out why first. If they may really go, run it by hand with **clean**, and put the number it names under **lost**. `main` is never deployed by itself: each time, you run **Deploy**.

## Every name in one place

**Environment secrets**, in the environment `production`:

| Name                     | Needed by                | From step |
| ------------------------ | ------------------------ | --------- |
| `SUPABASE_URL`           | Set up, Deploy, Clean up | 2         |
| `SUPABASE_SECRET_KEY`    | Set up, Deploy, Clean up | 2         |
| `DATABASE_URL`           | Set up, Deploy, Clean up | 2         |
| `DATABASE_CA`            | Set up, Deploy, Clean up | 2         |
| `CLOUDFLARE_ACCOUNT_ID`  | Set up, Deploy, Teaser   | 3         |
| `R2_ACCESS_KEY_ID`       | Deploy, Clean up         | 3         |
| `R2_SECRET_ACCESS_KEY`   | Deploy, Clean up         | 3         |
| `R2_ENDPOINT`            | Deploy, Clean up         | 3         |
| `CLOUDFLARE_API_TOKEN`   | Deploy, Teaser           | 3         |
| `CLOUDFLARE_SETUP_TOKEN` | Set up. Then delete it   | 3         |
| `SARVAM_API_KEY`         | Deploy                   | 4         |
| `LINK_SECRET`            | Deploy                   | 4         |
| `SARVAM_CALLBACK_TOKEN`  | Deploy                   | 4         |
| `RESEND_API_KEY`         | Deploy, only for email   | 5         |
| `EMAIL_FROM`             | Deploy, only for email   | 5         |

**Environment variable:** `EMAIL`. Left out, there is no email. `resend` turns it on.

**Repository variable:** `TEASER`. Left out, the teaser isn't published. `on` turns it on.

Everything else is in [api/wrangler.jsonc](../api/wrangler.jsonc), and is no secret.

Some of those hold down what the AI costs:

- `DAILY_LIMIT_INR` is what everybody together may spend on it in a day, in rupees.
- `DAILY_SHARE_INR` is how much of that one person's things may cost in a day. With 20 of 75, four people can use up a day, so raise both before a demo.
- `HELPER_DAILY_MAX` is how many things one person can say to the voice helper in a day. `HELPER` set to `off` takes the helper away.
- `SAFETY_DAILY_LIMIT_INR` is what looking at everything that is shared may cost in a day, and `SAFETY_PERSON_DAILY_INR` one person's part of that. It is apart from the first. One person's part also says how long a recording or film can be at most, whatever the next two settings allow: 9 minutes with ₹5, and half an hour with ₹16. When it is used up, new things wait until the next day, and only their author sees them. There is no way to switch the look off, so without `SARVAM_API_KEY` nothing can be shared, and **Deploy** stops and says so.
- `MESSAGE_MOST_SECONDS` (60) is how long a recording or film in a post, a letter, a question or a reply can be, and `STORY_MOST_SECONDS` (300) a story told as an answer. They are short at first, to be raised slowly. The screens ask for them, so nothing else has to change. A longer message is refused before it is saved, and a longer story is kept closed, and opens within a day after you raise its number. For more than 9 minutes, raise `SAFETY_PERSON_DAILY_INR` as well. AI never works on more than half an hour (1800).
- `LINKS_DAILY_MAX` is how many private links one person can make in a day. All who answer through them have one share together, beside that person's own.
- `ASK_AGAIN_SECONDS` is how long an open screen waits before it asks what has changed. A higher number saves requests and database queries, and what was taken back stays on screens for longer.

`LIVE` is `cloudflare`, or `off`. Without it screens ask every `ASK_AGAIN_SECONDS`, which works as well and costs more requests.

### What live lines cost

All of it is counted, not measured. Somebody has Anvaya open for 20 minutes a day in 6 goes, hears about 15 rings meanwhile, and sends about 60 usual requests. About 30 changes a day concern them.

| People a day | Requests with live lines | Requests with asking every 5 seconds | Requests to objects | GB-s, at worst |
| ------------ | ------------------------ | ------------------------------------ | ------------------- | -------------- |
| 100          | 10,700                   | 30,000                               | 3,900               | 4,900          |
| 400          | 43,000                   | 120,000                              | 15,600              | 19,500         |
| 2,000        | 214,000                  | 600,000                              | 78,000              | 98,000         |

The free plan has 100,000 requests to the Worker, 100,000 to objects and 13,000 GB-s, each a day. So live lines are cheaper than asking, and are enough for about 900 people a day by requests.

- **GB-s are the unsure part.** At worst an object stays awake for 10 seconds after each ring, and then 260 people use up the day. If it sleeps at once, as Cloudflare says of WebSockets that hibernate, it is close to nothing. Look at it in Cloudflare's dashboard after the first day with families.
- **When the objects' day is used up**, opening a line answers `not_ready`, `seeChanges` says `live: false`, and screens ask every few seconds. Nothing else changes. That needs more requests, so raise `ASK_AGAIN_SECONDS` before `LIVE` is off for more than 300 people.
- **When the Worker's day is used up**, nothing answers any more, and open screens cover themselves after a minute. It fails closed.
- **The database counts too:** each time a screen asks, that is about 3 statements, of the 100,000 a day that Hyperdrive has for free. With 107 requests a person that is the first limit to be reached, at about 250 people. Then the Workers plan that costs $5 a month is due.

`SHARE_WAIT_MINUTES` is how long something private, or for a child, waits before others see it. It can't be less than 1.

`MEDIA_DAILY_FILES_MAX`, `MEDIA_DAILY_MB_MAX` and `MEDIA_TOTAL_MB_MAX` are how many files and how many megabytes one person can send in a day, and how many megabytes they can keep in all. `MEDIA_DAILY_CLIPS_MAX` is how many things they can say to the voice helper before those count as files too.

`NEW_ACCOUNTS_DAILY_MAX` is how many accounts can be opened in a day, by everybody together. A good invitation still works after that. `NEW_ACCOUNTS_NETWORK_MAX` is how many of them can come from one internet connection, invited or not.

Raise `NEW_ACCOUNTS_NETWORK_MAX` before many people open accounts in one place, such as a wedding, an office or a hall with judges, because they all share one connection. Phone companies also put thousands of people behind one, so raise it too when strangers are turned away. If more than 200 may come in a day, raise `NEW_ACCOUNTS_DAILY_MAX` as well. Then run **Deploy**. Put them back afterwards, because they stop programs that open accounts without end.

## When something changes later

- **A new database password:** save `DATABASE_URL` anew. Anvaya itself goes on, because it has its own login.
- **A new certificate from Supabase:** save `DATABASE_CA` anew. Then make a new token for setting up, run **Set up**, and delete the token. Until then, Anvaya may not reach its database.
- **If somebody may have got hold of the app's own login:** run **Set up** in the same way. It makes a new password, and the old one stops working.
- **The database or the bucket was replaced by another one:** both hold the same made-up id, so no clean-up removes anything while they differ. Put the right two together again.
- **Any other key:** save it, then run **Deploy**.
- **Before the first real person makes a passkey:** be sure of the address. Passkeys belong to `anvaya.dabll.ing`, and every one of them stops working if it changes. A password still works.
- **Another address:** change `WEB_ORIGIN` and `routes` in `api/wrangler.jsonc`, and the address in `api/r2-cors.json`. Then run **Set up** and **Deploy**. While there is only the teaser, run **Teaser** instead, and remove the old address from the Worker `anvaya-teaser` at Cloudflare, under **Domains**.

## What isn't proven

No real account existed while this was built. The first run is the first real test of all of this.

**Setting up**

- Whether Cloudflare answers as its published description says. We read the description, and never asked the real service.
- Whether asking again for a certificate that is already enabled is allowed. Set up does that to see how far it is.
- Whether Cloudflare can reach Supabase's direct address, which has only the newer kind of internet address (IPv6). If it can't, Set up tries the pooler, but only for the errors we expect.
- Whether Supabase lets us make a login of our own with a password that is already scrambled, and whether its pooler knows a new password at once.
- Whether the certificate from Supabase vouches for both addresses, and whether the file holds only one certificate, as Cloudflare demands.

**The teaser**

- Whether Cloudflare refuses to give an address that another Worker has, when it is told not to take it. We always look first, so this matters only if the teaser gets the address for the first time in the same seconds as **Deploy** does.
- Whether **Deploy** gets the address from the teaser. Wrangler, the program that deploys, does ask for that, and we saw it do so against a stand-in. For a few minutes some people may still see the teaser.

**Deploying**

- Whether the four permissions of the token for deployments are enough.
- The new address, its certificate, and `dabll.ing/anvaya`.
- Whether the tests and the deployment fit into 30 minutes on GitHub.

**Running, on Cloudflare's free plan**

- **Computing time.** The free plan allows 10 ms for each request and each minute's look. Here, cleaning a big picture took 22 to 56 ms and a 50 MB video 31 to 73 ms. So pictures and videos may well need the paid plan. What one quiet minute takes there hasn't been measured.
- **Questions to the database.** The free plan allows 100,000 a day. Every minute Anvaya looks whether there is something to do, which takes 10 of them, so 14,400 a day while nobody uses it. The rest is for people. How many a busy family uses hasn't been measured. Over the limit, everything that needs the database fails until midnight UTC.

**The other services**

- Whether Supabase counts wrong passwords for each visitor once **IP address forwarding** is on. Its documentation says so. We never asked the real service.
- Sending a file from a phone to the bucket.
- Sarvam calling back when a story is written down.
- Looking at what is shared: Sarvam's answers for words, pictures and voices, and Cloudflare's small copies and stills (`IMAGES` and `MEDIA` in `api/wrangler.jsonc`). Before a family comes, share made-up words, a picture, a voice and a film, and see that each arrives.
- Email through Resend.

Button and page names were taken from Cloudflare's and Supabase's documents where we had them, and from memory for the rest. If one has another name, look for the nearest.
