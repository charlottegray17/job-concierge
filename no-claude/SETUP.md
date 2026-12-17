# Job Concierge: no Claude needed

This version runs entirely inside a Google Sheet. You don't need Claude, a paid account or any coding. Setup takes about 10 minutes.

Every morning it:

1. checks the job boards of the companies on your watchlist
2. keeps only the roles that match your titles, places and salary floor
3. adds them to **Job Matches** with a star rating, what matched and any watch-outs
4. marks roles that have vanished from a board as **Closed**
5. emails you a short digest (and stays quiet on days with nothing new)

It never applies, messages or signs up for anything. It researches; you decide.

## Set it up

1. **Make a blank Google Sheet** at [sheets.new](https://sheets.new) and give it a name, e.g. *My Job Search*.
2. **Open the script editor.** In the sheet, go to **Extensions → Apps Script**. Delete the code that's already there.
3. **Paste in the script.** Open [`Code.gs`](Code.gs), click **Copy raw file** (top right of the file), paste it into the editor, then click **Save** (the disk icon).
4. **Reload the sheet.** Go back to your sheet's tab and refresh it. A **Job Concierge** menu appears next to Help (it can take a few seconds).
5. **Run Job Concierge → 1. Set up.** Google will ask you to allow the script access. It needs to:
   - edit this sheet
   - create your two forms
   - read public job boards
   - send your digest email
   - run every morning

   You'll see *"Google hasn't verified this app"*: that's normal for a script you've pasted in yourself. Click **Advanced → Go to (your project) → Allow**.
6. **Fill in your questionnaire.** Use **Job Concierge → 2. Open my setup questionnaire**. Your answers land on the **My Criteria** tab, and any companies you list go on the **Watchlist**.
7. **Try it.** Use **Job Concierge → Run search now**. After that it runs by itself between 8 and 9 every morning.

## Adding companies

The search can only check companies it knows about, so your watchlist is what makes it good. Add a company whenever you spot one, in either of two ways:

- **The "Add a company" form.** The link is on the *Start here* tab. Bookmark it on your phone so you can add a company the moment you see one.
- **The Watchlist tab.** Paste the company name and its careers page link into a new row. The script fills in the rest on its next run.

The best link is a single job ad from that company, or their careers page. The script reads boards on **Greenhouse, Lever, Ashby and Workable**, which most start-ups and scale-ups use. If it can't find one, the Watchlist says *"Can't read this board — check it yourself"*. Keep those companies on the list as a reminder.

To pause a company, type `Paused` in its Status cell.

## Find companies you've never heard of (optional, free)

Your watchlist only covers companies you already know. To widen the net, add a free **Adzuna** key. Adzuna collects job ads from thousands of employers, and the script searches it for each of your role titles every morning.

1. Sign up at [developer.adzuna.com](https://developer.adzuna.com) and open your dashboard to find your **App ID** and **App Key**.
2. In your sheet, choose **Job Concierge → Optional: add an Adzuna key** and paste them in.

Adzuna roles are marked *Adzuna* in the Source column. Always open the link and check the role is still live before applying. If you love a company Adzuna found, add it to your watchlist.

## Tuning it

Everything lives on the **My Criteria** tab. Edit a cell, or submit the questionnaire again.

| If you're getting… | Try… |
|---|---|
| Too many roles | Raising *Only add roles scoring at least* to 50 or 60, or adding words to *Words that rule a role out* |
| Too few roles | Adding more role titles (and how other companies phrase them), lowering the score to 30, or adding more companies |
| Roles in the wrong place | Changing *Where you can work from*. Write `Remote` for remote roles, plus countries or cities, e.g. `Remote, UK, London` |

**How the score works (out of 100):**

| What it checks | Points |
|---|---|
| Title matches one of yours | up to 40 |
| You can work where the job is | 20 |
| Each strong-match keyword found | 8 (max 24) |
| Each bonus keyword found | 4 (max 12) |
| Pay meets your floor | +10 |
| Pay is below your floor | −20 |
| A rule-out word appears in the description | −15 |

A rule-out word in the **title**, or a location you can't work from, drops the role completely.

Stars: ★★★★★ 75+, ★★★★ 60+, ★★★ 45+, ★★ 30+.

## Good to know

- **Status column.** Use the dropdown: To review → Applying → Applied → Interviewing → Offer, or Not for me. Once you set your own status, the script never changes that row.
- **Duplicates.** A role is never added twice while its row is in the sheet. Mark roles *Not for me* rather than deleting them, or they may come back.
- **Turning it off.** Use **Job Concierge → Turn daily search off**. Your sheet and forms stay as they are.
- **Privacy.** Everything stays in your own Google account. The script only reads public job boards, plus Adzuna if you add a key.
- **Limits.** It reads job ads, not minds. A role can tick every box on paper and still be wrong for you, so treat the stars as a shortlist, not a verdict.

## Not working?

- **No menu?** Refresh the sheet, wait ten seconds, and check the script saved without errors.
- **"Fill in your setup questionnaire first"?** The *Role titles* cell on My Criteria is empty.
- **No email?** The digest only sends when there's something new, and Gmail sometimes files it under Promotions.
- **A company shows "Couldn't load today"?** Their board had a hiccup. It'll try again tomorrow.
