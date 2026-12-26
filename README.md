# judo-scoreboard

Easy to use Judo contest Scoreboard.
Download the latest release artifact, extract, and launch index.html, or simply use it [here](https://ngavishtech.github.io/judo-scoreboard/judoscoreboard/).
All keyboard shortcuts are listed in the app, below the scoreboard.

## Fight timeline

The line between white and blue shows what happened during the fight, and when.
White's records are above the line, blue's are below it.
It appears in the control window only, not in the view-mode window (second monitor).

| Record | Meaning | How it is added          |
|--------|---------|--------------------------|
| A      | Attack  | Arrow Up (white) or Arrow Down (blue) |
| O      | Osaekomi | Automatically, shown on tori's side once tori is assigned |
| T      | Toketa  | Automatically, when an osaekomi is ended by Toketa (W) or reset (S) |
| S      | Shido   | Automatically, with the shido |
| Y      | Yuko    | Automatically, with the score (including osaekomi) |
| W      | Wazari  | Automatically, with the score (including osaekomi) |
| I      | Ippon   | Automatically, with the score (including osaekomi) |

- Each record shows the time of the main clock.
- In golden score, a `GS` line is added and later records show the time counting up.
- Hover over a record to change its time or delete it. Right click also deletes it.
- The score and the timeline are in sync: deleting a record removes the score, and removing a score removes its record.
- Changing the time of a record does not change the score.
- The timeline is cleared when the fight is reset (Enter).
