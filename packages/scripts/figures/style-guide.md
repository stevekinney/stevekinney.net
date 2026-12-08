# Figure style guide

Every figure is drawn in the look of the Agentic Engineering Playbook slide deck: bold red-orange Helvetica titles, a navy subtitle, cream paper backgrounds with a faint pattern, white cards, a warm retro palette, and a five-stripe band along the bottom edge. You do not draw that chrome. You write a small XML source file. The builder adds the background, title, subtitle and stripe band, and the checker renders the figure in headless Chromium and checks the layout. `README.md` in this folder has the commands.

## The job of a figure

A figure earns its place when a reader understands the idea in ten seconds of looking, faster than from the paragraph beside it.

- One idea per figure. If you need two ideas, the figure is two figures or it is wrong.
- The title states the takeaway, in sentence case, in at most 7 words. "Two agents, one port", not "Port collision diagram".
- The subtitle (optional, at most 14 words) is one plain sentence that finishes the thought.
- The word limits in this guide are targets. The checker warns about a figure with too many words in all, but it does not count the words of a title, a subtitle or a description, and a few published figures run a word over.
- Reading order is left to right or top to bottom. Never make the reader hunt for where to start.
- One point of emphasis. Red marks it. If everything is red, nothing is.
- Few words. Labels are 2 to 6 words. A detail line is at most 12 words. Aim for under 110 words in the whole figure, title included. The checker warns above 150.
- Every name, number, command, file name, branch name and tag is copied exactly from the lesson. The lesson is the source of truth, not a brief or a summary of it. Never invent a fact, a step, a name or a number. If the lesson does not say it, the figure does not show it.
- Plain words. Sentence case. No title case, no exclamation marks, no emoji, no logos, no clip art, no decorative icons. Do not use an em dash in a figure.

## Canvas

- Width is always 800. Height is whatever the content needs, usually 440 to 680. The published figures run from 350 to 966. Prefer 500 (a 16:10 slide) when the content fits it without crowding.
- The builder prints the content area when it builds, for example `Content area: x 40 to 760, y 112 to 456`. Keep everything inside it. With a one-line title and a one-line subtitle, content starts at y 112. With a title only, y 84.
- Work on an 8-pixel rhythm: gaps of 8, 16, 24, 32. Leave at least 16 between neighboring cards and at least 24 between groups.
- Align things. Cards in a row share a top and a height. Cards in a column share a left edge and a width. Equal things get equal sizes.

## Backgrounds

Set `bg` on `<figure>`.

- `dots` (default): off-white paper with a faint dot pattern. Use it for most figures, and for any figure with text that sits directly on the background.
- `grid`: cream graph paper. Use it for systems, machines and collisions, where the blueprint feel fits. On `grid`, body text must sit on a card or in a group, never directly on the paper. Short bold labels and arrow labels may sit on the paper.
- `chevron`: white with cream chevrons. Use it for a single statement or a mental model with very few elements.
- `dark`: black with red and blue dots. Use it rarely, to show off an artifact such as a terminal. All content sits on cards.
- `plain`: off-white paper with no pattern.

## Palette

Use palette names in macro attributes (`accent="teal"`, `tone="navy"`). In raw SVG attributes, write `$name` (`stroke="$red"`). Never write a hex color. The checker fails any color outside the palette.

| Name                                                                                        | Meaning in a figure                                                                                        |
| ------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| `red`                                                                                       | The problem, the failure, the blocked path, the danger. Also the single emphasis.                          |
| `teal`                                                                                      | The fix, the pass, the verified thing, the safe path.                                                      |
| `navy`, `deep-navy`                                                                         | Neutral structure, ordinary steps, strong or enforced things, default arrows.                              |
| `orange`, `peach`                                                                           | The agent's work in progress, soft or weak things (a request, a suggestion), warnings.                     |
| `blue`                                                                                      | Boundaries and containers: a machine, a process, a session, a network. Group outlines and overline labels. |
| `plum`                                                                                      | The human: you, the owner, a person's decision or approval.                                                |
| `deep-teal`                                                                                 | Automation that is not the agent: scripts, continuous integration, schedulers.                             |
| `muted`, `ink`                                                                              | Secondary text and body text.                                                                              |
| `white`, `cream`, `paper`, `graph`                                                          | Card and surface fills.                                                                                    |
| `tint-red`, `tint-orange`, `tint-peach`, `tint-teal`, `tint-navy`, `tint-blue`, `tint-plum` | Pale fills for cards and groups that need a color without shouting.                                        |

