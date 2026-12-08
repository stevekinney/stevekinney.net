---
title: Packaging and Publishing Plugins
description: Package a Narrowleaf skill as one plugin for Claude Code and Codex, strip out what only works on your machine, test it in a clean project, and publish it.
---

A skill that works in the repository where it grew up is full of things nobody wrote down. A path. A team name in your tracker. A credential helper that exists on one laptop. A model name your colleague can't reach. A required check called something only you would call it. The skill isn't wrong. It's been quietly leaning on your machine.

Packaging is mostly the work of finding those. The manifest files take ten minutes. Finding the lean takes the afternoon.

## Decide what earned packaging

We built three tools inside Narrowleaf: the [grooming skill and its reviewer](planning-and-task-contracts.md#build-a-grooming-skill-and-a-reviewer), the [capture skill](visual-review.md#build-the-capture-skill), and the [delivery skill](delivery-loop.md#turn-the-loop-into-a-skill). Not all of them deserve a package.

The test is plain. Did it run more than once, on more than one issue, without anyone editing its instructions each time? If you rewrote the skill every run, it's still a draft.

The grooming skill usually gets there first. A ticket goes in and a verdict comes out, which makes it easy to move. The rest of this page packages `groom-workshop-issue` and `ready-reviewer`. Use whichever of yours passed the test.

## Lay out one plugin for two hosts

A plugin is a folder that [Claude Code](https://code.claude.com/docs/en/overview) and [Codex](https://learn.chatgpt.com/docs/codex/cli) can both install. Each host has its own manifest and its own catalog file. The skills are shared, because both hosts read the same `SKILL.md` folders.

![A folder named workshop-tools holds three columns. On the left, Claude Code has a .claude-plugin folder with its manifest and catalog, and agents/ready-reviewer.md. In the middle, a skills folder holds groom-workshop-issue and setup, and setup holds reviewers/ready-reviewer.toml. On the right, Codex has its own manifest and catalog, and Codex plugins can't ship agents. Red arrows trace the reviewer: a script generates the TOML, then the setup skill copies it to .codex/agents/ in your project.](assets/packaging-plugins-one-plugin-two-hosts.svg)

```text
workshop-tools/
  .claude-plugin/
    plugin.json              Claude Code manifest
    marketplace.json         Claude Code catalog, lists the plugin at "./"
  .codex-plugin/
    plugin.json              Codex manifest, "skills": "./skills/"
  .agents/plugins/
    marketplace.json         Codex catalog, lists the plugin at "./"
  skills/
    groom-workshop-issue/
      SKILL.md
      scripts/               the structure check
    setup/
      SKILL.md               installs the reviewer for Codex
      reviewers/
        ready-reviewer.toml  generated copy for Codex
  agents/
    ready-reviewer.md        the reviewer, for Claude Code
  scripts/                   generates and checks the Codex copy
  assets/icon.png
```

Both catalogs name the marketplace `workshop-tools` and list one plugin, `workshop-grooming`, whose source is the folder itself. Those two names are what you type at install time.

The reviewer is the one piece that doesn't travel. Claude Code plugins can ship agents. Codex plugins can't. So the definition lives in `agents/` for Claude Code, a script generates the TOML copy Codex needs, and a `setup` skill copies that file into the project's `.codex/agents/` folder when someone asks. [Peanut Gallery](https://github.com/stevekinney/peanut-gallery) does exactly this. Have a check fail when the generated copy has drifted from its source, because two hand-edited copies will disagree within a week.

Anything that pushes, merges, or changes settings, `setup` included, should carry `disable-model-invocation: true` so it only runs when someone types its name. [Configuring Skills](skill-configuration.md#configuring-invocation) covers why. [Brain Jar](https://github.com/stevekinney/brain-jar) is the smallest real example, and [Loupe](https://github.com/stevekinney/loupe) adds a reviewer agent.

Build the folder beside the Narrowleaf repository, not inside it. The agent can't see this page, so paste the layout into your message and put this under it:

```text
Create ../workshop-tools with the layout above. Copy
.claude/skills/groom-workshop-issue into skills/ and
.claude/agents/ready-reviewer.md into agents/. Write both manifests and both
catalogs: the marketplace is workshop-tools, the plugin is workshop-grooming at
version 0.1.0, and its source is the folder itself. Model them on the ones in
https://github.com/stevekinney/brain-jar, and add no field the hosts'
documentation doesn't list. Write the script that generates the Codex reviewer
file from agents/ready-reviewer.md, a check that fails when the two differ, and
the setup skill that copies it into .codex/agents/. Change nothing in this
repository. Then run claude plugin validate ../workshop-tools --strict and show
me its output.
```

A zero exit from `validate` covers the manifests. It says nothing about whether the skill works, which is what the rest of this page checks.

## Remove what only works on your machine

Run this list against your own skill. Every item came out of an audit of one of my own plugins, which had worked perfectly on my machine.

- [ ] A hardcoded tracker team, and that team's label rules, inside a checker.
- [ ] A wrapper command for credentials that exists on one machine.
- [ ] A pinned model name. Use an alias, or inherit the session's model. A reviewer pinned to a model the user can't reach is a dead gate.
- [ ] A required review bot or required check with one specific name.
- [ ] A base branch assumed to be `main`, or a merge method assumed to be squash.
- [ ] A required environment variable for something the tools already know, like the repository from `origin`.
- [ ] An absolute path, or browser discovery that only knows macOS locations.
- [ ] "Proposed and untested" caveats and research notes left in a shipped prompt.
- [ ] The same boilerplate paragraph pasted into every skill.
- [ ] A description that overlaps another plugin's, so the wrong one loads.
- [ ] Policy read from the pull request's own tree, which lets a change relax its own gate.

Our grooming skill adds its own: Alex, the meetup task, and the dev command from the persistence ticket. Those are fixtures, not instructions. Move them into the examples.

The general rule: anything the tool can't work out for itself goes in one optional project file with defaults, and an unknown key is an error. Peanut Gallery's is `.peanut-gallery.json`, with keys like `baseBranch` and `merge.requiredChecks`. A typo that silently does nothing is how a gate goes missing.

## Install it in a clean project

Test in a project that has never seen the skill. Your Narrowleaf checkout still has `.claude/skills/groom-workshop-issue`, and a project skill will happily answer while the package underneath is broken. Make a new empty directory beside `workshop-tools`, run `git init`, and install from the folder you just laid out.

For Claude Code, run these from the clean project:

```sh
claude plugin validate ../workshop-tools --strict
claude plugin marketplace add ../workshop-tools --scope project
claude plugin install workshop-grooming@workshop-tools --scope project
claude plugin list
```

For Codex:

```sh
codex plugin marketplace add ../workshop-tools
codex plugin add workshop-grooming@workshop-tools
```

Open a fresh session in each host afterwards. In Codex, ask the `setup` skill to install the reviewer.

| Step                                                     | Expected observation                                                                                                                             |
| -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `claude plugin validate` with `--strict`                 | Exits zero. A warning, such as an unknown top-level field, fails the run. The plugin directory's notes, like a missing README or license, don't. |
| `claude plugin list`                                     | Shows `workshop-grooming` with the version from the manifest.                                                                                    |
| Fresh Codex session, ask `setup` to install the reviewer | The reviewer file exists in `.codex/agents/`, and a second run changes nothing.                                                                  |

The trap is a green install that never ran. Installing proves the files were found, not that the skill does anything. Run it next.

## Run the same examples in both hosts

Use two inputs in each host. The first is the persistence ticket exactly as filed, "A captured task survives reload." The second is [the weak draft](planning-and-task-contracts.md#build-a-grooming-skill-and-a-reviewer) you ran through both gates when you built the skill, which starts with the task already in the store:

```text
Caller: Alex.
Starting state: The store already holds "Organize a meetup."
User action: Open the app.
Expected observation: The row is there.
Check: Open the page and look for the row.
Failure witness: None.
Delivery boundary: Saving works.
```

| Input                  | Expected in both hosts                                                                                                                |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| The persistence ticket | A count of open questions, each with a recommended answer. With no application to read, the reviewer can't settle any of them itself. |
| The seeded draft       | The reviewer holds it, because a row that's already there passes while saving is broken.                                              |

Neither input comes back Ready here. In a dry run the ticket drew nine questions in the clean project. You're checking that each host runs the packaged reviewer at all, and that both catch the seeded row.

Then two requests that test routing: one that should load the skill, and one that shouldn't. "Groom this draft and tell me whether it's Ready" should load the grooming skill. "Fix the typo in the README's first heading" should not. Read the session transcript to see whether the skill was invoked. Don't judge by whether the answer sounded fine. Peanut Gallery keeps "loads" and "skips" cases like these for its skills, so a description edit that breaks triggering gets caught. If the two hosts disagree, believe the one that failed. It found a lean you haven't.

## Publish through a marketplace

A **marketplace** is a repository with a catalog file per host that lists plugins and says where each one lives. Nothing more. [agent-plugins](https://github.com/stevekinney/agent-plugins) is one: `.claude-plugin/marketplace.json` for Claude Code, `.agents/plugins/marketplace.json` for Codex, and one folder per plugin. Shared plugins sit under `plugins/<name>/`. Historian is split into `claude/` and `codex/` folders because the hosts capture differently.

Publishing is a copy. Take the tested package, put it at its catalog path, update its entries in both catalogs, and push. Keep the other plugins as they were. Compare what you committed with what you tested.

Before you push, run `claude plugin validate --strict` on the plugin folder, then on the marketplace root. Validating a marketplace doesn't open the skill and agent files of plugins it lists in other folders. Bump `version` in both manifests together. Claude Code treats a set version as a pin, so an unbumped release never reaches anyone who already installed. A small script that exits non-zero when the two manifests disagree is cheap. Brain Jar ships one.

Someone else adds your marketplace in a project:

```sh
claude plugin marketplace add 'your-account/workshop-tools#main' --scope project
claude plugin install workshop-grooming@workshop-tools --scope project
codex plugin marketplace add your-account/workshop-tools --ref main
codex plugin add workshop-grooming@workshop-tools
```

The grown-up versions are [Peanut Gallery](https://github.com/stevekinney/peanut-gallery), [Loupe](https://github.com/stevekinney/loupe), [Brain Jar](https://github.com/stevekinney/brain-jar) and [Historian](https://github.com/stevekinney/historian), all in the [plugin marketplace](https://github.com/stevekinney/agent-plugins). Peanut Gallery needs version 0.14.0 or later, and `claude plugin list` shows which you have. Read how they differ from what you built, and let that gap be your next retrospective.
