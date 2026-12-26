# Legislation search and reading

An exact Act citation, including the title and year, opens the Act at
`/ln/<identity>`. The same route supports UK Public General Acts, Acts of the
Scottish Parliament, Acts of Senedd Cymru, Acts of the National Assembly for
Wales, Measures of the National Assembly for Wales, Acts of the Northern
Ireland Assembly, Northern Ireland Orders in Council and UK Statutory
Instruments. Pages name the type; a Measure or instrument was approved or
made rather than given Royal Assent, and the reader, details and search preview
use neutral "legislation" wording. The main action is "Read the Act" for Acts,
"Read the Measure" for Measures and "Read the legislation" for instruments and
Orders. Whole Act results are counted as Acts only when every one is an Act;
otherwise they are items of legislation.

The search result and preview show the chapter, extent in
words, enactment date, Act status, provision counts, the number that need
checking before relying on them (singular when one), and the first
four top-level Parts when held. Search results, previews and Act details
show the shared extent notice even when the response has no notice; if the
response notice already states the same warning it is shown once. The extent
notice appears before any other notice and before the checking status. An Act
result also shows its response notice above the details. Exact provision
citations still open the individual provision and its amendment history.

The Act opens in document order with Parts, Chapters, cross-headings and
provisions, followed by schedules. Its contents navigator highlights the
reading position. Selecting an entry or following a link such as
`/ln/ukpga/2010/15#section-149` loads the target page and focuses the heading.
The navigator updates as the reader scrolls. On narrow panes the contents
can be collapsed.

`GET /api/search/legislation/<identity>` supplies provenance and lightweight
contents metadata. `GET /api/search/legislation/<identity>/text?offset=0&limit=24`
returns up to 50 ordered entries and a nullable `nextOffset`. Structural entries
refer to the matching contents headings. Provisions include wording and nested
paragraphs when held, plus links to the individual provision and the official
source. The reader requests 24 entries at a time and loads subsequent pages as they
approach the viewport. Deep links start on the target page, with a control
to load earlier wording.

Alternative versions of a provision, such as an extent-specific version for
Scotland, keep their statutory number. legislation.gov.uk's version suffixes
(`3n1`) stay in label paths, URLs and anchors so each version is addressable,
but never appear in a label or citation. Each version of a versioned provision
carries a `versionNote` naming its extent, for example "Version for Scotland".
Extent is shown in words, for example "England, Wales and Scotland". A final
`/entry-{number}` from a repeated provision is removed from the official
version link on a subsection. An Act page whose extent has Wales but not
England says "Extends to {places} only. It is not the law of England." An
Act page whose extent has neither England nor Wales says "Extends to {places}
only. It is not the law of England and Wales." Welsh legislature types with
England in their extent warn to check whether the law applies only in relation
to Wales. An unknown extent code says "Extent not recognised. Check where this
applies before relying on it." and is never shown as a place. A devolved Act or
Order with no recorded extent says to check where it applies before relying on
it. A provision page shows its `versionNote` once in the same warning box as
the Act page. In the reader, a provision whose own extent needs a warning shows
the shared notice above its text, but a provision with the same extent as the
whole Act does not repeat it unless it is the section opened from a link. A
linked Part heading whose extent differs from the Act shows the shared extent
notice there. A subsection with an unrecognised status shows the same warning
as an unrecognised provision.

A provision with changes recorded on legislation.gov.uk but not yet applied
(`amended_not_held`) shows its latest stored wording under a prominent
"Check before relying on this" warning, with the reason in its notice, the date
its changes were last checked (`effectsCheckedAt`) and a link to the official
version, as legislation.gov.uk and commercial services do. Search
results and previews carry the same notice above any extract, including for
current provisions, and never add a reason the notice does not give. Verify
never reports a quotation as an exact match against such wording; it asks for a
check against the official version. Repealed provisions keep their place with
the repeal notice and official link, and their stored wording is excluded from
the response. These rules apply to the provision reader and the Act reader
alike.
Obiter stores the latest revised text, not point-in-time versions. Instead of
a point-in-time date, the Act header, provision page and search preview say
when the text was last checked against legislation.gov.uk for outstanding
changes (`effectsCheckedAt`; for an Act, the earliest and latest check of its
provisions, shown as one date or a range). Where changes were never checked,
they show the retrieval date and say so. Judgment legislation citations resolve
Northern Ireland, Senedd, Assembly and Measure citations, link Northern Ireland
Act citations to `nia` only from 2000 onwards, and use `nisi` only for an SI
marked `(N.I.)`. While the list of held law is loading or cannot be loaded,
judgment links to legislation stay on the official site rather than risk a
dead in-app link. Malformed legislation paths, including `lnukpga/...` and
encoded path escapes, are refused.
