# Protocol Quest
CFD EMS study game. Plain HTML/CSS/JS, no build step.
A push to main goes live to real users.

## Approval
- Show new features standalone first.
- Push only after Tristan approves and says he's ready.

## Clinical
- CFD protocols, procedures and policies always win.
- Doses come from the Algorithm Drugs doc, never the
  protocol book's Drug Formulary pages.
- Source missing or conflicting? Stop and ask. Never guess.
- Label outside info, e.g. "AHA, not CFD". Never grade it.
- "Consider" steps are optional, with no penalty.
- For clinical edits, report old text, new text and page.

## Code
- Paths are case-sensitive: App/ Fill/ Pages/ Streets/Maps/
- Never change card or call ids. Progress is saved to them.
- Never rename or clear saved-progress keys.
- New progress keys go in KEYS in both App/cloud.js
  and App/lock.js.
- If App/games.js changes, bump its ?v= in index.html.
- Firebase rules aren't in this repo. Give Tristan any
  changes to publish himself.
- Public repo: no passwords, patient info or member details.

## Before saying done
- Before every push, run `node Tools/check.js` and show
  Tristan the result. Don't push with any PROBLEM showing.
- Check that JSON parses and scripts have no errors.
- Test at iPhone and iPad sizes, with existing progress.
- Add user-facing changes to the top of App/updates.json.
- Say what was and wasn't tested.
