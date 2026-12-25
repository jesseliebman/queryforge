# Acceptance criteria

U: unit test. E: real-browser test.

| ID | Criterion | Test |
|---|---|---|
| L1-01 | How two sources connect is worked out from their columns | U |
| L1-02 | A question the data can't answer is refused with the reason, and the missing fields really are missing | U, E |
| L1-03 | A query with an unknown table or column, a write, a second statement, an unfilled setting or a missing cleanup rule stops the build, and nothing is written | U |
| L1-04 | All queries go in one paste. A changed run gets a new stamp | U, E |
| L1-05 | The SQL tool runs what is typed and shows the database's own error | E |
| L1-06 | A file is known by its stamp, not its name. Another run's file or a stranger's file is refused | U, E |
| L1-07 | A missing row, a cut-off file, a full row limit or data that stops early blocks the report | U |
| L1-08 | Report numbers match counts made straight from the made-up rows, without SQL | U |
| L1-09 | The headline changes when the data does | U |
| L1-10 | Any number opens its formula, source and SQL | E |
| L1-11 | A new question adds a confirmed metric, a query, a new run and a report section | U, E |
| L1-12 | An email draft uses only numbers from the report, says what can't be known, and flags a number someone changes | U, E |
| L1-13 | Every step passes axe (WCAG 2.2 AA) with contrast and fits at 1280, 390 and 320 pixels | E |
| L1-14 | Reload, Back, a shared link, an old link and blocked copying all leave a way on | E |
| L1-15 | Nothing is sent outside the site | E |
| L1-16 | A visitor can try a missing column, last week's file, data that stops a day early and a half download. Each is a real bad input, stopped by the check meant for it, and the report stays closed | U, E |
| L2-01 | The movie runs through the same six steps with its own sources, queries, metrics and report, and shares no table or query with the game | U, E |
| L2-02 | Its report numbers match counts made straight from the made-up rows, without SQL | U |
| L2-03 | Every way to break it works for the movie too, and it won't take the game's file | U, E |
| L2-04 | A region with too few survey answers shows no rate, and the report says why | U, E |
| L2-05 | When nothing changed, the report and email say so. When the data changes, the words do | U, E |
| L2-06 | Each launch has its own address. Switching never carries a file or report across | E |
| UN-01 | Nothing is said to do better per person or per click unless the gap is bigger than luck would make 19 times out of 20. Otherwise it's called too close, in the headline, the findings and the email | U |
| UN-02 | The game's report counts its sources three ways: link clicks, people who reached a store, and people per 100 clicks. Each way says who leads and what you'd do about it, worked out from the numbers | U, E |
| UN-03 | Every bar's length matches its printed number, and each shows how far luck could move it. The numbers match counts made without SQL | U, E |
| UN-04 | The name to follow keeps its color however the order changes. The picture fits, passes axe and reads aloud at 1280, 390 and 320 pixels | E |
| UN-05 | A rate's receipt gives its range in words | E |
