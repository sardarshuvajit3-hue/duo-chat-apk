DUO CHAT FOR TERMUX

1. Install Node.js (once):
     pkg update && pkg install nodejs

2. Put this folder on the phone, then:
     cd duo-chat-termux
     node server.js

3. The terminal prints two links.
   - Open the first one on your own phone.
   - Open the second one on the other phone (same Wi-Fi or your hotspot).

4. Both people enter their name and the same room code.

Different places (not the same Wi-Fi):
     pkg install cloudflared
     cloudflared tunnel --url http://localhost:3000
   Share the https link it prints.

Keep Termux open while chatting. Stop the server with Ctrl+C.
