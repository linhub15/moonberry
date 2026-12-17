SELECT blob1 AS area, blob2 AS outcome, SUM(_sample_interval) AS estimated_count
FROM moonberry_health
WHERE timestamp >= NOW() - INTERVAL '1' DAY
GROUP BY blob1, blob2
ORDER BY area, outcome
