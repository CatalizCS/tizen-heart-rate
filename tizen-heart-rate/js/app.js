/**
 * Heart Rate Streamer - Tizen Web App
 * 
 * Reads heart rate from watch sensor and streams to PC via WebSocket.
 * For Samsung Galaxy Watch (Tizen OS)
 */

(function() {
    'use strict';

    // ============================================
    // CONFIGURATION
    // ============================================
    
    const RECONNECT_INTERVAL = 3000;  // ms
    const SEND_INTERVAL = 500;        // ms, chu kỳ gửi nhịp tim
    
    // ============================================
    // STATE
    // ============================================
    
    let websocket = null;
    let isConnected = false;
    let currentBpm = -1;
    let reconnectTimer = null;
    let serverAddress = '';
    let sendTimer = null;             // interval gửi dữ liệu
    
    // ============================================
    // DOM ELEMENTS
    // ============================================
    
    const bpmElement = document.getElementById('bpm');
    const heartElement = document.getElementById('heart');
    const statusDot = document.getElementById('status-dot');
    const statusText = document.getElementById('status-text');
    const serverIpInput = document.getElementById('server-ip');
    const connectBtn = document.getElementById('connect-btn');
    
    // ============================================
    // HEART RATE SENSOR
    // ============================================
    
    /**
     * Initialize heart rate monitoring using Tizen HumanActivityMonitor API
     */
    function initHeartRateSensor() {
        if (typeof tizen === 'undefined' || !tizen.humanactivitymonitor) {
            console.error('Tizen HumanActivityMonitor API not available');
            updateBpm('ERR');
            return false;
        }
        
        try {
            // Logic xin quyền dựa theo HeartRateToWeb: nếu từ chối thì thoát app
            const privileges = [
                'http://tizen.org/privilege/healthinfo',
                'http://tizen.org/privilege/power'
            ];

            let requestedCount = 0;

            function onPrivilegeSuccess() {
                requestedCount += 1;
                if (requestedCount === privileges.length) {
                    // Khi đã xin xong tất cả quyền thì bắt đầu đo
                    startHeartRateMonitoring();
                }
            }

            function onPrivilegeError(err) {
                console.error('Permission denied:', err);
                alert('Bạn phải cấp quyền Health & Power, nếu không app sẽ không hoạt động.');
                try {
                    tizen.application.getCurrentApplication().exit();
                } catch (ignore) {}
            }

            privileges.forEach(function (p) {
                tizen.ppm.requestPermission(p, onPrivilegeSuccess, onPrivilegeError);
            });
        } catch (e) {
            console.error('Unexpected error during permission request:', e);
            // Nếu PPM không khả dụng thì vẫn thử start trực tiếp
            startHeartRateMonitoring();
        }
        
        return true;
    }
    
    /**
     * Start heart rate monitoring
     * Thử nhiều mode sensor để tăng khả năng tương thích (HRM, HRM_LED_GREEN)
     */
    function startHeartRateMonitoring() {
        function tryStart(type, onFail) {
            try {
                console.log('Trying to start HRM type:', type);
                tizen.humanactivitymonitor.start(type, onHeartRateChange, function(error) {
                    console.error('Failed to start', type, ':', error);

                    // Nếu thật sự bị chặn quyền, báo rõ cho người dùng
                    if (error && (error.name === 'SecurityError' || error.name === 'NotAllowedError')) {
                        alert('Đồng hồ đang chặn quyền đo nhịp tim cho ứng dụng.\nHãy vào Cài đặt > Ứng dụng > HRStreamer > Quyền và bật quyền cảm biến / sức khỏe.');
                        updateStatus('No sensor permission', false);
                        updateBpm('ERR');
                        return;
                    }

                    if (typeof onFail === 'function') {
                        onFail(error);
                    } else {
                        updateBpm('ERR');
                    }
                });

                console.log('Heart rate monitoring started with type:', type);
            } catch (e) {
                console.error('Exception while starting', type, ':', e);
                if (typeof onFail === 'function') {
                    onFail(e);
                } else {
                    updateBpm('ERR');
                }
            }
        }

        // Chỉ start sensor khi đã kết nối để tiết kiệm pin
        if (!isConnected) {
            console.log('Skip starting HRM because not connected');
            return;
        }

        // Thử sensor mặc định trước
        tryStart('HRM', function () {
            // Nếu HRM không chạy được, thử thêm HRM_LED_GREEN (một số máy dùng tên này)
            tryStart('HRM_LED_GREEN', function () {
                updateStatus('Không khởi động được cảm biến HR', false);
                updateBpm('ERR');
            });
        });
    }
    
    /**
     * Stop heart rate monitoring
     */
    function stopHeartRateMonitoring() {
        try {
            if (typeof tizen !== 'undefined' && tizen.humanactivitymonitor) {
                tizen.humanactivitymonitor.stop('HRM');
            }
        } catch (e) {
            console.error('Error stopping heart rate monitor:', e);
        }
    }
    
    /**
     * Callback when heart rate changes
     */
    function onHeartRateChange(info) {
        console.log('HRM data:', info);

        if (info && info.heartRate && info.heartRate > 0) {
            currentBpm = Math.round(info.heartRate);
            updateBpm(currentBpm);

            // Adjust heart animation speed
            const duration = 60 / currentBpm;
            heartElement.style.animationDuration = duration + 's';
        } else {
            // No valid heart rate
            updateStatus('Chưa nhận được tín hiệu cảm biến', isConnected);
        }
    }
    
    // ============================================
    // WEBSOCKET CLIENT
    // ============================================

    /**
     * Send heart rate to PC via WebSocket as JSON
     */
    function sendHeartRate(bpm) {
        if (websocket && websocket.readyState === WebSocket.OPEN) {
            const data = JSON.stringify({ bpm: bpm });
            websocket.send(data);
        }
    }

    /**
     * Bắt đầu vòng lặp gửi nhịp tim định kỳ
     */
    function startSendLoop() {
        if (sendTimer) {
            clearInterval(sendTimer);
        }
        sendTimer = setInterval(function () {
            if (currentBpm > 0 && isConnected && websocket && websocket.readyState === WebSocket.OPEN) {
                sendHeartRate(currentBpm);
            }
        }, SEND_INTERVAL);
    }

    /**
     * Dừng vòng lặp gửi nhịp tim
     */
    function stopSendLoop() {
        if (sendTimer) {
            clearInterval(sendTimer);
            sendTimer = null;
        }
    }
    
    // ============================================
    // UI UPDATES
    // ============================================
    
    /**
     * Update BPM display
     */
    function updateBpm(value) {
        bpmElement.textContent = value;
    }
    
    /**
     * Update connection status
     */
    function updateStatus(text, connected) {
        statusText.textContent = text;
        
        if (connected) {
            statusDot.classList.add('connected');
            statusText.classList.add('connected');
        } else {
            statusDot.classList.remove('connected');
            statusText.classList.remove('connected');
        }
    }
    
    // ============================================
    // POWER MANAGEMENT
    // ============================================
    
    /**
     * Keep screen on/off
     */
    function keepScreenOn(on) {
        try {
            if (typeof tizen !== 'undefined' && tizen.power) {
                if (on) {
                    tizen.power.request('SCREEN', 'SCREEN_NORMAL');
                } else {
                    tizen.power.release('SCREEN');
                }
            }
        } catch (e) {
            console.error('Power management error:', e);
        }
    }
    
    // ============================================
    // EVENT HANDLERS
    // ============================================
    
    /**
     * Connect to PC WebSocket server
     */
    function connectToServer() {
        if (websocket) {
            websocket.close();
        }
        
        serverAddress = serverIpInput.value.trim();
        if (!serverAddress) {
            alert('Please enter server IP:PORT');
            return;
        }
        
        // Save to localStorage
        localStorage.setItem('serverAddress', serverAddress);
        
        const wsUrl = 'ws://' + serverAddress + '/watch';
        console.log('Connecting to:', wsUrl);
        updateStatus('Connecting...', false);
        
        try {
            websocket = new WebSocket(wsUrl);
            
            websocket.onopen = function() {
                console.log('WebSocket connected');
                isConnected = true;
                updateStatus('Connected', true);
                connectBtn.textContent = 'Disconnect';
                connectBtn.classList.add('connected');
                document.body.classList.add('streaming');
                
                // Clear reconnect timer
                if (reconnectTimer) {
                    clearTimeout(reconnectTimer);
                    reconnectTimer = null;
                }
                
                // Keep screen on
                keepScreenOn(true);

                // Start periodic send loop (500ms)
                startSendLoop();

                // Start HRM now that we are connected
                startHeartRateMonitoring();
                
                // Send initial heart rate
                if (currentBpm > 0) {
                    sendHeartRate(currentBpm);
                }
            };
            
            websocket.onclose = function(event) {
                console.log('WebSocket closed:', event.code);
                handleDisconnect();
            };
            
            websocket.onerror = function(error) {
                console.error('WebSocket error:', error);
                handleDisconnect();
            };
            
            websocket.onmessage = function(event) {
                // Server might send commands - handle if needed
                console.log('Received:', event.data);
            };
            
        } catch (e) {
            console.error('Failed to create WebSocket:', e);
            updateStatus('Connection failed', false);
        }
    }

    /**
     * Handle disconnect/reconnect
     */
    function handleDisconnect() {
        isConnected = false;
        websocket = null;
        stopSendLoop();
        updateStatus('Disconnected', false);
        connectBtn.textContent = 'Connect';
        connectBtn.classList.remove('connected');
        document.body.classList.remove('streaming');
        keepScreenOn(false);
        
        // Auto-reconnect if we had a server address
        if (serverAddress && !reconnectTimer) {
            updateStatus('Reconnecting...', false);
            reconnectTimer = setTimeout(function() {
                reconnectTimer = null;
                connectToServer();
            }, RECONNECT_INTERVAL);
        }
    }
    
    /**
     * Disconnect from server
     */
    function disconnectFromServer() {
        serverAddress = '';  // Clear to prevent auto-reconnect
        
        if (reconnectTimer) {
            clearTimeout(reconnectTimer);
            reconnectTimer = null;
        }
        
        if (websocket) {
            websocket.close();
            websocket = null;
        }
        
        isConnected = false;
        stopSendLoop();
        stopHeartRateMonitoring();
        updateStatus('Disconnected', false);
        connectBtn.textContent = 'Connect';
        connectBtn.classList.remove('connected');
        document.body.classList.remove('streaming');
        keepScreenOn(false);
    }

    /**
     * Connect/Disconnect button click
     */
    connectBtn.addEventListener('click', function() {
        if (isConnected) {
            disconnectFromServer();
        } else {
            connectToServer();
        }
    });
    
    /**
     * Handle back button (Tizen hardware key)
     */
    document.addEventListener('tizenhwkey', function(e) {
        if (e.keyName === 'back') {
            if (isConnected) {
                disconnectFromServer();
            } else {
                try {
                    tizen.application.getCurrentApplication().exit();
                } catch (ex) {
                    console.error('Error exiting app:', ex);
                }
            }
        }
    });
    
    /**
     * Handle visibility change (app pause/resume)
     */
    document.addEventListener('visibilitychange', function() {
        if (document.hidden) {
            console.log('App paused - stopping HRM to save battery');
            stopHeartRateMonitoring();
            stopSendLoop();
            keepScreenOn(false);
        } else {
            console.log('App resumed');
            if (isConnected) {
                startHeartRateMonitoring();
                startSendLoop();
                keepScreenOn(true);
            }
        }
    });
    
    // ============================================
    // INITIALIZATION
    // ============================================
    
    /**
     * Initialize the app
     */
    function init() {
        console.log('HR Streamer initializing...');
        
        // Load saved server address
        const savedAddress = localStorage.getItem('serverAddress');
        if (savedAddress) {
            serverIpInput.value = savedAddress;
        }
        
        // Initialize heart rate sensor
        updateStatus('Đang khởi động cảm biến...', false);
        initHeartRateSensor();
        
        console.log('HR Streamer ready');
    }
    
    // Start when DOM is ready
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
    
})();
