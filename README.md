# Job Concierge

A personal research agent for your job search: twice a week it scans the sources you trust, checks every listing is genuinely still open, and leaves you a ranked shortlist in Google Sheets with a plain-English reason each role fits.

![The Job Matches sheet with three example roles, each with a lane, a star rating and a reason it fits](docs/sample-sheet.png)

*Example data with made-up companies.*

## Get your own

You need a Claude account with the Google Sheets connector, and a Google account. No code, no API keys.

1. **Make the sheet.** Create a new Google Sheet with two tabs named exactly `Search Criteria` and `Job Matches`. Import [`templates/search-criteria-tab.csv`](templates/search-criteria-tab.csv) into the first and [`templates/job-matches-tab.csv`](templates/job-matches-tab.csv) into the second (File → Import → Upload → Replace current sheet).
2. **Fill in your criteria.** Work through the `Search Criteria` tab. [`templates/my-criteria.md`](templates/my-criteria.md) walks through each line with examples if you'd rather think it through on paper first. The lanes are the important part: two to six kinds of role you'd genuinely take.
3. **Set up the prompt.** Copy [`templates/concierge-prompt.md`](templates/concierge-prompt.md), add your sheet's name and ID, and save it as a Claude scheduled task (I run mine on Monday and Thursday mornings). You can also paste it into a chat whenever you want a run.
4. **Review, don't trust blindly.** Each run adds rows marked "To review". Read the watch-outs, apply to the ones you like, and update the Status column so you can see where everything stands. Delete the example rows after your first run.

To change your search, edit the criteria tab. The next run follows it.

## The brief

I wanted a job search that came to me. Job boards are full of listings that closed weeks ago, alerts send dozens of near-misses, and I was spending evenings opening tabs only to find a role was senior sales, US-only or already gone.

So I set some rules. Every role it shows me must be confirmed open on the company's own site. Every role must come with a reason it fits me, in my own terms. It should never pad the list to hit a number. And it must never apply, message or sign up for anything on my behalf: it researches, I decide.

## My role

I designed the system and directed the build. I defined the lanes, the scoring, the sheet layout and the rules for what counts as "live", then ran it on my own search and tightened the rules each time it got something wrong. I worked with Claude to write and refine the prompt.

## How it works

```
Search Criteria tab ──▶ Claude scheduled task (Mon & Thu)
(who you are, lanes,        │ 1. reads your criteria and what's already logged
 salary floor, sources,     │ 2. searches each lane separately
 avoid list, volume)        │ 3. opens every role on the company's own site
                            │ 4. drops anything closed, off-lane or on your avoid list
                            │ 5. scores fit ★–★★★★★ and writes why
                            ▼
                    Job Matches tab ──▶ you review, apply, update Status
```

- **Criteria live in the sheet, not the prompt.** The prompt is generic. Everything personal sits in one tab you can edit any time, and the criteria tab always wins if the two disagree.
- **Lanes keep it honest.** Each kind of role is searched on its own, so one busy category can't crowd out the others, and every row says which lane it came from.
- **Thirteen columns, one shape.** Date, role, company, lane, location, salary, salary source, fit, why it fits, watch-outs, link, status and notes. The salary source column says whether pay came from the employer or is an estimate.

## Problems I solved along the way

- **Closed roles kept showing up.** Board copies of listings outlive the real thing. Now nothing is added until it's confirmed open on the company's own application page, and every row records the date it was checked.
- **Closed pages don't always look closed.** Some applicant systems quietly redirect a closed role to an error page instead of saying so. The prompt lists the signs to look for.
- **A role can vanish from a job list but still be open.** I nearly missed one I was applying for. The rule now is to check the direct link itself before ruling a role out.
- **Too many near-misses.** An avoid list (sales quotas, always-on availability, agencies that hide the employer) filters them before they reach the sheet.
- **Padding.** Asking for "10 matches" got 10 matches, some weak. The volume rule now says fewer is fine and padding is never fine.
- **Duplicates.** Each run reads what's already logged and skips any role and company it has seen.

## What I learned

- Write the rules for "good" before asking anything to find it. The avoid list and the live check did more for quality than any search tweak.
- Keep personal details out of the instructions. Putting them in a sheet made the prompt shareable and the search easy to change.
- Automate the research, not the decision.

## Built with

Claude (scheduled tasks, web search and browsing) · Google Sheets connector · Google Sheets (HYPERLINK, Status tracking)

## Credit and licence

Designed & built by [Charlotte Gray](https://github.com/charlottegray17), with Claude.

Free to use and remix under the MIT licence. If it lands you a role, I'd love to hear about it.