Use these meanings consistently. A reader who has seen red mean "this is what goes wrong" in one figure will read it that way in the next. When a sequence has no such meaning, make every step navy, or number the steps with badges.

Contrast rules the checker enforces: regular text needs 4.5:1 against its surface, bold text 3:1. In practice: on white, cream or paper, use `ink`, `navy`, `deep-navy`, `blue`, `plum`, `muted`, or bold `red` and bold `teal`. On `deep-navy` or `navy` fills, use `white`, `cream` or `peach`. On `red`, `teal`, `deep-teal`, `blue`, `plum` fills, use bold `white`. On `orange` and `peach` fills, use `navy`. Never put orange or peach text on a light surface.

## Text

`<t>` places text and wraps it for you. Give it `x` and `y` (the baseline of the first line), or `cx` and `cy` to center a block on a point. Give it `w` to wrap at that width. Never break lines by hand and never guess at a width: the builder measures the text in Helvetica Neue and in Arial and wraps so both fit.

| Class   | Size               | Use                                                                                        |
| ------- | ------------------ | ------------------------------------------------------------------------------------------ |
| `h`     | 17 bold, navy      | A heading inside the figure, a card's main label when it is the star.                      |
| `big`   | 22 bold, navy      | A large statement or a number-like label. Rare.                                            |
| `label` | 15 bold, navy      | The name of a thing: a node, a rung, a lane. The workhorse.                                |
| `body`  | 15 regular, ink    | A sentence of explanation.                                                                 |
| `small` | 13 regular, ink    | A detail line under a label. The smallest ordinary text.                                   |
| `over`  | 12 bold caps, blue | An overline label for a group or a column. Written in any case; the builder uppercases it. |
| `mono`  | 13 Menlo           | A literal: a command, a path, a tag. Prefer `<chip>` for a standalone literal.             |
| `stat`  | 40 bold, red       | One big number. Rare.                                                                      |
| `quote` | 24 medium, blue    | A statement on a `chevron` background.                                                     |

Attributes: `x`, `y`, `cx`, `cy`, `w`, `class`, `anchor` (`start`, `middle`, `end`), `tone` (a palette name), `size` (override, 12 to 44), `maxlines`.

Inline tags inside `<t>` and `<detail>`:

- `<em>word</em>`: the deck's stress, bold italic Georgia in red. Use it on one or two words in a whole figure, the word you would lean on if you said the sentence aloud.
- `<key>phrase</key>`: bold teal, for the key phrase.
- `<b>phrase</b>`: bold.
- `<code>literal</code>`: Menlo, for a command, file name or identifier in a sentence.
- `<br/>`: a forced line break.

Escape `&` as `&amp;` and `<` as `&lt;` in text.

## Macros

All coordinates are absolute canvas coordinates. A macro that has children draws itself first and its children on top; the children still use canvas coordinates.

```xml
<!-- A white card with a colored top bar. Children are any elements. -->
<card x="40" y="120" w="220" h="96" accent="teal" fill="white" dashed="false" shadow="true">…</card>

<!-- A card with a title and a detail laid out for you. align="center" centers the block.
     n adds a numbered badge. chip adds a code chip at the bottom left.
     For inline tags in the detail, use a <detail> child instead of the attribute. -->
<node x="40" y="120" w="220" h="96" accent="navy" title="Fresh worker" detail="Own checkout, cold-start packet." n="2"/>
<node x="40" y="120" w="220" h="96" align="center" title="Review"><detail>Verdict <b>per criterion</b>.</detail></node>

<!-- A labeled container: a machine, a session, a phase. color sets outline and label. -->
<group x="40" y="118" w="470" h="250" label="Your laptop" color="blue" fill="white" dashed="false">…</group>

<!-- An arrow. Straight with x1 y1 x2 y2, or any path with d (elbows: "M100 200H180V260", curves: "M..C..").
     color (default deep-navy), dashed, both (heads at both ends), head="false" (a plain line),
     label with lx ly (center x and baseline y of the label). -->
<arrow x1="260" y1="168" x2="296" y2="168"/>
<arrow d="M510 240H560V190H596" color="red" dashed="true" label="fails" lx="553" ly="170"/>

<!-- A pill: a short status or tag. x or cx, y is the top. Width fits the text. outline="true" for a hollow pill. -->
<pill x="424" y="500" color="teal">verified</pill>

<!-- A code chip: a literal on a pale tile. x or cx, y is the top, height 24. dark="true" for navy. -->
<chip x="60" y="270">pnpm run dev</chip>

<!-- A numbered circle, and a check, cross or warning mark. -->
<badge cx="76" cy="150" n="1" color="red"/>
<mark kind="check" cx="76" cy="328"/>   <!-- check (teal), cross (red), warn (orange) -->

<!-- A terminal window with lines. tone per line: cream (default), peach, orange, white. Keep it to 5 lines. -->
<terminal x="40" y="392" w="360" h="150" title="zsh">
  <l>$ pnpm run dev</l>
  <l tone="orange">Error: listen EADDRINUSE</l>
</terminal>
```

