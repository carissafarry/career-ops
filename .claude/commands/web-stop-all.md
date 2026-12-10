---
description: Matikan semuanya sekaligus, web di port 3000 dan dua scheduler launchd (scan terjadwal dan notifikasi)
allowed-tools: Bash
---

Matikan web career-ops DAN kedua scheduler launchd. Balas dalam bahasa Indonesia, singkat.

Aturan: matikan web lewat PORT, bukan lewat nama proses.

1. Matikan web (lepas agent launchd dulu, kalau tidak dia hidup lagi):
   ```bash
   launchctl unload ~/Library/LaunchAgents/io.career-ops.web.plist
   OLD=$(lsof -tiTCP:3000 -sTCP:LISTEN); [ -n "$OLD" ] && kill $OLD
   for i in 1 2 3 4 5 6 7 8; do [ -z "$(lsof -tiTCP:3000 -sTCP:LISTEN)" ] && break; sleep 1; done
   ```

2. Matikan scheduler (abaikan error "Could not find specified service" kalau sudah terlepas):
   ```bash
   launchctl unload ~/Library/LaunchAgents/io.career-ops.scheduled-scan.plist
   launchctl unload ~/Library/LaunchAgents/io.career-ops.notify.plist
   ```

3. Verifikasi, lalu laporkan hasilnya apa adanya:
   ```bash
   lsof -tiTCP:3000 -sTCP:LISTEN; launchctl list | grep career
   ```
   Keduanya harus kosong (ketiga agent `io.career-ops.*` tidak boleh muncul). Kalau ada yang tersisa, sebutkan yang mana.

4. Ingatkan cara menyalakan lagi:
   - Web: `/web-up`.
   - Scheduler: `launchctl load ~/Library/LaunchAgents/io.career-ops.scheduled-scan.plist ~/Library/LaunchAgents/io.career-ops.notify.plist`, atau `/web-start-all`.
