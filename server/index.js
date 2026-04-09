/**
 * Local SQLite API for Install Base Dashboard.
 * Run: npm run server (or npm run dev for API + Vite together).
 */
import express from "express"
import multer from "multer"
import Database from "better-sqlite3"
import fs from "fs"
import path from "path"
import { randomUUID } from "node:crypto"
import { fileURLToPath } from "url"

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const root = path.join(__dirname, "..")
const dataDir = path.join(root, "data")
fs.mkdirSync(dataDir, { recursive: true })

const dbPath = process.env.INSTALL_BASE_DB_PATH || path.join(dataDir, "install-base.db")
const db = new Database(dbPath)

db.pragma("journal_mode = WAL")
db.pragma("foreign_keys = ON")

db.exec(`
  CREATE TABLE IF NOT EXISTS install_base_teams (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    created_by TEXT NOT NULL DEFAULT 'local',
    created_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS install_base_files (
    id TEXT PRIMARY KEY,
    team_id TEXT NOT NULL,
    uploaded_by TEXT,
    customer_name TEXT NOT NULL,
    original_filename TEXT NOT NULL,
    storage_bucket TEXT NOT NULL,
    storage_path TEXT NOT NULL,
    source_sheet_name TEXT,
    file_extension TEXT,
    file_size_bytes INTEGER,
    parse_status TEXT NOT NULL,
    parse_error TEXT,
    raw_row_count INTEGER DEFAULT 0,
    parsed_row_count INTEGER DEFAULT 0,
    uploaded_at TEXT NOT NULL,
    last_processed_at TEXT,
    FOREIGN KEY (team_id) REFERENCES install_base_teams(id) ON DELETE CASCADE
  );
  CREATE TABLE IF NOT EXISTS install_base_file_blobs (
    file_id TEXT PRIMARY KEY,
    data BLOB NOT NULL,
    FOREIGN KEY (file_id) REFERENCES install_base_files(id) ON DELETE CASCADE
  );
  CREATE TABLE IF NOT EXISTS install_base_rows (
    id TEXT PRIMARY KEY,
    install_base_file_id TEXT NOT NULL,
    team_id TEXT NOT NULL,
    customer_name TEXT NOT NULL,
    product_id TEXT NOT NULL,
    description TEXT,
    business_entity TEXT,
    covered_line_status TEXT,
    total_quantity REAL,
    last_date_of_support TEXT,
    support_status TEXT,
    source_sheet_name TEXT,
    FOREIGN KEY (install_base_file_id) REFERENCES install_base_files(id) ON DELETE CASCADE
  );
  CREATE INDEX IF NOT EXISTS idx_files_team ON install_base_files(team_id);
  CREATE INDEX IF NOT EXISTS idx_rows_file ON install_base_rows(install_base_file_id);
`)

const app = express()
app.use(express.json({ limit: "50mb" }))
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 100 * 1024 * 1024 },
})

const PORT = Number(process.env.INSTALL_BASE_API_PORT || 3847)

app.get("/api/health", (_req, res) => {
  res.json({ ok: true, db: path.basename(dbPath) })
})

app.get("/api/teams", (_req, res) => {
  const rows = db.prepare("SELECT * FROM install_base_teams ORDER BY created_at DESC").all()
  res.json(rows)
})

app.post("/api/teams", (req, res) => {
  const name = String(req.body?.name ?? "").trim()
  if (!name) {
    res.status(400).json({ error: "name required" })
    return
  }
  const id = randomUUID()
  const created_at = new Date().toISOString()
  db.prepare(
    "INSERT INTO install_base_teams (id, name, created_by, created_at) VALUES (?, ?, ?, ?)"
  ).run(id, name, "local", created_at)
  res.json({ id, name, created_by: "local", created_at })
})

app.get("/api/teams/:teamId/files", (req, res) => {
  const rows = db
    .prepare(
      "SELECT * FROM install_base_files WHERE team_id = ? ORDER BY uploaded_at DESC"
    )
    .all(req.params.teamId)
  res.json(rows)
})

app.post("/api/teams/:teamId/files", upload.single("file"), (req, res) => {
  const teamId = req.params.teamId
  const buf = req.file?.buffer
  const originalName = req.file?.originalname
  if (!buf || !originalName) {
    res.status(400).json({ error: "file required (multipart field: file)" })
    return
  }
  const team = db.prepare("SELECT id FROM install_base_teams WHERE id = ?").get(teamId)
  if (!team) {
    res.status(404).json({ error: "team not found" })
    return
  }

  const customerName = originalName.replace(/\.[^.]+$/, "")
  const fileExtension = originalName.split(".").pop()?.toLowerCase() ?? ""
  const id = randomUUID()
  const storagePath = `${teamId}/${id}/${originalName}`
  const uploaded_at = new Date().toISOString()

  const fileRow = {
    id,
    team_id: teamId,
    uploaded_by: null,
    customer_name: customerName,
    original_filename: originalName,
    storage_bucket: "sqlite",
    storage_path: storagePath,
    source_sheet_name: null,
    file_extension: fileExtension,
    file_size_bytes: buf.length,
    parse_status: "pending",
    parse_error: null,
    raw_row_count: 0,
    parsed_row_count: 0,
    uploaded_at,
    last_processed_at: null,
  }

  const insertFile = db.prepare(`
    INSERT INTO install_base_files (
      id, team_id, uploaded_by, customer_name, original_filename,
      storage_bucket, storage_path, source_sheet_name, file_extension,
      file_size_bytes, parse_status, parse_error, raw_row_count, parsed_row_count,
      uploaded_at, last_processed_at
    ) VALUES (
      @id, @team_id, @uploaded_by, @customer_name, @original_filename,
      @storage_bucket, @storage_path, @source_sheet_name, @file_extension,
      @file_size_bytes, @parse_status, @parse_error, @raw_row_count, @parsed_row_count,
      @uploaded_at, @last_processed_at
    )
  `)
  const insertBlob = db.prepare(
    "INSERT INTO install_base_file_blobs (file_id, data) VALUES (?, ?)"
  )

  const tx = db.transaction(() => {
    insertFile.run(fileRow)
    insertBlob.run(id, buf)
  })
  tx()

  res.json(fileRow)
})

