# Heart Rate Streamer for Galaxy Watch → OBS

Stream real-time heart rate from your Samsung Galaxy Watch (Tizen) to OBS as a browser source overlay.

![Tizen](https://img.shields.io/badge/Watch-Tizen-blue) ![NodeJS](https://img.shields.io/badge/PC-NodeJS-green) ![OBS](https://img.shields.io/badge/Output-OBS-purple)

## Overview

```
┌─────────────────┐     WebSocket      ┌─────────────────┐     HTTP      ┌─────────────────┐
│  Galaxy Watch   │ ──────────────────►│   PC Receiver   │ ────────────►│       OBS       │
│  (Tizen App)    │  ws://PC:9001/watch│    (NodeJS)     │  :9001/overlay│ (Browser Source)│
└─────────────────┘                    └─────────────────┘              └─────────────────┘
        │                                      ▲
        └──────── Watch connects TO PC ────────┘
```

## Supported Watches

- Galaxy Watch (original)
- Galaxy Watch Active / Active 2
- Galaxy Watch 3
- Gear S3 / Gear Sport

**NOT supported:** Galaxy Watch 4/5/6 (these use WearOS, not Tizen)

## Project Structure

```
SSGalaxyWatchHeartRate/
├── tizen-heart-rate/           # Tizen Web App for Watch
│   ├── config.xml              # App configuration & permissions
│   ├── index.html              # Main UI
│   ├── css/
│   │   └── style.css           # Styling
│   ├── js/
│   │   └── app.js              # Heart rate & WebSocket logic
│   └── icon.png                # App icon (create 117x117px)
│
├── pc-receiver/                # NodeJS PC Application
│   ├── index.js                # WebSocket server & HTTP endpoints
│   ├── package.json
│   └── public/
│       └── overlay.html        # OBS Browser Source overlay
│
└── README.md
```

---

## Updates

### Recent Changes
- Improved error handling for permission requests in `app.js`.
- Enhanced UI scaling for better readability in `style.css`.
- Updated troubleshooting steps for permission issues.

---

## Part A: PC Receiver Setup (Do This First!)

The PC receiver must be running BEFORE the watch can connect.

### Step 1: Install Dependencies

```bash
cd pc-receiver
npm install
```

### Step 2: Start the Server

```bash
node index.js
```

You'll see output like:
```
========================================
  Heart Rate Receiver for OBS
  (Tizen Watch Edition)
========================================

  Server IP:   192.168.1.100
  Server Port: 9001

  ► On your WATCH, enter:
    192.168.1.100:9001

  Watch connects to:
    ws://192.168.1.100:9001/watch

========================================

[SERVER] Waiting for watch connection...
```

**Note the Server IP** - you'll enter this on your watch!

---

## Part B: Watch App Setup

### Prerequisites

- **Tizen Studio** installed ([Download](https://developer.tizen.org/development/tizen-studio/download))
- **Samsung Certificate** (for installing on real device)

### Step 1: Enable Developer Mode on Watch

1. On watch: **Settings** → **About watch** → **Software**
2. Tap **Software version** 5 times rapidly
3. You'll see "Developer mode turned on"

### Step 2: Enable Debugging

1. Go to **Settings** → **Developer options**
2. Enable **Debugging turned on**
3. Restart the watch when prompted

### Step 3: Connect Watch to PC

After restart, go back to **Developer options** and note the watch IP.

In Tizen Studio or terminal:
```bash
sdb connect <WATCH_IP>:26101

# Example:
sdb connect 192.168.1.128:26101
```

Verify connection:
```bash
sdb devices
```

### Step 4: Create App Icon

Create a 117x117 pixel PNG icon named `icon.png` in the `tizen-heart-rate` folder.
You can use any heart-themed icon.

### Step 5: Build and Install (Tizen Studio)

1. Open **Tizen Studio**
2. **File** → **Import** → **Tizen** → **Tizen Project**
3. Select the `tizen-heart-rate` folder
4. Right-click project → **Run As** → **Tizen Web Application**

### Step 5 Alternative: Command Line Install

```bash
cd tizen-heart-rate

# Build + package the app
tizen build-web
tizen package -t wgt -s <YOUR_CERTIFICATE_PROFILE> -- .buildResult

# List connected devices to get DEVICE_ID
sdb devices

# Install on watch (quote file name if it contains spaces)
tizen install -n "HR Streamer.wgt" -t <DEVICE_ID>
```

### Step 5B: Import Author + Samsung Distributor/Partner Certificate

If installation fails with parsing/signature errors, import your certificate profile and rebuild package.

1. Open **Tizen Studio** → **Tools** → **Certificate Manager**
2. Click **+** (or **Import**) to add an existing profile
3. For **Author Certificate**:
  - Select your `.p12` (author) file
  - Enter author password
4. For **Distributor Certificate**:
  - Select **Samsung** distributor certificate (for real Galaxy Watch)
  - If you have a Samsung partner/distributor `.p12`, import it and enter its password
5. Save profile (example: `galaxy_watch_profile`)
6. In project, set this profile as active, then rebuild and repackage

CLI example after importing profile:

```bash
cd tizen-heart-rate
tizen build-web
tizen package -t wgt -s galaxy_watch_profile -- .buildResult
tizen install -n "HR Streamer.wgt" -t <DEVICE_ID>
```

### Step 6: Using the Watch App

1. Open **HR Streamer** on your watch
2. Enter your PC's IP and port (e.g., `192.168.1.100:9001`)
3. Tap **Connect**
4. The app will start streaming heart rate to your PC!

---

## Part C: OBS Setup

### Add Browser Source

1. Open **OBS Studio**
2. In **Sources**, click **+** → **Browser**
3. Name it "Heart Rate" → **OK**
4. Enter URL: `http://localhost:9001/overlay`
5. Set Width: `400`, Height: `300`
6. Click **OK**

### Position and Customize

- Drag to desired position
- Background is transparent
- Edit `pc-receiver/public/overlay.html` to customize styling

---

## Troubleshooting

### Watch Issues

| Problem | Solution |
|---------|----------|
| Can't connect to PC | Make sure PC firewall allows port 9001 |
| "Disconnected" immediately | Check PC IP is correct, server is running |
| No heart rate | Wear watch snugly, wait for sensor to warm up |
| Permission denied | Reinstall app, accept health permission |

### PC Issues

| Problem | Solution |
|---------|----------|
| Port 9001 in use | Change `HTTP_PORT` in index.js |
| Watch not connecting | Ensure watch and PC on same WiFi network |
| Firewall blocking | Allow Node.js through Windows Firewall |

### SDB/Tizen Issues

| Problem | Solution |
|---------|----------|
| sdb not found | Add Tizen Studio tools to PATH |
| Connection refused | Enable debugging on watch, restart watch |
| Certificate error | Create Samsung certificate in Tizen Studio |
| Parsing error `-19` on install | Delete old `.wgt`, package from `.buildResult` only, then install the new file |

#### Fix for Parsing Error `-19`

This error commonly happens when packaging from the project root and accidentally including an old `.wgt` inside the new `.wgt`.

Use this clean flow:

```bash
cd tizen-heart-rate

# Remove old package artifacts in project root
del "*.wgt"

# Rebuild and package from build output only
tizen build-web
tizen package -t wgt -s <YOUR_CERTIFICATE_PROFILE> -- .buildResult

# Verify connected watch and install new package
sdb devices
tizen install -n "HR Streamer.wgt" -t <DEVICE_ID>
```

### Allow Through Windows Firewall

```powershell
# Run as Administrator
netsh advfirewall firewall add rule name="Node.js HR Receiver" dir=in action=allow protocol=TCP localport=9001
```

---

## API Endpoints

| Endpoint | Description |
|----------|-------------|
| `ws://PC_IP:9001/watch` | WebSocket - watch connects here |
| `http://localhost:9001/overlay` | OBS Browser Source |
| `http://localhost:9001/data` | Plain text BPM |
| `http://localhost:9001/json` | JSON response |
| `http://localhost:9001/status` | Connection status |

---

## How It Works

1. **PC Server** starts and waits for watch connection on port 9001
2. **Watch App** connects to PC via WebSocket
3. **Watch** reads heart rate using Tizen HumanActivityMonitor API
4. **Watch** sends `{"bpm": 72}` JSON to PC on each update
5. **PC** stores latest BPM in memory
6. **OBS** fetches from `/data` endpoint every 250ms
7. **Overlay** displays BPM with animated heart

---

## License

MIT License - Feel free to modify and use for your streams!