Card and node attributes: `accent` (a palette name, or `none` for no top bar), `fill` (default `white`), `stroke` (default `rule`), `dashed="true"` (a planned, optional or absent thing), `shadow="false"`, `rx`. A node also takes `title`, `detail`, `align`, `n`, `badge-color`, `chip`, `tone`, `detail-tone`, `title-class`, `detail-class`, `pad`.

Raw SVG is allowed anywhere for what the macros do not cover: `<line>`, `<path>`, `<rect>`, `<circle>`, `<polygon>`, `<g transform="…">`. Use `$name` colors. Stroke widths are 1.5 or 2 for lines, 4 for the one heavy rule a figure may have. Give a raw shape that holds text `data-box="card"` and `data-surface="$white"` (its fill) so the checker can test the text against it. No `<image>`, `<style>`, `<script>`, `<foreignObject>`, `<use>`, links, gradients or filters of your own.

## Layout rules that make figures read well

- Text never touches the edge of its box. Keep 16 of padding in cards (the checker fails under 8).
- Arrows leave from the middle of a side and arrive at the middle of a side. End an arrow 3 or 4 pixels short of the box it points at. Arrows never cross text, never run through a card, and cross each other as little as possible. Route elbows through the gaps.
- Leave at least 28 pixels between two boxes that an arrow connects, so the arrow has a visible shaft.
- An arrow label sits beside the shaft, not on a corner, and never over a card.
- A loop back is drawn as a path that goes around the boxes, usually underneath, and is often dashed.
- Equal gaps everywhere. If three cards sit in a row, the two gaps are identical.
- Put the thing that matters where the eye lands: left, top, or center. Put the consequence where the reading ends.
- Use a group to say "these are inside that": a laptop, a session, a phase.
- Use a dashed card for something planned, optional, or missing.
- Do not fill the canvas for its own sake. Trim the height so the lowest element ends about 44 pixels above the bottom edge: the stripe band takes the bottom 20, and about 24 pixels of air sit above it. The build prints the content area it leaves you.
- Alignment says "these go together". When two columns line up row by row, or an arrow leaves one particular row, the reader sees a pairing. Draw that only when the lesson states the pairing. Otherwise connect the group as a whole, or break the alignment on purpose.
- A figure never comments on the lesson. No label may say that the lesson does not state, pair, or cover something. When the lesson leaves a thing open, leave it out of the figure or leave it unconnected, and raise the doubt with whoever asked for the figure.
- The title and the subtitle are plain text attributes. They cannot carry inline tags such as em or code.

## Forms that fit

Pick the form the idea already has. Do not turn everything into boxes joined by arrows.

- **Flow**: three to six steps in order. A row of equal nodes joined by arrows, numbered with badges when order matters. More than 6 steps: two rows, or a different form.
- **Loop**: the steps in a row or around a track, with the return path drawn underneath as a dashed arrow. Mark the exit clearly.
- **Before and after, or wrong and right**: two columns with the same structure on both sides, so the eye finds the one difference. The problem side carries red, the fix side teal.
- **Ladder or spectrum**: stacked rows where position means something (weak to strong, cheap to costly), with a labeled axis arrow beside them.
- **Lanes**: who does what. One horizontal band per actor with the actor's name at the left, steps placed in their lane, arrows crossing between lanes.
- **Containment**: nested groups. The outer group is the bigger scope.
- **Timeline**: a horizontal line with ticks, events above and below it, time running left to right.
- **Anatomy**: the artifact drawn in the middle so it looks like itself (a ticket, a terminal, a folder tree), with short callouts at the sides joined to their part by thin lines.
- **Map**: these go with those. Two columns joined by lines, with the many-to-one or one-to-many joins made obvious.

