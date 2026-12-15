# PoB2 fixtures

Real Path of Building 2 exports, decoded to XML. Players attached them to public bug reports and pull
requests of PathOfBuildingCommunity/PathOfBuilding-PoE2; the repository owner approved these five for tests.

| File | Source | Covers |
|---|---|---|
| `witch-lich-1_0.xml` | issue 2796 | tree 1_0, weapon-set passives, item-granted skills, a third weapon set |
| `sorceress-stormweaver-1_0.xml` | issue 2836 | tree 1_0, weapon-set passives, mid level |
| `warrior-warbringer-loadouts-0_5.xml` | pull request 2695 | 4 tree specs, item sets and skill sets, active set is not the first |
| `monk-leveling-loadouts-0_4.xml` | issue 1982 | 5 tree specs, item sets and skill sets, no ascendancy, old class ids, notes |
| `druid-oracle-0_5.xml` | issue 2433 | weapon-set passives, attribute order differs from newer exports |

Changes to the originals: the character and account hashes in `<Import>` are removed, and the notes of the
Monk build (a third-party guide) are replaced by a short text of our own in the same markup.
