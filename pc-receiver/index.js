/**
 * Heart Rate Receiver - PC Application
 * 
 * This NodeJS application:
 * 1. Runs a WebSocket SERVER that receives heart rate from Tizen watch
 * 2. Serves an HTTP endpoint for OBS Browser Source
 * 
 * Usage:
 *   node index.js
 * 
 * The watch connects TO this server at ws://PC_IP:9001/watch
 */

const WebSocket = require('ws');
const express = require('express');
const path = require('path');
const http = require('http');
const os = require('os');

// ============================================
// CONFIGURATION
// ============================================

// Express server port (for OBS and watch connection)
const HTTP_PORT = 9001;

// ============================================
// STATE
// ============================================

let latestBpm = '--';  // Latest heart rate value
let watchConnected = false;
let watchSocket = null;

// ============================================
// GET LOCAL IP ADDRESS
// ============================================

function getLocalIpAddress() {
    const interfaces = os.networkInterfaces();
    for (const name of Object.keys(interfaces)) {
        for (const iface of interfaces[name]) {
            if (iface.family === 'IPv4' && !iface.internal) {
                return iface.address;
            }
        }
    }
    return '127.0.0.1';
}

const LOCAL_IP = getLocalIpAddress();

// ============================================
// EXPRESS HTTP SERVER
// ============================================

const app = express();
const server = http.createServer(app);

// Serve static files from 'public' directory
app.use(express.static(path.join(__dirname, 'public')));

/**
 * GET /data - Returns latest BPM as plain text
 * Used by OBS overlay to fetch heart rate
 */
app.get('/data', (req, res) => {
    res.type('text/plain');
    res.send(String(latestBpm));
});

/**
 * GET /json - Returns latest BPM as JSON
 * Alternative endpoint for JSON consumers
 */
app.get('/json', (req, res) => {
    res.json({
        bpm: latestBpm,
        connected: watchConnected,
        timestamp: Date.now()
    });
});

/**
 * GET /status - Returns connection status
 */
app.get('/status', (req, res) => {
    res.json({
        serverIp: LOCAL_IP,
        serverPort: HTTP_PORT,
        watchConnected: watchConnected,
        lastBpm: latestBpm
    });
});

/**
 * GET /overlay - Serves the OBS overlay HTML
 */
app.get('/overlay', (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'overlay.html'));
});

// ============================================
// WEBSOCKET SERVER
// ============================================

const wss = new WebSocket.Server({ server: server, path: '/watch' });

wss.on('connection', (ws, req) => {
    const clientIp = req.socket.remoteAddress;
    console.log(`[WS] ✓ Watch connected from ${clientIp}`);
    
    watchConnected = true;
    watchSocket = ws;
    
    ws.on('message', (data) => {
        try {
            const message = JSON.parse(data.toString());
            if (message.bpm !== undefined) {
                latestBpm = message.bpm;
            }
        } catch (e) {
            console.error('[WS] Failed to parse message:', e.message);
        }
    });
    
    ws.on('close', (code, reason) => {
        console.log(`[WS] Watch disconnected (code: ${code})`);
        watchConnected = false;
        watchSocket = null;
        latestBpm = '--';
    });
    
    ws.on('error', (error) => {
        console.error(`[WS] Error: ${error.message}`);
        watchConnected = false;
    });
});

// ============================================
// START SERVER
// ============================================

server.listen(HTTP_PORT, '0.0.0.0', () => {
    console.log('');
    console.log('========================================');
    console.log('  Heart Rate Receiver for OBS');
    console.log('  (Tizen Watch Edition)');
    console.log('========================================');
    console.log('');
    console.log(`  Server IP:   ${LOCAL_IP}`);
    console.log(`  Server Port: ${HTTP_PORT}`);
    console.log('');
    console.log('  ► On your WATCH, enter:');
    console.log(`    ${LOCAL_IP}:${HTTP_PORT}`);
    console.log('');
    console.log('  Endpoints:');
    console.log(`    http://localhost:${HTTP_PORT}/overlay  → OBS Browser Source`);
    console.log(`    http://localhost:${HTTP_PORT}/data     → Plain text BPM`);
    console.log(`    http://localhost:${HTTP_PORT}/json     → JSON BPM`);
    console.log(`    http://localhost:${HTTP_PORT}/status   → Connection status`);
    console.log('');
    console.log('  Watch connects to:');
    console.log(`    ws://${LOCAL_IP}:${HTTP_PORT}/watch`);
    console.log('');
    console.log('========================================');
    console.log('');
    console.log('[SERVER] Waiting for watch connection...');
});

// ============================================
// GRACEFUL SHUTDOWN
// ============================================

process.on('SIGINT', () => {
    console.log('\n[SYS] Shutting down...');
    
    if (watchSocket) {
        watchSocket.close();
    }
    
    wss.close();
    server.close();
    
    process.exit(0);
});
