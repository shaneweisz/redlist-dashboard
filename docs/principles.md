# Principles

What decisions about this dashboard have been weighed against so far. This is a description, drawn from six months of the project's history, and not a rule list: each principle has given way at some point, and the line under it says when. Use it to see what a choice is trading, then decide.

## The ten

1. **Every number can be checked.** Accuracy comes first. A count links to where it can be checked, and where it differs from the source's own figure (Catalogue of Life, GBIF, the Red List's Table 1a) we can say why. Where a recognised method or authority exists (CoordinateCleaner, GeoCAT, the checklists Table 1a cites), we follow it instead of inventing one.
   *Gives way when* the official figure is itself wrong, or a group's own checklist is the better authority and takes the count further from Table 1a.

2. **State what is known, neutrally.** Name the source without taking its side: "lumped in Catalogue of Life", not "lumped". While something loads, show a spinner, never a zero or the previous value. Plain wording, without alarm or reassurance nobody asked for.
   *Gives way when* a real doubt about a match has to be shown so the reader can judge it; how visible that should be is not settled (see Tensions).

3. **Complexity has to earn its place.** Before adding a rule, a file, a column or a control, the question is whether it is a net improvement or something to regret. Features nobody uses get removed.
   *Gives way when* the complexity buys credibility, such as counting a group by its own authority, and it is necessary, modular and can be taken out again.

4. **Explainable.** Names, file layouts and rules should make sense without a walkthrough. The sync and the matching should take a few sentences and a real species to explain, and their specs ([sync.md](sync.md), [specs/](specs)) say why each rule is there.
   *Gives way when* an explicit list or a one-off rule is easier to explain than the general rule that would replace it.

5. **The lasting fix.** There is no deadline, so the root cause is worth finding. Earlier behaviour and old links don't bind us where they were wrong.
   *Gives way when* a cheaper step is enough for now and is called that, or the lasting fix keeps growing and is better dropped and restarted.

6. **Built for Red List assessors, Specialist Groups and Red List staff.** The test of a feature is whether they would use it and agree with it. When unsure whether a GBIF record belongs, show it, labelled, and let them filter.
   *Gives way when* showing something would mislead, such as a layer that doesn't cover a group.

7. **A quiet, fast, consistent interface.** Few words. One term and one control style for the same thing everywhere. Whole lists, not "+ n more". Nothing clipped by accident, nothing that jumps as it loads, and pages that feel instant. Detail is a click away, not in the reader's way.
   *Gives way when* a feature would otherwise go undiscovered. Layout itself is found by trying and reverting, not by principle.

8. **A good citizen of the data sources.** Keep within each source's rate limits, licence and terms; credit and link it. Restricted Red List data (range and habitat maps) stays behind sign-in.
   *Gives way* rarely, and only on the cautious side: a source that says "use it if you cite it" can be used.

9. **One piece of work, one PR, reviewed.** Follow-ups and cleanups found along the way go into the same PR, so it is reviewed and reverted as a whole. A large change gets an independent review before it merges. A matching or counting case that taught us something becomes a test.
   *Gives way when* the work is unrelated, or a follow-up is better judged once the first part is live.

10. **Recommend, don't just agree.** Asked for thoughts, the useful answer is a recommendation, what it costs, and disagreement where there is some. The decision to merge stays with the maintainer.

## Tensions

The principles pull against each other. How each pair has tended to settle:

- **Credibility against simplicity** (1 against 3). A new authority for a group is added when it is modular and can be reverted, and abandoned when matching to it turns into case-by-case fixes.
- **Transparency against clutter** (1 against 7). Everything stays auditable, one click away: a tab, a panel, or a filter, not a marker on every row.
- **Showing a record against never being wrong** (6 against 2). Show it and label it.
- **The newest data against one consistent release** (1 against 4). One release throughout, with the version stated.
- **Minimal against discoverable** (within 7). Unsettled; hints and chevrons come and go.
- **The lasting fix against complexity** (5 against 3). The lasting fix wins while it stays explainable, and loses once it balloons.

## Unsettled

Whether a doubt about a match is flagged on the species row. [specs/matching.md](specs/matching.md) says doubts are flagged, not hidden; a later view is that a flag on a row causes alarm, and that a problem should be resolved or reached through a filter instead.
