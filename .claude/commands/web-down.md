---
description: Matikan web career-ops di port 3000 saja (scheduler launchd tetap jalan)
allowed-tools: Bash
---

Matikan web career-ops (port 3000). Balas dalam bahasa Indonesia, singkat.

Aturan: web dikelola launchd, jadi lepas agent `io.career-ops.web` dulu (kalau cuma di-kill, launchd menyalakannya lagi). Sisa proses dimatikan lewat PORT, bukan lewat nama proses. Jangan menyentuh dua scheduler.

1. Catat pid:
   ```bash
   lsof -tiTCP:3000 -sTCP:LISTEN
   ```
   Kalau kosong, laporkan "web sudah mati" dan berhenti.

2. Matikan dan tunggu port bebas:
   ```bash
   launchctl unload ~/Library/LaunchAgents/io.career-ops.web.plist
   OLD=$(lsof -tiTCP:3000 -sTCP:LISTEN); [ -n "$OLD" ] && kill $OLD
   for i in 1 2 3 4 5 6 7 8; do [ -z "$(lsof -tiTCP:3000 -sTCP:LISTEN)" ] && break; sleep 1; done
   lsof -tiTCP:3000 -sTCP:LISTEN
   ```
   Port harus kosong. Kalau masih terisi, tampilkan pid-nya dan tanya sebelum `kill -9`.

3. Laporkan: pid yang dimatikan dan bahwa port 3000 sudah kosong. Ingatkan bahwa dua scheduler (`io.career-ops.scheduled-scan` dan `io.career-ops.notify`) masih jalan; untuk mematikan semuanya pakai `/web-stop-all`. Nyalakan lagi dengan `/web-up`.
