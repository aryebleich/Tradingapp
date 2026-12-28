# Creator program: rules and design (GROW-08)

Checked 2026-12-28 from search summaries of the pages below; finra.org and ftc.gov could not be opened from the work container. This is research, not legal advice. The feature is **needs-legal-review** and off (Admin → Security → Legal gates → Creator program, L-CRE1).

## What the rules ask

- **FTC Endorsement Guides (16 CFR 255, revised 2023).** A paid link between a creator and a company must be disclosed clearly, with the endorsement itself: in a video, in the video and not only in its description; in a live stream, repeated. A platform's own label may not be enough. The company and the creator can both be liable. The Guides are not law themselves, but the FTC enforces the FTC Act behind them. Sources: [16 CFR 255](https://www.ecfr.gov/current/title-16/chapter-I/subchapter-B/part-255), [2023 revision](https://www.federalregister.gov/documents/2023/07/26/2023-14795/guides-concerning-the-use-of-endorsements-and-testimonials-in-advertising), [FTC questions and answers](https://www.ftc.gov/business-guidance/resources/ftcs-endorsement-guides-what-people-are-asking).
- **FINRA Rule 2210 (broker-dealers).** A post a member firm paid for, helped write or endorsed counts as the firm's own retail communication: fair, balanced, reviewed and kept (rules 2210, 3110, 4511). FINRA [fined M1 Finance $850,000](https://www.finra.org/media-center/newsreleases/2024/finra-fines-m1-finance-850000-violations-regarding-use-social-media) over about 1,700 paid influencers, and [other firms followed](https://www.troutman.com/insights/finras-crackdown-on-firms-use-of-social-media-influencers-continues/). Brightolio is software and not a FINRA member, but its broker partners are, so their rules may reach posts that mention them.
- **SEC Marketing Rule 206(4)-1 (investment advisers).** Paid endorsements need disclosure, oversight and, above $1,000 in 12 months counting every payment, a written agreement ([SEC guide](https://www.sec.gov/resources-small-businesses/small-business-compliance-guides/investment-adviser-marketing), [December 2025 risk alert](https://www.sec.gov/files/exams-riskalert-mrkt-rule-2512-508.pdf)). It matters if adviser mode is ever turned on.

## What we built from it

| Risk | Choice |
| --- | --- |
| Hidden payment | The label comes first in every post; the page gives the exact words |
| Paying per account or trade can look like unregistered broker activity | Creators earn only the plan credit of Invite & earn. Nothing for trades, deposits or brokerage accounts |
| Promises and trade tips | Both are banned in the rules, and a draft check flags common phrases. The check never says a post is approved |
| No supervision or records | An admin approves each creator; each post's link is recorded and read; decisions are in the audit log |
| Rules change | Each creator's accepted version is saved; after a change the link waits until they accept again |

## Questions for the lawyer

1. Does a plan credit for a subscriber need a written agreement or a tax form, and from what amount?
2. Do Alpaca's or another partner's terms require their approval before a creator shows their product?
3. How long must posts and approvals be kept, and is a link enough or is a copy of the post needed?
4. Does stopping a creator need to stop their ordinary invite link too? Today it does not.
