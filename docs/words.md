# Words people read

What Tobler calls things on the page, in help and in what it writes, and how that maps to the names in the code.
Agreed with Rob on 20 Dec 2026 (the copy pass; design and the consultant's read in the claude.ai project,
`claude/copy-pass-2026-12-20.md`). `test/words.test.mjs` keeps retired words out of what people read: anything not
yet changed is on its `KNOWN` list with an owner and a reason, and that list only shrinks.

**The code keeps its own names.** `run`, `screen`, `analyst`, `kept`, `atlas` stay in identifiers, settings keys, files
and records. This file maps them to the words people see; renaming code to match the page isn't the goal.

## The voice
1. **Say what happens, not how it works.** A switch names the outcome; its helper line says what changes for the
   person. How it works goes in help.
2. **One helper line, two at most.** If it needs three, link to help.
3. **A consultant's words, not ours.** The code's nouns below don't reach the page unless a consultant would use them.
4. **Two levels of noun for a result.** Where the page doesn't know or care what kind of result it is (R1, R2…), say
   **analysis**. Where it knows, use the skill's own name: "Constraints screening · R3", "Developable area · R4",
   "Screen it" for the screening skill. On anything that leaves Tobler (report, share page, data pack) say
   "constraints screening" or "desk screening", never a bare "screening", so it isn't read as a formal EIA screening
   opinion. Avoid "assessment" (EIA is a formal process) and "study" (already one kind of result).
5. **Tobler is the one voice.** Tobler is "your geospatial analyst"; it says "I" in the chat and "Tobler" elsewhere.
   There is no second character called "the analyst": the step where the model reviews the checks is **AI review**.
6. **Buttons are verbs, two or three words.** "Sign in", "Save to my account", "Delete account".
7. **Errors say what happened and what to do, once.** A status code goes in brackets at the end, only where support
   would need it.
8. **No padding.** Keep a reassurance only where it answers a real worry (a client's boundary: "Nothing saved").
9. **British English, sentence case, no exclamation marks.**
10. **Never soften a gap.** "Not checked" is never "none found"; licence and privacy lines keep their warnings
    ("Leave off for any commercial work"). Shorter must not mean less true.
11. **Earlier labels are defaults.** Most were picked from suggestions; change them when a rule here says so, and say
    which changed.

## Glossary
| In the code | On the page | Notes |
|---|---|---|
| run, screen (a result) | analysis; the skill's name where known | R1, R2 stay as the ids |
| `analyst` (the judging step) | AI review | Settings: "AI review" |
| the analyst (as a character) | Tobler | "Tobler is still working" |
| judge, judging | review, reviewing | |
| kept (in the account, in this browser) | saved | |
| put away (a site) | close | Tooltip says it stays saved |
| the atlas | Tobler's data catalogue; the catalogue | The Atlas name in help and About |
| bring in (a layer) | add | |
| asset (type) | what's planned | |
| must-check | required check | |
| measured in code, written in code | measured by Tobler; based on … | |
| preview, trial (accounts) | beta | |
| not in a project | no project | |
| quick picks | suggestions | |
| tokens (a document's length) | pages | |

## Where the words live
- Page chrome: `index.html`, `js/ws/`, `js/sitetree.js`, `js/library.js`, `js/workingset.js`, `js/feedback.js`,
  `js/runbar.js`, `js/modellimit.js`, `js/storedruns.js`.
- Result words: `js/statement.js` (one writer for card, report, data pack, briefing, map and MCP; the main chat's).
- Help: `help/*.html`; each page that names a page word watches this file (`help/watch.json`).
- The model's own words: the voice section of the prompts in `tobler-skills` (changed through the gate).
- Words other AIs read: `mcp/tools.json` descriptions.
- Not yet: one strings file for every page string. That's the step before a Dutch version; the test makes it cheap.