## The loop

1. Read the lesson passage the figure explains. Decide the one idea and the reading order.
2. Write `<id>.figure.xml` in `sources/<course>/`. The file name is the figure's id.
3. Run `bun run figures:check <id>`. It writes `<id>.svg`, `<id>.png` (at twice the size) and `<id>.report.json` into `tmp/figures/` and prints PASS or FAIL with every problem.
4. Open the PNG and look at it as a reader would. The checker finds overflow, overlap, arrows through text, low contrast and off-palette colors. It cannot tell you that the figure is confusing, lopsided, crowded or ugly. You can.
5. Fix and rebuild until the checker prints PASS with no errors, every warning is either fixed or one you can justify, and the picture is one you would put in front of a room.

Typical faults to look for in the PNG: uneven gaps, cards of slightly different sizes, a label crowding a border, an arrow that hits a corner or hides behind a card, an arrowhead buried in a box, two styles of emphasis fighting, a lonely element with no connection, a dense corner beside an empty one, a detail line that wraps to one orphan word.

## The alt text

Every figure has an `<alt>` child: one paragraph of about 55 to 100 words that tells a reader who cannot see the picture what it shows and what it means. Describe the structure and the content in reading order, and end on the point. Write it as plain prose in the course's voice: "Two columns compare…", "A ladder of eight rungs, weakest at the top…". Do not start with "Image of" or "Diagram showing". It becomes the Markdown image's alt text and the description inside the SVG, so it must not contain square brackets, double quotes or backticks; the builder refuses them. `bun run figures:verify` fails when the two disagree.

## A complete example

```xml
<figure id="the-enforcement-ladder-rungs" width="800" height="640" bg="dots"
        title="The enforcement ladder"
        subtitle="Everything above the line is a request. Everything below it is a refusal.">
  <alt>A ladder of eight rungs, weakest at the top. The top four only ask: something you said in the chat, auto memory, CLAUDE.md or AGENTS.md, and a skill. A red line crosses the ladder. The four rungs below it refuse: a permission rule at the tool boundary, a hook at one lifecycle event, a required CI check for everyone at the integration boundary, and the OS, the sandbox, or the network no matter what the model thinks.</alt>

  <t x="760" y="128" class="over" anchor="end" tone="muted">Weaker</t>
  <arrow x1="748" y1="142" x2="748" y2="572" color="muted"/>
  <t x="760" y="598" class="over" anchor="end" tone="navy">Stronger</t>

  <path d="M124 142H114V338H124" fill="none" stroke="$orange" stroke-width="2"/>
  <pill cx="68" y="227" color="peach">ASK</pill>
  <path d="M124 378H114V574H124" fill="none" stroke="$deep-navy" stroke-width="2"/>
  <pill cx="68" y="463" color="deep-navy">REFUSE</pill>

  <card x="136" y="140" w="592" h="44" accent="none" fill="tint-peach" stroke="peach" shadow="false">
    <t x="154" y="167" class="label">Something you said in the chat</t>
    <t x="436" y="167" class="small">Ask, until the next compaction</t>
  </card>
  <!-- three more pale rows, then: -->
  <line x1="136" y1="358" x2="728" y2="358" stroke="$red" stroke-width="4" stroke-linecap="round"/>
  <card x="136" y="376" w="592" h="44" accent="none" fill="deep-navy" stroke="deep-navy">
    <t x="154" y="403" class="label" tone="white">A permission rule</t>
    <t x="436" y="403" class="small" tone="peach">Refuse at the tool boundary</t>
  </card>
  <!-- three more navy rows -->
</figure>
```

Two finished sources to study before you draw: `sources/agentic-engineering-playbook/the-enforcement-ladder-rungs.figure.xml` is the full version of the ladder above, on `dots`, and `examples/kitchen-sink.figure.xml` uses every macro on `grid`. The second is a test sheet, not a real figure. `bun run figures:check` on either one draws it into `tmp/figures/`.
