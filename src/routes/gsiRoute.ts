import express, { Request, Response } from "express"
import { Player } from "../types"
import { CSGOGSI } from "csgogsi"
import { saveMap } from "../utils/files"

const router = express.Router()
const GSI = new CSGOGSI()

// store the latest GSI data in memory
let latestData: any = null

const SAVE_INTERVAL = 5000 // 5s
let saving = false

setInterval(async () => {
	if (saving) return // prevent overlapping writes
	saving = true

	try {
		if (!latestData) return

		const data = latestData
		const players: Player[] = []

		if (data.players) {
			for (const [steamid, playerData] of Object.entries<any>(data.players)) {
				players.push({
					name: playerData.name || "Unknown",
					team: playerData.team.name || "unknown",
					steamid: playerData.steamid,
					kills: playerData.stats?.kills || 0,
					assists: playerData.stats?.assists || 0,
					deaths: playerData.stats?.deaths || 0,
					adr: playerData.state?.adr || 0,
				})
			}
		}



		const mapData = {
			map: data.map?.name || "unknown",
			team_ct: {
				name: data.map?.team_ct?.name || "CT",
				score: data.map?.team_ct?.score || 0,
				id: data.map?.team_ct?.id || null,
			},

			team_t: {
				name: data.map?.team_t?.name || "T",
				score: data.map?.team_t?.score || 0,
				id: data.map?.team_t?.id || null,
			},
			players,
		}

		const savedMap = await saveMap(mapData)
		console.log(`💾 Auto-saved map ${mapData.map} under ID: ${savedMap.id}`)
	} catch (err) {
		console.error("❌ Error in periodic save:", err)
	} finally {
		saving = false
	}
}, SAVE_INTERVAL)

// POST /gsi
router.post("/", async (req: Request, res: Response) => {
	try {
		const data = GSI.digest(req.body)
		if (!data) return res.sendStatus(200)

		// update cache with latest data
		latestData = data

		res.status(200).send("Data received")
	} catch (err) {
		console.error("❌ Error handling GSI data:", err)
		res.status(500).json({ success: false, error: "Internal server error" })
	}
})

// Optional: GET /gsi/series to read all stored series
router.get("/series", async (_req, res) => {
	try {
		const fs = await import("fs-extra")
		const path = await import("path")

		const seriesDir = path.join(process.cwd(), "data", "series")
		const files = await fs.readdir(seriesDir)

		const seriesList = await Promise.all(
			files.map(async (file) => await fs.readJson(path.join(seriesDir, file)))
		)

		res.json(seriesList)
	} catch (err) {
		console.error("❌ Error reading series data:", err)
		res.status(500).json({ error: "Could not read series data" })
	}
})

export default router
