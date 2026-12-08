---
title: Design Language and the Inbox Prototype
description: Decide the tokens and four small components before the screens, prototype the Inbox in its awkward states, and turn what you agree on into checkable rows.
---

Ask an agent for an Inbox screen with no design language and you get a screen. Ask for the next one and you get five slightly different buttons, two grays, and a focus ring on some controls and not others. Every later screen becomes a new negotiation, and the agent is negotiating from memory.

The second problem is quieter. A prototype that shows only a populated list on a wide monitor hides the decisions that bite once the code exists: what an empty list says, what a blank submit does, where focus goes after you add something, how a long title wraps on a phone. Those decisions get made anyway, by whichever agent session happens to write the component.

So before any screen, we decide the look once, build four small pieces once, and read the prototype out loud with the agent until its assumptions are on the table.

## Set the tokens before the screens

A **design token** is a named design decision: a color, a size, a font. Decide them once, write them down where the agent will read them, and every screen pulls from the same list. Rough branding is enough: one brand color, ink and paper colors, one typeface, a short spacing scale, and a focus ring that is impossible to miss.

The [Design Tokens specification](https://www.designtokens.org/) defines a vendor-neutral JSON format for this. A token has a `$value` and a `$type`, groups nest tokens, and curly braces reference another token. In the current version a color and a dimension are objects, not strings, so `"16px"` is not valid. The specification recommends the `.tokens` or `.tokens.json` extension.

```json
{
  "color": {
    "$type": "color",
    "brand": {
      "$value": { "colorSpace": "srgb", "components": [0.09, 0.46, 0.35], "hex": "#177559" }
    },
    "focus": { "$value": "{color.brand}" }
  },
  "size": {
    "$type": "dimension",
    "touch-target": { "$value": { "value": 2.75, "unit": "rem" } },
    "focus-ring": { "$value": { "value": 3, "unit": "px" } }
  }
}
```

You don't have to choose every value by hand. My [design token generator](/experiments/design-tokens) turns one brand color into a starting set for [Tailwind CSS](https://tailwindcss.com/) 4 and [shadcn/ui](https://ui.shadcn.com/): color scales, light and dark roles checked for contrast, radius, type, and spacing. It gives you a stylesheet for `app/app.css`, the same tokens as four files in that specification's format, and a setup prompt to paste into the agent. (Disclosure: I built it.)

1. Open the generator. Set "Brand color" to yours—I use `#177559`—and set "Sans font" and "Heading font" to Inter. Read the contrast verdict before you go on.
2. Under Files, open "Setup prompts" and choose "Copy Tailwind and shadcn/ui prompt". Paste it into a session in the repository. It carries the whole stylesheet and tells the agent to merge it into `app/app.css`, keep the imports and base styles, and check light and dark.
3. Pick `primitives.tokens.json`, `light.tokens.json`, `dark.tokens.json`, and `theme.resolver.json` from "Choose a file" one at a time, download each, and move all four into a `design-tokens/` folder at the root of the repository. They point at each other by relative path, so keep them together.
4. Copy the page's address. The settings live in it, so the same link brings back the same theme.

The merge replaces things rather than adding beside them. By now `app/app.css` has the scaffold's `@theme` block and the blocks the interface kit wrote below it. The generator's stylesheet brings its own version of four of the kit's blocks, plus one new block.

| In `app/app.css`       | From the interface kit                                            | After the merge                                                                                                                      |
| ---------------------- | ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `@custom-variant dark` | Dark mode follows a `dark` class                                  | The generator's line, which says the same thing                                                                                      |
| `@theme inline`        | shadcn's role names, radius steps, and `--font-sans` set to Geist | The same role names plus `success`, `warning`, and `info`, the same radius steps, and your fonts                                     |
| `:root` and `.dark`    | Neutral grays                                                     | Grays tinted toward your brand, with `--primary` set to the brand color                                                              |
| A second `@theme`      | Not there                                                         | The brand scale from `--color-brand-50` to `--color-brand-950`, a tinted `--color-neutral-*`, `--spacing`, and every `--text-*` size |

So the brand becomes shadcn's `primary`, and the kit's default button, which paints with `bg-primary`, picks it up without an edit. Two names keep their old jobs. `accent` is still shadcn's quiet hover surface, so don't name anything of yours `accent`. And the focus ring is shadcn's `ring` role: a tinted gray the generator picks to clear 3:1 against the background, not the brand color.

Its type scale also replaces the size and line height of every Tailwind `text-*` utility, and at the generator's defaults `text-xs` and `text-sm` come out smaller than Tailwind's own. The generator says so next to the file. If the kit's labels look cramped afterward, delete that block.

The generator has no touch-target token, and a merge can leave an old definition behind. One more prompt covers both, and its list shows you any name that's defined twice.

```text
Keep the theme you just merged into app/app.css. Add the one token it doesn't
make: --spacing-touch: 2.75rem, in an @theme block (not @theme inline), for
44 px touch targets. Leave the files in design-tokens/ as they are. Then list
every definition of --font-sans, --color-accent, and --color-primary left in
app/app.css, with its line number and value. Make no other change.
```

You want one definition per name. If the scaffold's Inter line is still in the first `@theme` block, delete it. The later block wins anyway, so that line only misleads the next reader.

Then put one line in `CLAUDE.md`, under its own heading:

```markdown
## Design tokens

Use only the design tokens in `design-tokens/` and `app/app.css`. Ask before adding one.
```

### Write the tokens by hand

The generator is a shortcut, not a requirement. If you'd rather choose each value yourself, or the page is down, here's the same job on a smaller set. The names in the JSON above are examples; pick your own. The scaffold already has Tailwind 4 wired in through its Vite plugin. Tailwind 4 declares theme variables with `@theme`, at the top level of the stylesheet, and a `--color-*` variable becomes utilities like `bg-brand` and `text-brand`. By now `app/app.css` has two such blocks: the scaffold's `@theme`, and a longer `@theme inline` block the interface kit added below it. Add your values to the first one and leave the `@import` lines alone.

```css
@theme {
  --color-brand: #177559;
  --color-focus: #177559;
  --spacing-touch: 2.75rem;
}
```

The trap is a name the kit already owns. Its block defines `--color-accent` as part of its own palette. It comes later in the file, and its definition is the one that ends up in the built CSS. Call the brand color `accent` and `bg-accent` goes on painting the kit's color, with no error anywhere. The typeface works the same way: the kit's block sets `--font-sans` to Geist, whatever the first block says. Search the stylesheet for a name before you claim it.

Tailwind reads CSS, not the JSON file, so copying each token into `@theme` is a step you own. Keep the JSON, in a file such as `design.tokens.json`, as the readable source of truth, and name that file in the `CLAUDE.md` line instead of `design-tokens/`.

## Build four primitives

A **primitive** is a small component every screen reuses. We need four, each built once and then used by the scratch page below and by every screen of the real app. The interface kit came in with [Add the interface kit](narrowleaf-stack.md#add-the-interface-kit): [shadcn/ui](https://ui.shadcn.com/) components on top of [Base UI](https://base-ui.com/). The primitives compose from it rather than replace it, but its initializer added only a button. The capture field needs an input and the completion control needs a checkbox, so add those two:

```sh
pnpm dlx shadcn@latest add input checkbox -y
```

That writes `app/components/ui/input.tsx` and `app/components/ui/checkbox.tsx`, and adds no dependency.

| Primitive          | What it is                                   | States it must have                                                              |
| ------------------ | -------------------------------------------- | -------------------------------------------------------------------------------- |
| Capture field      | One text field labeled Add to Inbox          | Default, focus, busy while a submit is in flight, blank submit                   |
| Task row           | One title and the completion control         | Default, focus, completed, long title wrapped over several lines                 |
| Completion control | The checkbox that completes a task           | Unchecked, checked, focus, disabled while saving, a target at least 44 px square |
| Empty state        | The message when the Inbox has nothing in it | Shown with the capture field still present and first in tab order                |

Hand the agent this. It builds all four, plus a scratch page, a route of its own in `app/routes.ts`, that shows every state side by side.

```text
Build four components in app/components/, composed from the interface kit's
input, checkbox, and button in app/components/ui/. Use only the design tokens
CLAUDE.md names.

- Capture field: one text field labeled "Add to Inbox". States: default, focus,
  busy while a submit is in flight, blank submit.
- Completion control: the checkbox that completes a task. States: unchecked,
  checked, focus, disabled while saving. Its target is at least 44 px square.
- Task row: one title and the completion control. States: default, focus,
  completed, a long title wrapped over several lines.
- Empty state: the message when the Inbox has nothing in it, shown with the
  capture field still present and first in tab order.

The kit's own controls are smaller than 44 px, so size targets with the touch
token. Then add a scratch page at /design, listed in app/routes.ts, that shows
every state side by side. Build one of each and no variants. Do not build the
Inbox screen, and leave the index route alone.
```

The kit's checkbox is 16 px square, and its input and button are 32 px high, which is why the prompt sizes targets with the touch token. One screenshot of the scratch page covers the whole design language. The Inbox, when we build it, is assembled from these four.

![A pipeline from design decisions to screens. Design tokens, a JSON file, are copied by hand into the theme block in app/app.css, which turns them into Tailwind utilities such as bg-brand. A rule in the project instructions, linked to the tokens by a dashed line, says to use only these tokens. The utilities feed the group of four primitives, built on shadcn/ui on Base UI: capture field, task row, completion control, empty state. The scratch page and the real app's screens reuse them.](assets/design-language-and-prototype-tokens-to-screens.svg)

## Prototype the Inbox

Code makes every design decision expensive to revisit. A picture turns it into a sentence you can argue with. So before any route exists, the agent draws the Inbox as one HTML file, in exactly the states the first ticket will check.

Before we call the Inbox ready, it has to show:

- An empty list, with the capture field the first thing you reach.
- A populated list: "Organize a meetup" and "Confirm the meetup start time." open, "Check the signup form" completed.
- The long title, "Check whether the community center can host the meetup on a Thursday evening.", at about 390 px wide.
- Capture and completion by keyboard alone, with focus visible at every step.

An **artifact** is a page [Claude Code](https://code.claude.com/docs/en/overview) publishes and gives you a link to. You ask for one in plain language. The page has to be self-contained: CSS and JavaScript inline, fonts from [Google Fonts](https://fonts.google.com/), images embedded. That's the right size for a prototype. Publishing needs a claude.ai sign-in on a paid plan, a headless run (`claude -p`) can't publish, and the page stays private until you share it. `/artifacts` lists the ones you've made. Keep the file in the repository too, at `prototype/inbox.html`, so it's committed beside the tokens and a later session can read it without the link.

```text
Build a prototype of the Inbox as one self-contained HTML file at
prototype/inbox.html. It is a picture of the first release, not the app: add
no route, component, or dependency, and change no other file.

Read the design tokens CLAUDE.md names. Copy the values you use into CSS
custom properties at the top of the file, under the tokens' own names. Use no
color or font that isn't a token, and take spacing, radius, and type sizes
from the tokens too. Inline all CSS and JavaScript. Load fonts only from
Google Fonts. Make no other network request and use no storage.

Draw five boards, each 390 px wide, each with a caption naming its state and
a data-board attribute set to the name in brackets:

- Empty Inbox (empty): the "Add to Inbox" field first, then the empty message.
- One captured task (one-task): "Organize a meetup" just added, with the field
  cleared and still focused.
- Long title (long-title): "Check whether the community center can host the
  meetup on a Thursday evening." wrapped, its completion control aligned with
  the first line, and nothing scrolling sideways.
- Completed task (completed): "Organize a meetup" and "Confirm the meetup
  start time." open, "Check the signup form" completed.
- Keyboard focus (focus): the focus ring on the completion control of
  "Organize a meetup".

Use real form controls. Give each completion control a target at least 44 px
square. Draw focus with the styles :focus-visible gets, applied by a class,
so a board shows it without anyone pressing Tab. Where these states don't say
how something looks, choose, and list each choice in your reply.

Then publish the file as an artifact and give me the link. If you can't
publish from this session, say so. Stop there.
```

The `data-board` names let a later check find each board. The list of choices in the reply is what you'll work from in the walk below. A static page can't reload, so finding the task after a reload stays a check on the code, not on the picture. If your session can't publish, open the file in a browser. The file is the prototype, and the link is a convenience.

Your prototype covers one journey. The [Narrowleaf prototype](https://claude.ai/artifact/KY9SzZcW2AUH8U3h2cc3GC) covers the whole product, so it shows where Narrowleaf is headed, not what the first release builds. Compare yours with its boards titled "2. Inbox", "32. Inbox: all clear", and "43. Phone width: Inbox". The Inbox board carries controls for later features, such as Clarify. Ignore them: the first release has a capture field, rows, and a completion control.

The product's rule applies too: every screen works at phone width and from the keyboard, with visible focus. We check it at 390, 834, and 1280 px, in light and dark, with 44 px touch targets.

Dark takes one extra step. The interface kit made it a class, so `dark:` styles follow a `dark` class on a parent element, not your system setting. To look at dark, put `class="dark"` on the `<html>` element in `app/root.tsx` while you check, and take it off afterward.

## Walk the states together

Ask the agent to narrate the flow before it builds anything, so its assumptions arrive as sentences you can disagree with instead of code you have to reverse-engineer. It reads the file in the repository, so it doesn't need the link.

```text
Read prototype/inbox.html and the design tokens. Narrate the flow as
Alex, one state at a time: the empty list, adding "Organize a meetup", adding a
second task, completing one by keyboard, and the long title at 390 px wide. For
each step, tell me what the screen shows, where keyboard focus is, and what you
are assuming that the prototype does not show. Ask me the one question whose
answer would change the screen. Make no file changes.
```

Then walk the same states yourself and compare, looking for the agent's guess wherever the prototype is silent.

| State                    | What to look for                                                                                               |
| ------------------------ | -------------------------------------------------------------------------------------------------------------- |
| Empty list               | The capture field is first and the message does not push it away. What does the agent say a blank submit does? |
| After adding             | Where does focus land? Is the field cleared and still focused?                                                 |
| Second press of `Return` | Does it add a duplicate, add nothing, or add a blank task?                                                     |
| Long title at 390 px     | Does it wrap? Does the completion control stay visible and aligned with the start of the title?                |
| Keyboard completion      | Can you reach the control with `Tab`, activate it, and see where focus goes afterward?                         |

Write down every answer the group agrees on. A silent assumption is a bug with a head start.

## Make one visible correction

Pick one thing from the walk and fix it together, so the group sees the loop: observe, say what is wrong in terms of the screen, confirm the fix. "Make this nicer" gives the agent nothing to aim at. "At 390 px with the long venue title, the completion control wraps onto its own line and I can't find it" does.

```text
Improve the task row on the scratch page at phone width. With the long meetup
title in the data, the title should wrap, the completion control should stay
visible and keyboard-reachable, and the page should fit its viewport. Keep the
desktop capture and completion flow working. Show me the exact state before and
after, using the same data, theme, and widths.
```

That prompt fits a row that breaks at phone width. If yours already wraps, keep the shape of the prompt and swap in whatever your walk did find.

Compare the after against the before, then check desktop again, because a phone fix that quietly breaks desktop is the usual outcome. Identical data in both means the difference is the change, not the fixture.

## Carry the states into tickets

A **design row** is one numbered, checkable statement taken from an agreed design: a state, a width, a behavior. Rows become acceptance criteria, and later the rows a reviewer gives a verdict on. Write them from what the group agreed in the walk, not from whatever the prototype happens to show.

- Row 1: On an empty Inbox, the capture field is the first control reached and the empty message is visible.
- Row 2: Pressing `Return` with a non-blank title adds one row, clears the field, and leaves focus in the field.
- Row 3: At 390 px, the long community-center title wraps, the completion control stays aligned with the start of the title, and the page does not scroll horizontally.
- Row 4: A keyboard user can reach the completion control, activate it, and see a visible focus ring before and after.

Commit what you built here and push `main`: the tokens (the `design-tokens/` files, or `design.tokens.json` if you wrote them by hand) and the theme in `app/app.css`, the two kit components, the four primitives, the scratch page, `prototype/inbox.html`, and the line in the project instructions. If you used the generator, put its address in the commit message. Notice what isn't in it: an Inbox route. The first ticket builds that, starting from a commit that already holds everything on this list.

Keep the four rows. The next step pastes them into the first ticket, in [Write the first ticket](planning-and-task-contracts.md#write-the-first-ticket). When the build is done, the same rows decide the review: [Name the flows and the states](visual-review.md#name-the-flows-and-the-states) turns each one into a capture, and [Turn a screenshot into a review](verification-and-evidence.md#turn-a-screenshot-into-a-review) covers marking one up and sending it back.
