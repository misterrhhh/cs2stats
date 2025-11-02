import express from "express";
import http from "http";
import gsiRouter from "./routes/gsiRoute";
import statsRouter from "./routes/statsRoute";
import kill from "kill-port"


const app = express();
const PORT = 1212;

//kill(PORT).catch(() => {})

app.use(express.json())

// Routes
app.use("/gsi", gsiRouter);
app.use("/stats", statsRouter);

const server = http.createServer(app);




server.listen(PORT, () => {
	console.log(`🚀 Stats listening on port ${PORT}`);
});
