let peer;
let localStream;
let myName = "";
let roomPin = "";
let isMicOn = true;
let isCamOn = true;
let currentFacingMode = "user"; 

const videoElements = {}; 
const connectedPeers = []; 
const dataConns = {}; 
const activeCalls = {}; 

const loginScreen = document.getElementById('login-screen');
const callScreen = document.getElementById('call-screen');
const statusDisplay = document.getElementById('statusDisplay');
const videoGrid = document.getElementById('video-grid');
const micBtn = document.getElementById('micBtn');
const camBtn = document.getElementById('camBtn');

async function startCamera() {
    try {
        const stream = await navigator.mediaDevices.getUserMedia({ 
            video: { facingMode: currentFacingMode }, 
            audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } 
        });
        localStream = stream;
        statusDisplay.innerText = "Camera & Mic Ready. Enter Name & PIN.";
        statusDisplay.style.color = "#aaa";
    } catch (err) {
        statusDisplay.innerHTML = `<span style="color:#ff3b30;">Camera Blocked! Please allow permission.</span>`;
    }
}
startCamera();

function addVideoStream(stream, peerId, name, isLocal = false) {
    if (videoElements[peerId]) return; 

    const wrapper = document.createElement('div');
    wrapper.className = 'video-wrapper';
    wrapper.id = 'wrapper-' + peerId;

    const video = document.createElement('video');
    video.srcObject = stream;
    video.autoplay = true;
    video.playsInline = true;
    
    if (isLocal) {
        video.muted = true; 
        if (currentFacingMode === "user") video.style.transform = 'scaleX(-1)';
    }

    const nameTag = document.createElement('div');
    nameTag.className = 'name-tag';
    nameTag.innerText = name;

    const statusBadge = document.createElement('div');
    statusBadge.className = 'status-badge';
    statusBadge.innerText = "🔇 Muted";

    wrapper.appendChild(video);
    wrapper.appendChild(nameTag);
    wrapper.appendChild(statusBadge);
    videoGrid.appendChild(wrapper);

    videoElements[peerId] = wrapper;
}

function removeVideoStream(peerId) {
    if (videoElements[peerId]) {
        videoElements[peerId].remove();
        delete videoElements[peerId];
        delete dataConns[peerId];
        delete activeCalls[peerId];
    }
}

function handleData(data, peerId) {
    if (data.type === 'status') {
        const wrapper = document.getElementById('wrapper-' + peerId);
        if (wrapper) {
            const badge = wrapper.querySelector('.status-badge');
            if (!data.mic || !data.cam) {
                badge.style.display = 'block';
                badge.innerText = (!data.mic ? "🔇 Muted " : "") + (!data.cam ? "🚫 Cam Off" : "");
            } else {
                badge.style.display = 'none';
            }
        }
    }
}

function broadcastStatus() {
    const statusData = { type: 'status', mic: isMicOn, cam: isCamOn };
    for (let id in dataConns) {
        if (dataConns[id] && dataConns[id].open) dataConns[id].send(statusData);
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
    peer = new Peer(hostId, { config: {'iceServers': [{ url: 'stun:stun.l.google.com:19302' }]} });

    peer.on('open', (id) => {
        switchToCallScreen();
        addVideoStream(localStream, 'local', myName + " (You)", true);
    });

    peer.on('error', (err) => {
        if (err.type === 'unavailable-id') joinAsGuest(hostId);
    });

    peer.on('connection', (conn) => {
        dataConns[conn.peer] = conn;
        conn.on('data', (data) => {
            if (data.type === 'join-request') {
                if (connectedPeers.length >= 4) return; 
                conn.send({ type: 'peer-list', peers: connectedPeers });
                connectedPeers.push(conn.peer);
            } else {
                handleData(data, conn.peer);
            }
        });
    });
    peer.on('call', handleIncomingCall);
};

function joinAsGuest(hostId) {
    peer = new Peer({ config: {'iceServers': [{ url: 'stun:stun.l.google.com:19302' }]} });

    peer.on('open', (id) => {
        switchToCallScreen();
        addVideoStream(localStream, 'local', myName + " (You)", true);

        const hostConn = peer.connect(hostId);
        hostConn.on('open', () => {
            dataConns[hostId] = hostConn;
            hostConn.send({ type: 'join-request' });
        });

        hostConn.on('data', (data) => {
            if (data.type === 'peer-list') data.peers.forEach(peerId => connectToPeer(peerId));
            else handleData(data, hostId);
        });

        connectToPeer(hostId);
    });
    peer.on('call', handleIncomingCall);
}

function connectToPeer(peerId) {
    const conn = peer.connect(peerId);
    conn.on('open', () => { dataConns[peerId] = conn; });
    conn.on('data', (data) => handleData(data, peerId));

    const call = peer.call(peerId, localStream, { metadata: { callerName: myName } });
    activeCalls[peerId] = call;
    call.on('stream', (remoteStream) => addVideoStream(remoteStream, peerId, "Partner"));
    call.on('close', () => removeVideoStream(peerId));
}

function handleIncomingCall(call) {
    const callerName = call.metadata ? call.metadata.callerName : "Partner";
    activeCalls[call.peer] = call;
    call.answer(localStream); 
    call.on('stream', (remoteStream) => addVideoStream(remoteStream, call.peer, callerName));
    call.on('close', () => removeVideoStream(call.peer));
}

function switchToCallScreen() {
    loginScreen.style.display = "none";
    callScreen.style.display = "block";
}

window.flipCamera = async function() {
    if (!localStream) return;
    currentFacingMode = currentFacingMode === "user" ? "environment" : "user";
    const oldVideoTrack = localStream.getVideoTracks()[0];

    try {
        const newStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: currentFacingMode } });
        const newVideoTrack = newStream.getVideoTracks()[0];
        
        localStream.removeTrack(oldVideoTrack);
        localStream.addTrack(newVideoTrack);
        oldVideoTrack.stop();

        const localVideoElement = document.getElementById('wrapper-local').querySelector('video');
        localVideoElement.style.transform = currentFacingMode === "environment" ? 'none' : 'scaleX(-1)';

        if (!isCamOn) newVideoTrack.enabled = false;

        for (let peerId in activeCalls) {
            const call = activeCalls[peerId];
            const sender = call.peerConnection.getSenders().find(s => s.track && s.track.kind === 'video');
            if (sender) sender.replaceTrack(newVideoTrack);
        }
    } catch (err) {
        alert("ক্যামেরা ঘোরাতে সমস্যা হচ্ছে।");
        currentFacingMode = currentFacingMode === "user" ? "environment" : "user"; 
    }
};

window.toggleMic = function() {
    if (localStream && localStream.getAudioTracks().length > 0) {
        isMicOn = !isMicOn;
        localStream.getAudioTracks()[0].enabled = isMicOn; 
        micBtn.innerText = isMicOn ? "🎤 Mute" : "🔇 Unmute";
        isMicOn ? micBtn.classList.remove('off') : micBtn.classList.add('off');
        broadcastStatus();
    }
};

window.toggleCamera = function() {
    if (localStream && localStream.getVideoTracks().length > 0) {
        isCamOn = !isCamOn;
        localStream.getVideoTracks()[0].enabled = isCamOn; 
        camBtn.innerText = isCamOn ? "📷 Cam Off" : "📸 Cam On";
        isCamOn ? camBtn.classList.remove('off') : camBtn.classList.add('off');
        broadcastStatus();
    }
};

window.endCall = function() {
    if (peer) peer.destroy();
    if (localStream) localStream.getTracks().forEach(track => track.stop());
    window.location.reload(); 
};
