# Curated global stars

`source: curated-real` is reserved for players outside the Big-5 feed. The core league totals below are sourced; advanced fields that those sources do not publish (`xG`, `xA`, key passes, progressive carries, tackles, pressure regains) are conservative scouting proxies and are not presented as source facts.

## Lionel Messi — Argentina / Inter Miami

- Dataset season: 2025 MLS regular season (most recent completed league season)
- Recorded: 28 appearances, 2,420 minutes, 29 goals, 19 assists
- Sources:
  - MLS: https://www.mlssoccer.com/news/inter-miami-s-lionel-messi-wins-2025-mls-golden-boot-presented-by-audi
  - Minutes cross-check: https://footballstatistics.co.uk/player/l-messi/
  - xG context (20.35): https://www.yardbarker.com/soccer/articles/miamis_lionel_messi_by_the_numbers_inside_a_record_breaking_mvp_season/s1_13132_43187507

## Cristiano Ronaldo — Portugal / Al-Nassr

- Dataset season: 2024-25 Saudi Pro League (most recent completed league season with stable source data)
- Recorded: 30 appearances, 2,620 minutes, 25 goals, 3 assists
- Sources:
  - FBref match logs: https://fbref.com/en/players/dea698d9/matchlogs/2024-2025/Cristiano-Ronaldo-Match-Logs
  - Sporting News season summary: https://www.sportingnews.com/us/soccer/news/cristiano-ronaldo-goals-al-nassr-2024-25-cr7-stats-saudi-arabia/eebc96c8757d5021a38179dd

## Exact-name scout limitation

Qdrant payload indexes now cover `name` and `search_aliases`, and the star payloads include short-name aliases. The current `/api/scout` backend only parses style/nation/age intent and performs style-vector search; it does not filter or boost by `name`/`search_aliases`. Therefore a bare query such as `Messi`, `Ronaldo`, or `Jude` is not guaranteed to rank that exact player until the backend scout adds an exact payload-match path. That backend change is outside this task's ownership.
