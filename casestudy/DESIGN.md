# Case study design bar

What "polished" means for the case study pages, written down so the template
can be judged and improved the same way every day. The bar is the deck the
Andheri team made by hand: a 33-page, 16:9 business case. This file
describes its design only. No figures from it belong here: this repository
is public.

## The page

- 16:9, 338.67 x 190.5 mm (PowerPoint widescreen). Screen and print are the
  same page.
- Every content page has the same frame: a thin running header (study title
  left, section right), one serif headline, the content, a source line and
  the page number at the foot. Nothing touches the frame's edges.
- One idea per page. A page that needs a second headline is two pages.
- Every page fills its height. A page whose content ends in the top half
  needs a larger chart, a bigger figure or a merge with its neighbour.

## Section openers

- Full-bleed photograph, darkened towards the bottom, the section number,
  title and one sentence in white, three big figures along the bottom.
- The caption "AI-generated illustration" sits in a corner, small, every time.
- Without a photograph, the band must still look deliberate, not empty.

## Figures and text

- Big numbers in the serif face, in the accent colour, each with a label of
  one short line under it and, where needed, a second line in a lighter tone.
- Every chart or table is paired with a "What it means for us" box: two or
  three consequences, each one sentence, on the right or below.
- Prose is plain spoken English. No em dashes. No marketing words.
- No sentence appears twice on a page: a box the renderer writes leaves out
  what the workbook's reading beside it already says.
- One row of points, alone or with its row of figures, sits between two
  hairlines as one band of the page. A point's text starts with a capital
  even when the workbook writes it in lower case (display only).
- When each point in a row ends on a figure, the figures share one line,
  whatever the length of the text above them.

## Charts

- Labels sit on or beside the thing they label and never overlap each other,
  the axis or another mark.
- Every axis says its unit once. Values are printed on the marks so the
  reader never estimates from gridlines.
- One accent colour for "ours", greys and muted blues for the market.
- A projection is visibly different (dashed or lighter), and the legend or
  label says so.
- Floating ranges (bars that do not start at zero) carry a faint scale at
  round values, since they have no baseline to compare against.
- Every value scale steps in round values (1, 2, 2.5 or 5 times a power of
  ten), never in equal fifths of the data. A line chart's value label sits
  on the side of its point away from its neighbours, never on the line.
- Bars that are compared stand on one shared baseline, and their heights
  are proportional to the value (no fixed offset); labels or name lists
  hang below the baseline, never push a bar up.
- A row of two or three charts is drawn taller than its width needs, so it
  reaches down to the reading at the foot; the width, and so the type size,
  stays the same.
- A bar list that compares groups (our two buildings, then the rivals)
  leaves a gap between the groups, so each reads as one block.
- A label at the end of a bar stays inside the chart: the chart keeps room
  for its longest label. A segment too narrow for its value prints it just
  under the bar; a value is never dropped.

## Tables

- Numbers right-aligned in the mono face; text left. Totals ruled above.
- Group headers in small caps in the accent colour.
- A table that runs past the page is split, never shrunk below 7.5 pt.
- Tables side by side with the same number of rows (one per building)
  share row heights, so their rows line up across the page and the tables
  end together.

## How the daily review scores a page

For each page, from its PNG:

1. Overlap: any text over text, a mark or the frame? (must be none)
2. Fill: how much of the page height is empty below the content? (under a
   quarter)
3. Hierarchy: is there one obvious headline and one obvious figure or chart?
4. Pairing: does every chart or table have its "what it means" box?
5. Type: anything under 7.5 pt, or a line longer than about 110 characters?
6. Consistency: header, footer, margins and colours the same as the
   neighbouring pages?

## Known issues

The daily review keeps this list current: it adds what it finds, removes
what it fixes, and fixes the worst one to three first.

- Table pages open their rows to use spare height (casestudy/index.html,
  fitTables, up to 6 mm a row) once a tenth of the page is free under the
  table, so the decision page and the options and costing tables now reach
  the foot; levers (six rows) still reads airy rather than full.
- Getting there (page 12): rows may open up to 10 mm under a foot box now,
  but four short rows a table still leave a narrow band above the box.
- The buildings side by side (page 11): the table now runs the page width at
  body size with its boxes in a row at the foot; with a two-line source, the
  boxes sit close to it.
- Side columns of a table page: two boxes read as two panels (the first
  grows to meet the second), and a short first box now sets its text up to
  2.4 pt larger before it adds height; levers and the decision read still
  keep some space at the foot of that box. A single side box (recent deals,
  managed offices next door) is now set larger too, but is not stretched, so
  the column under it stays open beside a long table. A bare figure over its
  box (operators opening) keeps the two together at the top instead of
  stretching the figure; the column under them stays open too.
- One seat (page 7): the chart fills its column (a big chart may take up
  to 122 mm), and a side column beside a big chart now gets the same
  treatment as one beside a table (its reading is set larger); the column
  still ends above the chart's foot.
- Point grids of two rows (key infrastructure, why it works, pipelines 2 to
  5) now open each point on a hairline with the text a size up, so the rows
  read as bands; short points still leave space under the first row.
- Openers with no figures (07 in the Andheri workbook) set the title low
  like a part title; with no photograph, the band now carries a faint plan
  grid and the section number large in outline. A real photograph would
  still read better.
