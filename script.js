let peer;
let localStream;
let myName = "";
let roomPin = "";
let isMicOn = true;
let isCamOn = true;

const videoElements = {}; // ভিডিও ফ্রেম ট্র্যাকিং
const connectedPeers = []; // গ্রুপে থাকা অন্য মেম্বারদের আইডি

const loginScreen = document.getElementById('login-screen');
const callScreen = document.getElementById('call-screen');
const statusDisplay = document.getElementById('statusDisplay');
const videoGrid = document.getElementById('video-grid');
const micBtn = document.getElementById('micBtn');
const camBtn = document.getElementById('camBtn');

if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
    navigator.mediaDevices.getUserMedia({ 
        video: { facingMode: "user" }, 
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } 
    }).then(stream => {
        localStream = stream;
        statusDisplay.innerText = "Camera & Mic Ready. Enter Name & PIN.";
    }).catch(err => {
        statusDisplay.innerHTML = `<span style="color:#ff3b30;">Camera Blocked! Please allow permission.</span>`;
    });
} else {
    statusDisplay.innerHTML = `<span style="color:#ff3b30; font-weight:bold;">HTTPS Required!</span>`;
}

// স্ক্রিনে ভিডিও যুক্ত করার ফাংশন
function addVideoStream(stream, peerId, name, isLocal = false) {
    if (videoElements[peerId]) return; // আগে থেকে থাকলে অ্যাড করবে না

    const wrapper = document.createElement('div');
    wrapper.className = 'video-wrapper';
    wrapper.id = 'wrapper-' + peerId;

    const video = document.createElement('video');
    video.srcObject = stream;
    video.autoplay = true;
    video.playsInline = true;
    
    if (isLocal) {
        video.muted = true; // নিজের সাউন্ড মিউট
        video.style.transform = 'scaleX(-1)';
    }

    const nameTag = document.createElement('div');
    nameTag.className = 'name-tag';
    nameTag.innerText = name;

    wrapper.appendChild(video);
    wrapper.appendChild(nameTag);
    videoGrid.appendChild(wrapper);

    videoElements[peerId] = wrapper;
}

// স্ক্রিন থেকে ভিডিও সরানোর ফাংশন (কেউ কল কাটলে)
function removeVideoStream(peerId) {
    if (videoElements[peerId]) {
        videoElements[peerId].remove();
        delete videoElements[peerId];
    }
}

window.joinRoom = function() {
    myName = document.getElementById('myName').value.trim() || "Anonymous";
    roomPin = document.getElementById('roomPin').value.trim();

    if (roomPin.length !== 5 || !localStream) {
        alert("Please enter a 5-digit PIN and allow Camera.");
        return;
    }

    statusDisplay.innerText = "Connecting to Group...";
    statusDisplay.style.color = "#00FF66";
    
    const hostId = 'group-room-' + roomPin; 

    // প্রথমে নিজে Host হওয়ার চেষ্টা
    peer = new Peer(hostId, { config: {'iceServers': [{ url: 'stun:stun.l.google.com:19302' }]} });

    peer.on('open', (id) => {
        switchToCallScreen();
        addVideoStream(localStream, 'local', myName + " (You)", true);
    });

    peer.on('error', (err) => {
        if (err.type === 'unavailable-id') {
            // কেউ আগে থেকেই Host আছে, তাই Guest হিসেবে জয়েন
            joinAsGuest(hostId);
        }
    });

    // Host হিসেবে কল ও ডেটা রিসিভ করা
    peer.on('connection', (conn) => {
        conn.on('data', (data) => {
            if (data.type === 'join-request') {
                if (connectedPeers.length >= 4) return; // ৫ জনের বেশি হলে ব্লক (নিজে + ৪ জন)
                // নতুন মেম্বারকে বাকি সবার আইডি পাঠিয়ে দেওয়া
                conn.send({ type: 'peer-list', peers: connectedPeers });
                connectedPeers.push(conn.peer);
            }
        });
    });

    peer.on('call', handleIncomingCall);
};

// Guest হিসেবে জয়েন করার ফাংশন
function joinAsGuest(hostId) {
    peer = new Peer({ config: {'iceServers': [{ url: 'stun:stun.l.google.com:19302' }]} });

    peer.on('open', (id) => {
        switchToCallScreen();
        addVideoStream(localStream, 'local', myName + " (You)", true);

        // Host-এর কাছে ডেটা কানেকশন পাঠানো
        const hostConn = peer.connect(hostId);
        hostConn.on('open', () => {
            hostConn.send({ type: 'join-request' });
        });

        // Host-এর থেকে বাকি মেম্বারদের লিস্ট পাওয়া
        hostConn.on('data', (data) => {
            if (data.type === 'peer-list') {
                data.peers.forEach(peerId => connectToPeer(peerId));
            }
        });

        // Host-কে কল করা
        connectToPeer(hostId);
    });

    peer.on('call', handleIncomingCall);
}

// অন্য মেম্বারদের সাথে কানেক্ট করার ফাংশন
function connectToPeer(peerId) {
    const call = peer.call(peerId, localStream, { metadata: { callerName: myName } });
    call.on('stream', (remoteStream) => {
        addVideoStream(remoteStream, peerId, "Partner");
    });
    call.on('close', () => removeVideoStream(peerId));
}

// ইনকামিং কল রিসিভ করার ফাংশন
function handleIncomingCall(call) {
    const callerName = call.metadata ? call.metadata.callerName : "Partner";
    call.answer(localStream); 
    call.on('stream', (remoteStream) => {
        addVideoStream(remoteStream, call.peer, callerName);
    });
    call.on('close', () => removeVideoStream(call.peer));
}

function switchToCallScreen() {
    loginScreen.style.display = "none";
    callScreen.style.display = "block";
}

window.toggleMic = function() {
    if (localStream && localStream.getAudioTracks().length > 0) {
        isMicOn = !isMicOn;
        localStream.getAudioTracks()[0].enabled = isMicOn; 
        micBtn.innerText = isMicOn ? "🎤 Mute" : "🔇 Unmute";
        isMicOn ? micBtn.classList.remove('off') : micBtn.classList.add('off');
    }
};

window.toggleCamera = function() {
    if (localStream && localStream.getVideoTracks().length > 0) {
        isCamOn = !isCamOn;
        localStream.getVideoTracks()[0].enabled = isCamOn; 
        camBtn.innerText = isCamOn ? "📷 Cam Off" : "📸 Cam On";
        isCamOn ? camBtn.classList.remove('off') : camBtn.classList.add('off');
    }
};

window.endCall = function() {
    if (peer) peer.destroy();
    if (localStream) localStream.getTracks().forEach(track => track.stop());
    window.location.reload(); 
};
