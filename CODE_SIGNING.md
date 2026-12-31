# Code signing policy

**Status:** releases are not signed yet. The project is preparing its application to the SignPath Foundation. Until a release says otherwise, Windows SmartScreen warns on the first start.

Once the project is accepted, this applies to every signed release:

> Free code signing provided by [SignPath.io](https://about.signpath.io), certificate by [SignPath Foundation](https://signpath.org).

## Team roles

| Role | Members |
|---|---|
| Committers and reviewers | [MWO12](https://github.com/MWO12) |
| Approvers | [MWO12](https://github.com/MWO12) |

Changes from anyone else come in as pull requests and are reviewed by a committer before the merge.

## What gets signed

- Only the Windows installer and the program of Exile Build PoE2, built from the source code in this repository.
- Builds run on GitHub Actions from the `main` branch ([workflow](./.github/workflows/windows-artifact.yml)), after type check and tests. Files built on a private computer are not signed.
- An approver releases every signing request by hand.
- Bundled third-party components, such as Electron, keep the signature state of their own projects.

Official downloads are only on [GitHub Releases](https://github.com/MWO12/Exile-Build-PoE2/releases).

## Privacy policy

Exile Build PoE2 has no accounts, no telemetry and no advertising. Builds, settings and progress stay on your computer. The app connects to other systems only in these cases:

| When | Connects to | What is sent |
|---|---|---|
| About five seconds after each start of the installed app, and when you check by hand | GitHub ([privacy statement](https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement)) | A request for the latest version. An update is downloaded only when you ask for it |
| When you import a build link | The site of the link: pobb.in, poe.ninja, pob.codes, poe2db.tw, Pastebin or rentry.co | A request for that build |
| When you open a link | The site of the link, in your browser | What your browser sends |

As with any connection, the other side sees your IP address and technical details of the request. Their own privacy policies apply. The update check cannot be switched off in the app at the moment.

What the app reads on your computer, such as the clipboard for the item check and the game's `Client.txt`, is described under [Privacy and Limits](./README.md#privacy-and-limits). None of it is sent anywhere.

## Changes to your system and uninstalling

The installer adds the program, a start menu entry and a desktop shortcut. The app writes files to the game's Build Planner folder only when you export a build or switch on the "Next" file. Remove the app under Windows Settings → Apps → Installed apps → Exile Build PoE2. Exported builds stay in the game's folder.

## Reporting a problem

Report a suspicious file or a security problem as described in the [security policy](./SECURITY.md). Misuse of a SignPath Foundation certificate can also be reported to support@signpath.io.
