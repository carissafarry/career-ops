---
description: Jalankan web career-ops di localhost:3000 (cek dulu, build hanya kalau kode web berubah, lalu verifikasi)
allowed-tools: Bash, mcp__plugin_context-mode_context-mode__ctx_execute
---

Nyalakan web career-ops (build produksi, port 3000). Balas dalam bahasa Indonesia, singkat.

Aturan yang tidak boleh dilanggar (insiden 2026-11-21):
- Matikan proses lewat PORT, bukan lewat nama proses.
- Jangan restart sebelum `npm run build` selesai dengan exit 0.
- Jangan bilang "sudah jalan" sebelum halamannya benar-benar dites.
- `curl` diblokir hook di sesi ini. Cek halaman dengan Node `fetch` lewat tool `ctx_execute`.

Langkah:

1. Cek port dan PATH:
   ```bash
   export PATH="$(ls -d $HOME/.nvm/versions/node/*/bin | tail -1):$PATH"
   lsof -tiTCP:3000 -sTCP:LISTEN
   ```
   Kalau ada proses di port 3000 dan halaman `/`, `/pipeline`, `/analytics` di `http://localhost:3000` membalas 200, laporkan "sudah jalan" beserta pid dan jam mulainya (`ps -o lstart= -p <pid>`), lalu berhenti. Tidak perlu restart.

2. Tentukan apakah perlu build. Perlu bila `web/.next/BUILD_ID` tidak ada, atau ada file kode web yang lebih baru darinya:
   ```bash
   cd "$(git rev-parse --show-toplevel)/web"
   [ ! -f .next/BUILD_ID ] && echo "BUILD: tidak ada" || find src extensions next.config.mjs package.json -newer .next/BUILD_ID -type f 2>/dev/null | head -5
   ```
   Kalau ada keluaran, jalankan `npm run build` di background dengan keluaran ke file log, tulis `BUILD-EXIT=$?` di akhir log, dan tunggu sampai penanda itu muncul. Lanjut hanya kalau `BUILD-EXIT=0`. Kalau gagal, tampilkan 15 baris terakhir log dan berhenti.

3. Server dikelola launchd (`io.career-ops.web`). Jangan pakai `nohup`, karena server jadi anak proses sesi Claude dan ikut mati bersamanya. Kalau agent belum termuat tapi port 3000 terisi proses lain, matikan dulu lewat port.

4. Start atau restart server (host Tailscale dan PATH sudah ada di plist):
   ```bash
   if launchctl list io.career-ops.web >/dev/null 2>&1; then
     : > /tmp/career-ops-web.log
     launchctl kickstart -k gui/$(id -u)/io.career-ops.web
   else
     OLD=$(lsof -tiTCP:3000 -sTCP:LISTEN); [ -n "$OLD" ] && kill $OLD && sleep 3
     : > /tmp/career-ops-web.log
     launchctl load ~/Library/LaunchAgents/io.career-ops.web.plist
   fi
   sleep 8
   ```

5. Verifikasi sebelum melapor:
   - `grep -n -i "ready\|EADDRINUSE\|error" /tmp/career-ops-web.log` harus menampilkan "Ready", tanpa EADDRINUSE.
   - Proses di port 3000 harus baru dimulai (`ps -o lstart= -p $(lsof -tiTCP:3000 -sTCP:LISTEN)`).
   - Lewat `ctx_execute` (JavaScript, `fetch`, timeout 25 detik), tes `/`, `/pipeline`, `/analytics`, `/linkedin` di `localhost:3000` dan `100.88.229.111:3000`. Semuanya harus 200.

6. Laporkan: pid, jam mulai, hasil tiap halaman, dan apakah tadi perlu build. Kalau ada yang gagal, katakan apa adanya beserta kutipan log.

Catatan: launchd menyalakan server lagi kalau crash dan saat login ulang (juga setelah `/web-down`, karena unload tidak bertahan lewat login). Versi Node di plist ditulis tetap (v22.23.4); perbarui kalau Node diganti.
