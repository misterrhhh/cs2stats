import express, { Request, Response } from "express"
import { getAllSavedMaps } from "../../utils/files"
import { computeSeries, makeSeriesId, makeLegacySeriesId, scoreLine } from "../../utils/stats"

const router = express.Router()

// GET /stats/series - group maps into series (<= 8 hours window)
router.get("/series", async (_req: Request, res: Response) => {
  try {
    const maps = await getAllSavedMaps()
    const series = computeSeries(maps)

    const enriched = series.map(s => {
      const teamMeta = new Map<string, { name: string; id: string | null }>()
      for (const sm of s.maps) {
        const full = maps.find(x => x.id === sm.id)
        if (!full) continue
        for (const t of full.teams) {
          if (!teamMeta.has(t.name)) teamMeta.set(t.name, { name: t.name, id: t.id ?? null })
        }
      }

      const teams = s.teams.map(n => teamMeta.get(n) || { name: n, id: null })

      const t0 = s.teams[0]
      const t1 = s.teams[1]
      let score0 = 0
      let score1 = 0
      for (const m of s.maps) {
        if (m.finished && m.winner === t0) score0 += 1
        else if (m.finished && m.winner === t1) score1 += 1
      }

      const teamsWithScore = [
        { name: teams[0]?.name ?? t0, id: teams[0]?.id ?? null, score: score0 },
        { name: teams[1]?.name ?? t1, id: teams[1]?.id ?? null, score: score1 },
      ] as const

      return {
        id: makeSeriesId(s.teams, s.started_at),
        teams: teamsWithScore,
        started_at: s.started_at,
        ended_at: s.ended_at,
        finished: s.finished,
        winner: s.winner,
        maps: s.maps,
      }
    })

    res.json(enriched)
  } catch (err) {
    console.error("Error computing series:", err)
    res.status(500).json({ error: "Failed to compute series" })
  }
})

// GET /stats/series/simple - simple list of series: id, teams, maps
router.get("/series/simple", async (_req: Request, res: Response) => {
  try {
    const maps = await getAllSavedMaps()
    const series = computeSeries(maps)
    const simple = series.map(s => {
      const teamMeta = new Map<string, { name: string; id: string | null }>()
      for (const sm of s.maps) {
        const full = maps.find(x => x.id === sm.id)
        if (!full) continue
        for (const t of full.teams) {
          if (!teamMeta.has(t.name)) teamMeta.set(t.name, { name: t.name, id: t.id ?? null })
        }
      }

      const t0 = s.teams[0]
      const t1 = s.teams[1]
      let score0 = 0
      let score1 = 0
      for (const m of s.maps) {
        if (m.finished && m.winner === t0) score0 += 1
        else if (m.finished && m.winner === t1) score1 += 1
      }

      const team0 = teamMeta.get(t0) || { name: t0, id: null }
      const team1 = teamMeta.get(t1) || { name: t1, id: null }

      return {
        id: makeSeriesId(s.teams, s.started_at),
        teams: [
          { name: team0.name, id: team0.id, score: score0 },
          { name: team1.name, id: team1.id, score: score1 },
        ],
        maps: s.maps.map(m => ({ id: m.id, map: m.map })),
      }
    })
    res.json(simple)
  } catch (err) {
    console.error("Error computing simple series list:", err)
    res.status(500).json({ error: "Failed to compute simple series list" })
  }
})

// GET /stats/series/mvps - MVP for each computed series
router.get("/series/mvps", async (_req: Request, res: Response) => {
  try {
    const maps = await getAllSavedMaps()
    const seriesList = computeSeries(maps)

    const result = seriesList.map(series => {
      const agg = new Map<string, {
        steamid: string
        name: string
        teamCounts: Map<string, number>
        kills: number
        assists: number
        deaths: number
        adrSum: number
        mapsPlayed: number
      }>()

      for (const sMap of series.maps) {
        const full = maps.find(x => x.id === sMap.id)
        if (!full) continue
        for (const p of full.players) {
          const cur = agg.get(p.steamid) || {
            steamid: p.steamid,
            name: p.name,
            teamCounts: new Map<string, number>(),
            kills: 0,
            assists: 0,
            deaths: 0,
            adrSum: 0,
            mapsPlayed: 0,
          }
          cur.name = p.name || cur.name
          cur.kills += p.kills
          cur.assists += p.assists
          cur.deaths += p.deaths
          cur.adrSum += p.adr
          cur.mapsPlayed += 1
          cur.teamCounts.set(p.team, (cur.teamCounts.get(p.team) || 0) + 1)
          agg.set(p.steamid, cur)
        }
      }

      let best: any = null
      for (const p of agg.values()) {
        const adrAvg = p.mapsPlayed > 0 ? p.adrSum / p.mapsPlayed : 0
        const score = scoreLine(p.kills, p.assists, p.deaths, adrAvg)

        const team = Array.from(p.teamCounts.entries()).sort((a, b) => b[1] - a[1])[0]?.[0] || "unknown"

        const candidate = {
          steamid: p.steamid,
          name: p.name,
          team,
          kills: p.kills,
          assists: p.assists,
          deaths: p.deaths,
          adr_avg: adrAvg,
          maps_played: p.mapsPlayed,
          score,
        }

        if (
          !best ||
          candidate.score > best.score ||
          (candidate.score === best.score && (candidate.kills > best.kills ||
            (candidate.kills === best.kills && (candidate.adr_avg > best.adr_avg ||
              (candidate.adr_avg === best.adr_avg && (candidate.assists > best.assists ||
                (candidate.assists === best.assists && candidate.deaths < best.deaths)))))))
        ) {
          best = candidate
        }
      }

      return {
        teams: series.teams,
        started_at: series.started_at,
        ended_at: series.ended_at,
        maps_count: series.maps.length,
        mvp: best,
      }
    })

    res.json(result)
  } catch (err) {
    console.error("Error computing series MVPs:", err)
    res.status(500).json({ error: "Failed to compute series MVPs" })
  }
})

