// signaling.js
class SignalingService {
    constructor() {
        this.channel = null;
        this.serverUrl = 'wss://6f548b9c-24e6-41a2-b882-528d1ee7a8be-00-3os4720bscnzh.picard.replit.dev/';
        this.currentRegisteredPublicKey = null; // Key last sent to server
        this.isWebSocketConnected = false;
        this.reconnectTimer = null;

        // Callbacks
        this.onConnectionStateChange = null;
        this.onOfferReceived = null;
        this.onAnswerReceived = null;
        this.onIceCandidateReceived = null;
        this.onError = null;
    }

    // Helper to call callbacks safely
    _callCallback(callback, ...args) {
        if (typeof callback === 'function') {
            callback(...args);
        }
    }

    connect(myPublicKeyToRegister) {
        this.currentRegisteredPublicKey = myPublicKeyToRegister;

        // Case 1: WebSocket is already open.
        if (this.isWebSocketConnected) {
            console.log("SignalingService: WebSocket is open. Re-registering with new public key if different.");
            this._send({'type': 'register', 'publicKey': this.currentRegisteredPublicKey});
            this._callCallback(this.onConnectionStateChange, true); // Ensure UI reflects connected status
            return;
        }

        // Case 2: WebSocket is not open. Attempt to establish connection.
        console.log(`SignalingService: Attempting to connect to ${this.serverUrl}`);
        if (this.reconnectTimer) {
            clearTimeout(this.reconnectTimer);
            this.reconnectTimer = null;
        }

        try {
            this.channel = new WebSocket(this.serverUrl);

            this.channel.onopen = () => {
                console.log("SignalingService: WebSocket connection established.");
                this.isWebSocketConnected = true;
                this._callCallback(this.onConnectionStateChange, true);
                this._send({'type': 'register', 'publicKey': this.currentRegisteredPublicKey});
            };

            this.channel.onmessage = (event) => {
                try {
                    const data = JSON.parse(event.data);
                    this._handleMessage(data);
                } catch (e) {
                    console.error("SignalingService: Error parsing message:", e, event.data);
                    this._callCallback(this.onError, e.message || e.toString()); // More specific error
                }
            };

            this.channel.onclose = (event) => {
                console.log("SignalingService: WebSocket connection closed.", event.code, event.reason);
                this._handleDisconnect();
            };

            this.channel.onerror = (error) => {
                console.error('SignalingService: WebSocket Error:', error);
                this._handleDisconnect();
                this._callCallback(this.onError, error.message || error.toString()); // More specific error
            };
        } catch (e) {
            console.error('SignalingService: Connection Error:', e);
            this._handleDisconnect();
            this._callCallback(this.onError, e.message || e.toString()); // More specific error
        }
    }

    _handleDisconnect() {
        if (this.isWebSocketConnected) {
            this.isWebSocketConnected = false;
            this._callCallback(this.onConnectionStateChange, false);
        }

        if (this.reconnectTimer) {
            clearTimeout(this.reconnectTimer);
        }
        this.reconnectTimer = setTimeout(() => {
            console.log("SignalingService: Reconnecting to signaling server...");
            if (this.currentRegisteredPublicKey) {
                this.connect(this.currentRegisteredPublicKey);
            }
        }, 5000); // Try to reconnect every 5 seconds
    }

    _handleMessage(data) {
        const type = data.type;
        switch (type) {
            case 'offer':
                this._callCallback(this.onOfferReceived, data.offer, data.from);
                break;
            case 'answer':
                this._callCallback(this.onAnswerReceived, data.answer);
                break;
            case 'iceCandidate':
                this._callCallback(this.onIceCandidateReceived, data.candidate);
                break;
            case 'error':
                console.error("SignalingServer Error:", data.message, data.target);
                this._callCallback(this.onError, data.message);
                break;
            default:
                console.warn("SignalingService: Unknown message type:", type, data);
        }
    }

    _send(data) {
        if (this.channel && this.channel.readyState === WebSocket.OPEN) {
            try {
                this.channel.send(JSON.stringify(data));
            } catch (e) {
                console.error('SignalingService: Error sending data:', e, data);
                this._callCallback(this.onError, e.message || e.toString());
            }
        } else {
            console.warn('SignalingService: Cannot send data, WebSocket not connected or closed.', data);
            this._callCallback(this.onError, 'Signaling not connected or closed.');
        }
    }

    sendOffer(offer, targetKey) {
        this._send({
            'type': 'offer',
            'target': targetKey,
            'offer': offer // Now 'offer' is an RTCSessionDescription object, JSON.stringify will handle it.
        });
    }

    sendAnswer(answer, targetKey) {
        this._send({
            'type': 'answer',
            'target': targetKey,
            'answer': answer // Now 'answer' is an RTCSessionDescription object, JSON.stringify will handle it.
        });
    }

    sendIceCandidate(candidate, targetKey) {
        this._send({
            'type': 'iceCandidate',
            'target': targetKey,
            'candidate': candidate // Now 'candidate' is an RTCIceCandidate object, JSON.stringify will handle it.
        });
    }

    dispose() {
        if (this.reconnectTimer) {
            clearTimeout(this.reconnectTimer);
            this.reconnectTimer = null;
        }
        if (this.channel) {
            this.channel.close(1000, "Client disposing service"); // Explicit close with code and reason
            this.channel = null;
        }
        this.isWebSocketConnected = false;
        this.currentRegisteredPublicKey = null;
        console.log("SignalingService: Disposed.");
    }
}