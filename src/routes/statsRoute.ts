import express from "express"
import teamRouter from "./stats/teamRoute"
import playerRouter from "./stats/playerRoute"
import seriesRouter from "./stats/seriesRoute"
import mapRouter from "./stats/mapRoute"
import catalogRouter from "./stats/catalogRoute"

const router = express.Router()

router.use(teamRouter)
router.use(playerRouter)
router.use(seriesRouter)
router.use(mapRouter)
router.use(catalogRouter)

export default router