app.patch("/api/files/:fileId", (req, res) => {
  const fileId = req.params.fileId
  const b = req.body || {}
  const allowed = [
    "parse_status",
    "parse_error",
    "last_processed_at",
    "source_sheet_name",
    "raw_row_count",
    "parsed_row_count",
  ]
  const parts = []
  const values = { id: fileId }
  for (const k of allowed) {
    if (Object.prototype.hasOwnProperty.call(b, k)) {
      parts.push(`${k} = @${k}`)
      values[k] = b[k]
    }
  }
  if (parts.length === 0) {
    res.status(400).json({ error: "no valid fields" })
    return
  }
  const sql = `UPDATE install_base_files SET ${parts.join(", ")} WHERE id = @id`
  const result = db.prepare(sql).run(values)
  if (result.changes === 0) {
    res.status(404).json({ error: "file not found" })
    return
  }
  const row = db.prepare("SELECT * FROM install_base_files WHERE id = ?").get(fileId)
  res.json(row)
})

app.delete("/api/files/:fileId", (req, res) => {
  const fileId = req.params.fileId
  const result = db.prepare("DELETE FROM install_base_files WHERE id = ?").run(fileId)
  if (result.changes === 0) {
    res.status(404).json({ error: "file not found" })
    return
  }
  res.json({ ok: true })
})

app.get("/api/files/:fileId/rows", (req, res) => {
  const rows = db
    .prepare(
      "SELECT * FROM install_base_rows WHERE install_base_file_id = ? ORDER BY product_id ASC"
    )
    .all(req.params.fileId)
  res.json(rows)
})

app.post("/api/files/:fileId/save-parsed", (req, res) => {
  const fileId = req.params.fileId
  const { teamId, workbook } = req.body || {}
  if (!teamId || !workbook) {
    res.status(400).json({ error: "teamId and workbook required" })
    return
  }
  const file = db.prepare("SELECT id FROM install_base_files WHERE id = ? AND team_id = ?").get(
    fileId,
    teamId
  )
  if (!file) {
    res.status(404).json({ error: "file not found" })
    return
  }

  const rows = workbook.ciscoReadyRows || []
  const customerName = workbook.customerName || ""

  const del = db.prepare("DELETE FROM install_base_rows WHERE install_base_file_id = ?")
  const ins = db.prepare(`
    INSERT INTO install_base_rows (
      id, install_base_file_id, team_id, customer_name, product_id, description,
      business_entity, covered_line_status, total_quantity, last_date_of_support,
      support_status, source_sheet_name
    ) VALUES (
      @id, @install_base_file_id, @team_id, @customer_name, @product_id, @description,
      @business_entity, @covered_line_status, @total_quantity, @last_date_of_support,
      @support_status, @source_sheet_name
    )
  `)

  const toDbDate = (value) => {
    if (!value) return null
    const parts = String(value).split("/")
    if (parts.length !== 3) return null
    const [month, day, year] = parts
    return `${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`
  }

  const tx = db.transaction(() => {
    del.run(fileId)
    for (const row of rows) {
      ins.run({
        id: randomUUID(),
        install_base_file_id: fileId,
        team_id: teamId,
        customer_name: customerName,
        product_id: row.productId,
        description: row.description,
        business_entity: row.businessEntity,
        covered_line_status: row.coverage,
        total_quantity: row.totalQuantity,
        last_date_of_support: toDbDate(row.lastDateOfSupport),
        support_status: row.supportStatus,
        source_sheet_name: "Powered by Cisco Ready",
      })
    }
    db.prepare(
      `UPDATE install_base_files SET
        parse_status = 'completed',
        parse_error = NULL,
        source_sheet_name = 'Powered by Cisco Ready',
        raw_row_count = ?,
        parsed_row_count = ?,
        last_processed_at = ?
      WHERE id = ?`
    ).run(
      workbook.rawCiscoReadyCount ?? 0,
      rows.length,
      new Date().toISOString(),
      fileId
    )
  })
  tx()

  res.json({ ok: true })
})

if (process.env.NODE_ENV === "production") {
  const dist = path.join(root, "dist")
  if (fs.existsSync(dist)) {
    app.use(express.static(dist))
    app.get("*", (req, res, next) => {
      if (req.path.startsWith("/api")) return next()
      res.sendFile(path.join(dist, "index.html"))
    })
  }
}

app.listen(PORT, () => {
  console.log(`Install Base API listening on http://127.0.0.1:${PORT}`)
  console.log(`SQLite database: ${dbPath}`)
})
