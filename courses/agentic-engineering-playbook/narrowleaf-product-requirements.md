---
title: Narrowleaf Product Requirements
description: 'What Narrowleaf is, how a thought moves through it, what the first release does, and the order the rest of the product ships in. A three-minute read.'
---

Narrowleaf is a personal [_Getting Things Done_](https://link.amazon/B07D3f7IV) application. You get whatever has your attention out of your head and into one place, decide what each thing means, and then see what you can do now.

The idea comes from David Allen, who wrote the book. In 1994 he drew 19 pages of screens for his "ultimate GTD app," and in 2019 he [shared them publicly](https://gettingthingsdone.com/2019/07/david-allen-on-the-best-software-for-gtd/) in case someone could build it. We're building our own interpretation.

The planning notes behind this product run to tens of thousands of words, so this page is the short version. Come back to it when you need to remember what a later slice is for.

## Capture, clarify, focus

| Verb    | What the person does                                                                                                        | Where it happens                                                                  |
| ------- | --------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| Capture | Types a thought and presses `Return`. No project, date or context needed.                                                   | The Capture field, on every screen (in the first release, the Add to Inbox field) |
| Clarify | Decides what it means: a next action, a project, something to wait for, reference, or nothing.                              | The Inbox, then the clarify screen                                                |
| Focus   | Picks something to do, filtered by place, time and energy.                                                                  | Home                                                                              |
| Review  | Walks through projects, actions and Waiting For (things other people owe you) once a week and decides what to do with each. | Review                                                                            |

Clarify is the one that needs explaining. Capture is quick on purpose, so what lands in the Inbox is raw. Clarifying is going back to one capture and asking two questions: what outcome do I want, and what's the next move? "Call the dentist" is already a move, so it becomes a next action as written. "Organize a meetup" isn't. The outcome is a project, "Meetup booked," and the next move is "Email Maya about the venue." Something you're waiting on from someone else goes to Waiting For, something worth keeping goes to the Library, and anything else gets thrown out.

Allen's five steps are capture, clarify, organize, reflect and engage. Folding them into three verbs and a review is this course's simplification, not his: Clarify covers clarify and organize, Focus is engage, and Review is reflect.

![Four panels follow one item, Call the dentist. Capture, top left: type it in the Add to Inbox field and press Return. Clarify, top right: the original capture beside One next action, with a Confirm button. Focus, below Clarify: the item with an empty checkbox. Completed, below Capture: the box is ticked and it is still completed after a reload. A solid arrow runs straight from Capture to Completed for the first release. Clarify and Focus are dashed, added later.](assets/narrowleaf-loop.svg)

The whole loop. The first release keeps only the ends: add, complete, still there.

## What the first release does

Alex is our example user. Alex adds "Organize a meetup" to the Inbox, reloads the page, and completes it—first as a [seeded development user](seeded-development-user.md) on your own machine, with no sign-in screen, and then signed in at the live URL.

| Requirement      | What you can observe                                                        |
| ---------------- | --------------------------------------------------------------------------- |
| A polished Inbox | Empty and populated states look finished; a long title wraps on a phone.    |
| Quick capture    | Type a title, press `Return`, and the row appears.                          |
| Completion       | Tick a task, with the keyboard or the mouse, and it shows as completed.     |
| Persistence      | Reload, and exactly one "Organize a meetup" row remains.                    |
| Private accounts | A real sign-in. Sam, a second test user, cannot see or change Alex's tasks. |
| A live URL       | The same journey works at the live address.                                 |

![A wireframe of the first release. On the left, a desktop Inbox signed in as Alex with an Add to Inbox field, two open tasks including Organize a meetup, and one completed task. On the right, the same Inbox at phone width with a long task title wrapping onto four lines.](assets/narrowleaf-first-release-inbox.svg)

One simplification: in the first release an Inbox item is a plain task you can check off. The full product separates a capture, which you clarify or discard, from an action, which you complete. The first upgrade adds that difference.

[Narrowleaf's First Release](narrowleaf-steel-thread.md#one-task-three-checkpoints) covers the three checkpoints.

## The rules the product keeps

- **Capture needs one thing**: typed text, then `Return`, so a thought is never lost to friction.
- **Nothing leaves the Inbox by accident**: a capture goes only when you clarify or discard it, and the original wording is kept.
- **You confirm every commitment**: a suggestion or a half-formed capture never becomes a promise you didn't make.
- **One record, many places**: an action is the same record everywhere it appears, so completing it anywhere completes it everywhere.
- **Focus filters and does not rank**: it shows what is possible now and leaves the choosing to you.
- **The server decides who you are**: another person's task is refused even when its ID is valid.
- **Phone and keyboard**: every screen works at phone width and from the keyboard, with visible focus.

## The whole product at a glance

The screens below show where the product is heading; the workshop builds only the first slice. The [Narrowleaf prototype](https://claude.ai/artifact/87Giz5HT9UXEx9Z9nhhoBw) draws every one of them, and each view in the table opens its board there.

| View                                                                            | The question it answers                                           |
| ------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| [Home](https://claude.ai/artifact/87Giz5HT9UXEx9Z9nhhoBw#artboard-Main)         | What can I do now?                                                |
| [Inbox](https://claude.ai/artifact/87Giz5HT9UXEx9Z9nhhoBw#artboard-Inbox)       | What haven't I decided about yet?                                 |
| [Actions](https://claude.ai/artifact/87Giz5HT9UXEx9Z9nhhoBw#artboard-Actions)   | What are my next steps, and which are ready, later or blocked?    |
| [Projects](https://claude.ai/artifact/87Giz5HT9UXEx9Z9nhhoBw#artboard-Projects) | Which outcomes are moving or stuck?                               |
| [People](https://claude.ai/artifact/87Giz5HT9UXEx9Z9nhhoBw#artboard-People)     | What do we owe each other, and what should I raise next time?     |
| [Calendar](https://claude.ai/artifact/87Giz5HT9UXEx9Z9nhhoBw#artboard-Calendar) | What is pinned to a day or a time?                                |
| [Library](https://claude.ai/artifact/87Giz5HT9UXEx9Z9nhhoBw#artboard-Library)   | What am I keeping for reference or for someday?                   |
| [Review](https://claude.ai/artifact/87Giz5HT9UXEx9Z9nhhoBw#artboard-Review)     | Is everything still current, and what needs a decision this week? |

Here is one thought, "Organize a meetup," making its way through all of them.

![Organize a meetup moves through the whole product. From the Inbox, Clarify asks what outcome I want and what the next move is. It becomes a project, Meetup booked, and venue prices and a future idea go to the Library. The next action, Email Maya about the venue, shows up in Home. Then the reply Maya owes sits in Waiting For and on her People page, and the date goes on the Calendar. Dashed arrows link the project and Waiting For to the weekly review, which picks the next move.](assets/narrowleaf-meetup-whole-product.svg)

"Email Maya" is one action you can see from both the project and Home. Check it off in either place and the other updates too.

![A desktop application frame with the Narrowleaf name and a Capture or search field in the top bar, a sidebar listing Home, Inbox, Actions, Projects, People, Calendar, Library, Review and Settings, and an empty page area.](assets/narrowleaf-shell.png)

The frame every screen lives in. The first release fills in the Inbox.

![A two-column clarify screen. On the left, the original capture, Look into a better home office setup, and the question What's the very next physical action, with one suggested answer. On the right, a live summary of the project and the next action that will be saved.](assets/narrowleaf-clarify.png)

Clarify keeps the capture beside what will be saved.

![A Home screen titled What can I do now, showing available actions grouped by context, filters for place, time and energy, and side panels for items that came back today, projects needing attention and today's calendar.](assets/narrowleaf-home.png)

Home is where Focus lives.

![A weekly review screen at step 3 of 7, Projects, showing two projects, each with the choices Resolved, Looked at unchanged, Defer or Still open, and a Next step button.](assets/narrowleaf-weekly-review.png)

The weekly review asks for one decision per item.

## What ships in what order

| Order | Slice                                                                  | What the person can do afterwards                                            | What it needs first                                                                                                                  |
| ----- | ---------------------------------------------------------------------- | ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| 1     | The first release: local list, persistent list, private list           | Capture and complete tasks in a private Inbox at a live URL                  | Nothing                                                                                                                              |
| 2     | [The first upgrade](narrowleaf-steel-thread.md#the-first-upgrade)      | Tell a capture from an action; tasks you already added keep their completion | The private list                                                                                                                     |
| 3     | Capture, Clarify, Focus as a real flow                                 | Turn a capture into a next action and do it from Focus                       | The Inbox state                                                                                                                      |
| 4     | Projects, People and Waiting For                                       | Track outcomes and promises                                                  | Clarify and Focus                                                                                                                    |
| 5     | Search, the weekly review (with the Calendar and Library) and planning | Find anything, review weekly, break big actions into steps                   | Stable actions, projects and commitments                                                                                             |
| 6     | Mobile capture, scheduling and optional integrations                   | Capture from a phone, schedule things, connect outside services              | Mobile capture and scheduling: the private list and reliable capture receipts. Integrations: a working model and a scoped connection |

![Eight rungs follow Organize a meetup. In the workshop: at local-list you add it and check it off, and a reload clears the list. At persistent-list it survives the reload. At private-list, the first release, you sign in at the live URL and each account sees only its own tasks. At first-upgrade, open items go to the Inbox. Later: Capture, Clarify and Focus turn it into Email Maya about the venue, then Projects, People and Waiting For, then search, the weekly review, Calendar and Library, then mobile capture and scheduling.](assets/narrowleaf-rollout-ladder.svg)

Through `private-list`, you can check off "Organize a meetup" directly. With [`first-upgrade`](narrowleaf-steel-thread.md#the-first-upgrade), it can sit in the Inbox as a thought you still need to decide about. Turning it into "Email Maya about the venue" comes with Clarify.

We won't build all six in the workshop. We'll ship the first upgrade and write the rest down as a queue. [Queue the next slices](delivery-loop.md#queue-the-next-slices) turns the rows after the first into tracker issues.

## What we are leaving out

- Model suggestions, sorting piles of notes into tasks, and background research agents.
- Email sign-in, Gmail, Google Calendar, share sheets and push notifications. These come later, behind their prerequisites.
- Sharing lists with other people.
- Custom fields, automation rules and advanced dependencies.
- Automatic prioritization. Focus will not rank anything for you.

Next, [Narrowleaf's First Release](narrowleaf-steel-thread.md) picks the one journey we ship before any of the rest.
