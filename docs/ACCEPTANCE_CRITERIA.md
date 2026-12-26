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
| L2-01 | The pilot has two steps of its own, Files and Send, and shares no table or query with the game | U, E |
| L2-02 | Its report and drilldown numbers match counts made straight from the made-up rows, without SQL, for any range of dates | U |
| L2-03 | A PDF or CSV somebody sends is known by what's inside it, never its name | U |
| L2-04 | Three files land and exactly one is wrong, in three ways: a day missing, last week's file, a wrong total. The ordinary checks catch each, and the report stays closed until it's put right | U, E |
| L2-05 | The partner's copy and its email carry no number from a source kept inside. Trying to send our own copy is stopped | U, E |
| L2-06 | Both copies are one page. Switching keeps your place, and every inside number on ours, the drilldown included, is yellow and matches a count made by hand | U, E |
| L2-13 | The drilldown filters by date, channel and row. What can't be split by channel says so, and that includes ad spend, because its source names no channel | U, E |
| L2-07 | A group with fewer than 30 people shows no rate, and says why | U, E |
| L2-08 | A follow-up that only needs a file keeps the run. One that needs queries makes a new run | U, E |
| L2-09 | The ads team's version agrees with the main report, or the report stops | U |
| L2-10 | The build brief carries every query, file, rule and inside-only mark in the run | U, E |
| L2-11 | Printing opens every table and leaves out the controls | E |
| L2-12 | Each launch has its own address. Switching never carries a file or report across. Old movie links open the first screen | E |
| UN-01 | Nothing is said to do better per person, per click or per dollar unless the gap is bigger than luck would make 19 times out of 20. Otherwise it's called too close, in the headline, the findings and the email | U |
| UN-02 | The game's report counts its sources three ways: link clicks, people who went to a store, and people per 100 clicks. Each way says who leads, worked out from the numbers. None says where to put money, because only the ads have a cost | U, E |
| UN-03 | Every bar's length matches its printed number, and each shows how far luck could move it. The numbers match counts made without SQL | U, E |
| UN-04 | The name to follow keeps its color however the order changes. The picture fits, passes axe and reads aloud at 1280, 390 and 320 pixels | E |
| UN-05 | A rate's receipt gives its range in words | E |
| UN-06 | An ad is called cheapest only if it beats every other ad with a cost by more than luck. Ads with too few people to show a rate count, and so do people whose link had no campaign, as if they were all the rival's | U |
| UN-07 | "More" or "fewer" people started last week only when the gap is bigger than luck. Otherwise it's "about as many", and the sentence says what was compared | U |
| UN-08 | A finding says which dates it covers when the page has more than one, says "share" when it means a share, and says "most come from" only for more than half. Days that tie for the highest are all named | U, E |
| UN-09 | The number a finding rests on is on the screen at 1280, 390 and 320 pixels without scrolling a table sideways | E |
| UN-10 | The pilot says its newest players may still go to a store, on the page, in the drilldown and in the email | U, E |
| EZ-01 | The game's file can be looked at, taken out and put back. While it's out, the report can't be opened | E |
| EZ-02 | Every step has a way back, and any step this run has reached can be opened again without losing anything | E |
| EZ-03 | A follow-up is one press: it's run, checked and open in the report | E |
| EZ-05 | Every version of a report has a tab from the start. The build brief is under "More from this run" | E |
| EZ-04 | The report ends. The other launch is offered until it's been seen, then only the other apps, with the case study in the bottom bar | E |
| WH-01 | The first screen says who counts what, and what the app does | E |
| WH-02 | Each step says whether AI, a rule or a person acts. AI's part is always said to be done ahead of time | E |
| WH-03 | Once the pilot's files pass, it shows what it shares with the game launch and what changed. It doesn't repeat the game's steps | E |
| CK-01 | A newer version that takes the credit away counts in both credit queries. An assist beside a credited row doesn't take the credit, and the old form of the query is stopped | U |
| CK-02 | A store's day outside its own usual range warns without stopping, names the store, day, number and range in the check and under the headline, and says who leads without it. The normal data doesn't trip it | U, E |
| CK-03 | The pilot's headline is the three-week change, worked out from the data and held to the luck rule. It says how much the newest players could matter | U, E |
| CK-04 | The cost per store visitor is only on our copy, and says when luck could explain the change | U, E |
| CK-05 | The game's report says what answer would change the decision, and the store named follows the data | U, E |
| CK-06 | The build brief says who it's for and what it decides. Anything undecided says so, and who should decide | U |
| CK-07 | The email check reads spelled-out amounts and plain cause words, and says what it can't catch | U, E |
| CK-08 | At 345 and 320 pixels every number in the pilot's file cards and weekly tables shows whole, and a wrong pick answers beside the card that was pressed | E |
| EV-01 | The current app is at the front and the earlier version is in `second-version/`. The build stops if not | Build check |
| EV-02 | The earlier version has its own address, title and share tags, and every screen says it's an earlier version and links to "Which players stay?" in the current one | U, E |
| EV-03 | Nothing in the current app links to the earlier version. A report's end links to "Which players stay?" instead, and Back returns | E |
| ST-01 | "Which players stay?" is offered at the end of the report. It shows one leader on playing, another on paying, and the first again without the prepaid passes. Every number opens its working and SQL | U, E |
| ST-02 | A typed question is answered, asked about or refused with a reason and questions that work. It never says why something happened. A group that's too small gets no number | U, E |
| ST-03 | The question and the meaning picked are in the address, so Back, reload and a link work, and the page says so | U, E |
| FS-01 | The first screen shows the answer with no presses. Both stores are in both pictures, each keeps its color, and every number can be pressed, at 1440, 390, 345 and 320 pixels | E |
| FS-02 | "Which ad sold the most pre-orders?" is refused on the first screen, with the reason | E |
| FS-03 | The source question has its own address, and is a finding in the report. It opens showing that the source with the most link clicks comes last per click, with that bar in view | E |
| FS-04 | The partner pilot is offered at the end of the report as a task | E |
| FS-05 | One press copies, pastes, runs and downloads, and shows each with who does it. The file still has to be handed over. The SQL tool can still be used by hand | E |
| FS-06 | At 345 pixels the closed report is under 2,200 pixels tall. The email, extra questions and build brief are behind "More from this run" | E |
| FS-07 | Every place has its own address. Back, reload and a link work at each one, and old links open something sensible | U, E |
| FS-08 | Back and Next stay in one place, and the steps stay in view on a phone | E |
| FS-09 | A visitor's broken file never changes the answer on the first screen. "See how it was built", on a report opened from a link, starts a new run | E |
| FO-01 | The store report is four named steps: Answer, Connect, Run, Report. Links to the old six open the step that does that work now | U, E |
| FO-02 | The first screen has one idea. Four numbers and the refusal are all there is to press, besides the frame | E |
| FO-03 | The queries, the run and the checks are one page. Each press replaces what the last one showed, and the next thing to press is on the screen and not behind the bar at 345 pixels | E |
| FO-04 | At 345 pixels, each step before the report opens with 170 words or fewer, the frame included, and is under two phone screens tall | E |
| FO-05 | A bad file with no run behind it still leaves a way on | E |
