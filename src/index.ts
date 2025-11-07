
import http from "http";
import gsiRouter from "./routes/gsiRoute";
import statsRouter from "./routes/statsRoute";
import cors from "cors"
import path from "path";
import express, { Request, Response } from "express"


const app = express();
const PORT = 1212;

//kill(PORT).catch(() => {})

app.use(express.json())

app.use(cors({
  origin: "*", // Permite apenas o teu frontend
  methods: ["GET", "POST", "PUT", "DELETE"],
  credentials: true
}));

app.use((_req, res, next) => {
  res.setHeader(
    "Content-Security-Policy",
    "default-src 'self'; connect-src 'self' http://localhost:1212 ws://localhost:1212; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:"
  );
  next();
});

// Routes
app.use("/gsi", gsiRouter);
app.use("/stats", statsRouter);

const clientDir = path.join(__dirname, "../client")
app.use(express.static(clientDir))

// SPA fallback: serve index.html for non-API GET routes (e.g., /maps/123)
// Use middleware form to avoid path-to-regexp pattern issues in Express v5
app.use((req: Request, res: Response, next) => {
  if (req.method !== "GET") return next()
  if (req.path.startsWith("/stats") || req.path.startsWith("/gsi")) return next()
  // If the static middleware already served a file, this won't run.
  res.sendFile(path.join(clientDir, "index.html"))
})


const server = http.createServer(app);




server.listen(PORT, () => {
	console.log(`🚀 Stats listening on port ${PORT}`);
});

