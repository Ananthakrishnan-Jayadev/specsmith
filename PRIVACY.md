# SpecSmith privacy policy

_Last updated: December 21, 2026_

SpecSmith is an Atlassian Forge app. It runs entirely on Atlassian's infrastructure ("Runs on Atlassian"): it has no servers of its own and sends no data outside your Atlassian site.

## What SpecSmith stores

Everything below is kept in Forge app storage on your site:

- **Column profiles** of the CSV files you upload. The files are parsed in your browser; the raw files are never uploaded. A profile holds column names, inferred types, counts, lengths, value shapes, hashed values and at most 5 masked sample values per column.
- **The spec you build:** names, types, descriptions, classifications, review and sign-off states, and the reviewer names you type.
- **Atlassian account IDs** of the people who publish, plan stories, change sign-off states or run agents, recorded in the run history.
- **Links** to the Confluence pages and Jira issues SpecSmith created.

## What SpecSmith does not do

- It does not upload raw CSV files.
- It does not send data to any third party or external service.
- Rovo agents receive extracted column facts only, never raw rows, sample values or page content.

## Deleting data

**Delete saved feed** in the app removes that feed's spec, profiles, suggestions and drift report. Its run history and the column definitions it added to the spec library stay until the app is uninstalled. Uninstalling the app removes all of its Forge storage. Confluence pages and Jira issues SpecSmith created stay in your products, and you can delete them there.

## Contact

Questions or requests: open an issue at https://github.com/Ananthakrishnan-Jayadev/specsmith/issues
