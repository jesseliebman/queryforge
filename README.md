# QueryForge

**Fit separate data sources together, see what can't be matched, and get a checked report.**

**[Try it](https://jesseliebman.github.io/queryforge/)** · [Read the case study](https://jesseliebman.github.io/jesse-liebman-portfolio/case-studies/queryforge/)

A made-up company, Moosetail Media, is about to release a game. Its website sees who clicks through to a store, and the stores report what they sold. Nobody can match the two person by person. QueryForge shows what can be matched, runs the queries, checks the result and drafts the report.

1. **Answer.** One store gets the most clicks, and another gets the most pre-orders.
2. **Connect.** See what joins exactly, what only lines up in total and what can't be connected.
3. **Run.** Run the queries and check the file that comes back. If a check fails, there is no report.
4. **Report.** Press any number to see its formula, source and query.

There is also a [partner report](https://jesseliebman.github.io/queryforge/#launch=pilot) that leaves out what should stay inside, and a question where [the winner depends on what you mean by "stay"](https://jesseliebman.github.io/queryforge/#step=stay).

The company and data are made up. The queries, checks and database are real and run in your browser. The queries and email drafts were prepared ahead, so there is no live AI. Nothing you type or drop in leaves the page.

## Run it
Built with TypeScript, Vite and SQLite. Needs Node 22 or later.

```bash
npm install
npm run dev     # http://localhost:5173
npm test        # unit tests
npm run e2e     # browser tests, in your installed Chrome
```

## Copyright
© 2026 Jesse Liebman. All rights reserved. You're welcome to try the demo and read the code, but not to reuse it. See [LICENSE](LICENSE). [Overpass](src/ui/fonts/OVERPASS-LICENSE.txt), [Source Serif](src/ui/fonts/SOURCE-SERIF-LICENSE.txt), [IBM Plex Mono](src/ui/fonts/IBM-PLEX-LICENSE.txt) and [sql.js](public/sqljs-license.txt) keep their own licenses.

More of my work: [jesseliebman.github.io/jesse-liebman-portfolio](https://jesseliebman.github.io/jesse-liebman-portfolio/)
