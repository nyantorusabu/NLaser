# Directed note-link visibility

Pinned Re:LASER 2.17 (project 388537072) evaluates both individual notes
and pending links in `PLAYER.drawNotesList()` (`ad%`). Its `f:/vz` calculation
snaps |Z| < .001 to zero. Branches `vF/vB` require -100 ≤ authored source Z ≤
1000 with default lane bounds; `f=` suppresses linked note faces behind zero.
The nested `vQ/bS` check requires the **source** of a pending link to be strictly
nearer than the far edge. These constraints are simultaneous, not “either
endpoint visible”. `PLAYER.drawLong` (`BA`) then clips the segment and cuts
wholly behind/wholly beyond segments. `PLAYER.drawLongList` (`akE`) separately
submits held links using the tracked long list; the pending check must not
be applied to those links.

On the original ライアーダンサー / EASY, `spd/32/-2800` reverses depth:
at 10800 ms, link IDs 27→28 have depths +2319.059→+935.529, so the pending
link is skipped even though its destination is visible. At 11100 ms,
IDs 28→29 are -73.788→+1310.729: the source is within the initial window,
so the input segment survives the call and is clipped. At 11125 ms the same
source is -171.788 and the destination +1212.729: the pending link is now
ineligible. The earlier candidate incorrectly drew it at that moment because
its range index included links spanning the near boundary. Unit tests assert
borders, and actual Chromium/WPE Canvas differs at the erroneous frame.

The renderer indexes eligible pending sources once per chart and handles
already-active links separately. This does not change judging or audio.
The source's `Bo/aiu` and `Su/SJ` use the lane color for eligible shadows;
`R+` and `BC` consume the note color for faces. Clearing note color can leave
an otherwise legitimate shadow; a shadow alone is not a Note direct-touch
target. Fixed lane/key input still judges the note. The older assets'
separate vertical pen and height conventions are not claimed here.
