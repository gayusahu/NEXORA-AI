# NEXORA AI

**Your Voice. Your Intelligence. Your Digital World.**

Full-stack AI Personal Operating System featuring a voice-controlled Personal Assistant, Universal Voice Control & App Launcher (Windows 10/11, macOS, Linux), NEXORA Play Zone (10 AI games), AI Study Tutor, Private AES-256-GCM Vault, OS Automation, and Live System Monitoring.

## Running in Google Antigravity (Local IDE)

1. **Install dependencies**
   ```bash
   npm install
   ```

2. **Configure environment variables**
   Copy `.env.example` to `.env` (or `.env.local`) and set your Gemini API key:
   ```env
   GEMINI_API_KEY=your_gemini_api_key_here
   PORT=3000
   APP_URL=http://localhost:3000
   ```

3. **Start the full-stack server**
   ```bash
   npm run dev
   ```
   Open **http://localhost:3000** in Chrome or Edge (Web Speech API works best in Chromium-based browsers on `localhost`).

   For automatic server restarts when editing `server.ts` or `server/*.ts`:
   ```bash
   npm run dev:watch
   ```

4. **Windows 10 / 11 Native Voice App Launcher**
   When running locally on Windows 10/11:
   - Open **Voice App Launcher** from the dashboard or three-dot menu.
   - Click **Authorize Launcher** to enable OS permissions.
   - Click **Rescan Apps** to index your installed Start Menu and system apps.
   - Speak or type commands in English, Hindi, or Hinglish (e.g., *"Open VS Code"*, *"Chrome kholo"*, *"Open Bluetooth settings"*, *"Open Task Manager"*, *"Volume badhao"*).

5. **Production Build & Type Check**
   ```bash
   npm run lint
   npm run build
   ```
