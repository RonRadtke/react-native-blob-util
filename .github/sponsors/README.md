# Sponsorship operations

This guide is for the maintainer. The public offering is described in [SPONSORING.md](../../SPONSORING.md) and [SUPPORT.md](../../SUPPORT.md).

## Initial setup

1. Open the [Sponsors dashboard](https://github.com/sponsors/RonRadtke/dashboard), select **Sponsor tiers** and review existing tiers. Create the missing monthly and one-time tiers using the descriptions below. Do not retire existing tiers without reviewing existing sponsors; published tier prices cannot be edited.
2. After publication, update the planned-tier wording in SPONSORING.md and SUPPORT.md to reflect the actual offering.
3. Merge the automation PR after its tests pass. In [Actions](https://github.com/RonRadtke/react-native-blob-util/actions/workflows/sponsorship.yml), select **Run workflow**, choose **both**, and review the results.
4. The workflow uses the built-in repository token. Do not add a personal access token with broad account or repository access. If the public sponsorship query is unavailable to the repository token, sponsor sync fails rather than guessing; investigate access before enabling recognition for real sponsors.
5. The workflow needs contents and issues write access for sync. If branch protection prevents bot commits, do not disable branch protection; adapt sync to create a reviewed pull request instead.

## Monthly tiers — paste-ready descriptions

**$5 — Supporter**

Support continued development, maintenance and platform compatibility of react-native-blob-util. Receive GitHub sponsor recognition. Thank you for supporting open source!

**$15 — Developer**

Support ongoing development and receive optional recognition on the sponsorship page, sponsor-only development updates and invitations to roadmap polls when available.

**$49 — Corporate**

Invest in the sustainability of a dependency your applications rely on. Receive optional linked company logo recognition on the sponsorship page, development and compatibility updates, roadmap polls and advance notice of planned breaking changes where practicable.

**$149 — Business**

Includes Corporate benefits plus linked company logo placement in the README, prioritized assessment of up to two issues per month, roadmap nominations and private technical inquiries within that scope. Assessments are best-effort and do not guarantee fixes or response times.

**$399 — Enterprise**

Includes Corporate benefits, prominent logo placement in the README, prioritized assessment of up to five issues per month and up to one hour of technical assistance per month, including migration and compatibility assistance. Best-effort; no SLA or guaranteed fixes. Unused allowances expire monthly.

**$999 — Strategic Partner**

Includes Corporate benefits, highest-priority logo placement, up to five prioritized assessments per month, a direct contact channel, quarterly roadmap discussion, up to three hours of technical assistance per month and priority consideration of strategic feature requests. Best-effort; no SLA or guaranteed fixes. Unused allowances expire monthly.

Link each tier to https://github.com/RonRadtke/react-native-blob-util/blob/master/SPONSORING.md and https://github.com/RonRadtke/react-native-blob-util/blob/master/SUPPORT.md for full conditions. If GitHub renders Markdown descriptions, use ordinary Markdown links. The support terms apply to Blob Util only unless explicitly extended to other projects.

Suggested welcome message for all tiers: Thank you for supporting my open-source work! For optional recognition, roadmap input or tier-specific support, please contact dev@ikascrips.de with your sponsoring GitHub account. Please do not send confidential data or credentials. Support terms: https://github.com/RonRadtke/react-native-blob-util/blob/master/SUPPORT.md

## One-time tiers

- $5 — Thank you: show your appreciation for the project.
- $25 — Support development: contribute to ongoing maintenance and testing.
- $100 — Significant contribution: help fund future development and compatibility work.
- $500 — Corporate contribution: make a substantial contribution to the sustainability of the library.
- $1,000 — Major contribution: support long-term open-source development.

One-time sponsorships do not include guaranteed support, commissioned work or feature delivery.

## Recognition and issue triage

The public allowlist at [recognition.json](recognition.json) is deliberately empty at launch. Only add an active monthly sponsor after obtaining explicit permission to publish their identity, tier, approved links/logo and any public priority-request delegates. GitHub public sponsorship visibility alone does not disclose the amount. Never add private sponsors, private contact details or confidential requests to this file; Git history is public and persistent.

Example entry (illustrative, not a real sponsor):

    {
      "login": "ExampleCompany",
      "tier": "Business",
      "publicConsent": true,
      "website": "https://example.com",
      "logo": "https://example.com/logo.png",
      "priorityAuthors": ["ExampleDeveloper"]
    }

Supported tiers in the allowlist: Developer, Corporate, Business, Enterprise, Strategic Partner. The logo and website fields are optional; use approved HTTPS assets. Prefer a sponsor-approved image hosted in the repo or on a stable HTTPS host. The allowlist is not a payment database. Verify tier changes in the dashboard and promptly remove withdrawn consent. The API checks active public recurring sponsorship and, where GitHub exposes the tier amount, checks that amount too.

The daily job updates the marked sections of README.md and SPONSORING.md; no private sponsor records are queried. For a public priority request, an approved author can add the following standalone line to their own issue body:

    Sponsor priority requested (public)

The workflow applies the sponsor-priority-request label to eligible requests and removes stale labels from open issues. This is a queue marker, not a confirmed support entitlement. Review the current subscription, distinct issue count and remaining monthly allowance privately before accepting an assessment. Remove the opt-in line once the request is assessed or withdrawn, otherwise it will be labeled again. Private sponsors should use the existing email route. Do not disclose tier/payment details in public issues.

## Monthly reports and roadmap

On the first of every month, the workflow creates a Markdown draft covering the previous UTC calendar month, recent commits, releases, current npm package versions and the latest completed master CI status. View the run summary or download its artifact. These artifacts are public-safe, not private sponsor communications. CI status and registry versions are not proof that all platform/version combinations are compatible.

Review the draft, add meaningful compatibility guidance, breaking-change notices and roadmap poll questions as relevant, then distribute it through the Sponsors dashboard to eligible sponsors. No automated emailing or sponsor-only newsletter publication is configured. The workflow does not claim that a new platform version has been tested. Keep confidential support matters out of public reports.
