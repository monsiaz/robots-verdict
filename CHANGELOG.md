# Changelog

## 0.1.0 (2026-12-26)

First release.

- `parseRobots`: a robots.txt line by line, groups as RFC 9309 defines them, syntax problems attached to their line.
- `chooseGroups` and `verdictFor`: the group a crawler obeys and the rule that decides, longest match in octets, Allow on a tie.
- Documented fallbacks: Applebot, Googlebot-Image and Googlebot-News follow the Googlebot group when they have none.
- `verdictSentence`, `fileLines`, `matrixCsv`: the verdict as a sentence, as an annotated listing, as CSV.
- `vendorNotes`: what the vendor of 28 bots documents about robots.txt, with its source and the date it was read.
- `fileStateChecks`: what the status, redirects, size, type and encoding of the served file change for a crawler.
