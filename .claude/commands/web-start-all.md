---
description: Nyalakan lagi dua scheduler launchd (scan terjadwal dan notifikasi), lalu jalankan /web-up
allowed-tools: Bash, Skill
---

Nyalakan kembali scheduler career-ops, lalu web. Balas dalam bahasa Indonesia, singkat.

1. Muat scheduler (abaikan error "already loaded" kalau sudah menyala):
   ```bash
   launchctl load ~/Library/LaunchAgents/io.career-ops.scheduled-scan.plist
   launchctl load ~/Library/LaunchAgents/io.career-ops.notify.plist
   launchctl list | grep career
   ```
   `scheduled-scan` dan `notify` harus muncul (`io.career-ops.web` dimuat oleh `/web-up` di langkah berikut).

2. Jalankan perintah `/web-up` dan ikuti langkah-langkahnya sampai web dites.

3. Laporkan status scheduler dan hasil `/web-up`.