// GET /stats/series/:id - details for a specific series id
router.get("/series/:id", async (req: Request, res: Response) => {
  try {
    const { id } = req.params
    const maps = await getAllSavedMaps()
    const seriesList = computeSeries(maps)

    const s = seriesList.find(x => {
      const current = makeSeriesId(x.teams, x.started_at)
      const legacy = makeLegacySeriesId(x.teams, x.started_at)
      return id === current || id === legacy || id === decodeURIComponent(legacy)
    })
    if (!s) return res.status(404).json({ error: "Series not found" })

    const teamMeta = new Map<string, { name: string; id: string | null }>()
    for (const sm of s.maps) {
      const full = maps.find(x => x.id === sm.id)
      if (!full) continue
      for (const t of full.teams) {
        if (!teamMeta.has(t.name)) teamMeta.set(t.name, { name: t.name, id: t.id ?? null })
      }
    }

    const t0 = s.teams[0]
    const t1 = s.teams[1]
    let score0 = 0
    let score1 = 0
    for (const m of s.maps) {
      if (m.finished && m.winner === t0) score0 += 1
      else if (m.finished && m.winner === t1) score1 += 1
    }

    const team0 = teamMeta.get(t0) || { name: t0, id: null }
    const team1 = teamMeta.get(t1) || { name: t1, id: null }

    // Aggregate rounds across maps in the series
    let rounds0 = 0
    let rounds1 = 0
    for (const sm of s.maps) {
      if (sm.team1.name === t0) {
        rounds0 += sm.team1.score
        rounds1 += sm.team2.score
      } else if (sm.team2.name === t0) {
        rounds0 += sm.team2.score
        rounds1 += sm.team1.score
      }
    }

    // Aggregate player stats across maps in the series
    const agg = new Map<string, {
      steamid: string
      name: string
      teamCounts: Map<string, number>
      kills: number
      assists: number
      deaths: number
      adrSum: number
      mapsPlayed: number
    }>()

    for (const sMap of s.maps) {
      const full = maps.find(x => x.id === sMap.id)
      if (!full) continue
      for (const p of full.players) {
        const cur = agg.get(p.steamid) || {
          steamid: p.steamid,
          name: p.name,
          teamCounts: new Map<string, number>(),
          kills: 0,
          assists: 0,
          deaths: 0,
          adrSum: 0,
          mapsPlayed: 0,
        }
        cur.name = p.name || cur.name
        cur.kills += p.kills
        cur.assists += p.assists
        cur.deaths += p.deaths
        cur.adrSum += p.adr
        cur.mapsPlayed += 1
        cur.teamCounts.set(p.team, (cur.teamCounts.get(p.team) || 0) + 1)
        agg.set(p.steamid, cur)
      }
    }

    let best: any = null
    const players = Array.from(agg.values()).map(p => {
      const adrAvg = p.mapsPlayed > 0 ? p.adrSum / p.mapsPlayed : 0
      const score = scoreLine(p.kills, p.assists, p.deaths, adrAvg)
      const team = Array.from(p.teamCounts.entries()).sort((a, b) => b[1] - a[1])[0]?.[0] || "unknown"
      const player = {
        steamid: p.steamid,
        name: p.name,
        team,
        kills: p.kills,
        assists: p.assists,
        deaths: p.deaths,
        adr_avg: adrAvg,
        maps_played: p.mapsPlayed,
        score,
      }
      if (
        !best ||
        player.score > best.score ||
        (player.score === best.score && (player.kills > best.kills ||
          (player.kills === best.kills && (player.adr_avg > best.adr_avg ||
            (player.adr_avg === best.adr_avg && (player.assists > best.assists ||
              (player.assists === best.assists && player.deaths < best.deaths)))))))
      ) {
        best = player
      }
      return player
    }).sort((a, b) => b.score - a.score)

    const enriched = {
      id: makeSeriesId(s.teams, s.started_at),
      teams: [
        { name: team0.name, id: team0.id, score: score0, rounds_for: rounds0, rounds_against: rounds1, rounds_diff: rounds0 - rounds1 },
        { name: team1.name, id: team1.id, score: score1, rounds_for: rounds1, rounds_against: rounds0, rounds_diff: rounds1 - rounds0 },
      ],
      started_at: s.started_at,
      ended_at: s.ended_at,
      finished: s.finished,
      winner: s.winner,
      maps: s.maps,
      mvp: best,
      players,
    }

    res.json(enriched)
  } catch (err) {
    console.error("Error fetching series by id:", err)
    res.status(500).json({ error: "Failed to fetch series by id" })
  }
})

export default router
