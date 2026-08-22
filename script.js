let peer;
let localStream;
let dataConnection;
let myName = "";
let isMicOn = true;
let isCamOn = true;

const loginScreen = document.getElementById('login-screen');
const callScreen = document.getElementById('call-screen');
const statusDisplay = document.getElementById('statusDisplay');
const remoteNameTag = document.getElementById('remoteNameTag');
const localNameTag = document.getElementById('localNameTag');
const micBtn = document.getElementById('micBtn');
const camBtn = document.getElementById('camBtn');

// সিগন্যাল রিসিভ করার লজিক
function handleIncomingData(data) {
    if (data.action === 'mute') {
        document.getElementById('muteIndicator').style.display = data.status ? 'block' : 'none';
    }
    if (data.action === 'cam') {
        document.getElementById('camIndicator').style.display = data.status ? 'block' : 'none';
    }
}

// পেজ লোড হলে ক্যামেরা স্টার্ট করা
if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
    navigator.mediaDevices.getUserMedia({ 
        video: { facingMode: "user" }, 
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } 
    })
    .then(stream => {
        localStream = stream;
        document.getElementById('localVideo').srcObject = stream;
        statusDisplay.innerText = "Camera & Mic Ready. Enter Name & PIN.";
        statusDisplay.style.color = "#aaa";
    })
    .catch(err => {
        statusDisplay.innerHTML = `<span style="color:#ff3b30;">Camera Blocked! Please allow permission.</span>`;
    });
} else {
    statusDisplay.innerHTML = `<span style="color:#ff3b30; font-weight:bold;">HTTPS Required!</span>`;
}

// রুম জয়েন ফাংশন
window.joinRoom = function() {
    myName = document.getElementById('myName').value.trim() || "Anonymous";
    const roomPin = document.getElementById('roomPin').value.trim();

    if (roomPin.length !== 5) {
        alert("Please enter exactly a 5-digit PIN!");
        return;
    }
    if (!localStream) {
        alert("ক্যামেরা এখনো চালু হয়নি! দয়া করে পারমিশন দিন।");
        return;
    }

    statusDisplay.innerText = "Connecting to Server...";
    statusDisplay.style.color = "#00FF66";
    
    const roomId = 'secret-room-' + roomPin; 

    peer = new Peer(roomId, {
        config: {'iceServers': [{ url: 'stun:stun.l.google.com:19302' }]}
    });

    peer.on('open', (id) => {
        switchToCallScreen();
        remoteNameTag.innerText = "Waiting for partner...";
    });

    peer.on('connection', (conn) => {
        dataConnection = conn;
        conn.on('data', handleIncomingData);
    });

    peer.on('error', (err) => {
        if (err.type === 'unavailable-id') {
            statusDisplay.innerText = "Room found! Joining now...";
            connectToExistingRoom(roomId);
        } else {
            alert("সার্ভারে কানেক্ট হতে সমস্যা হচ্ছে।");
        }
    });

    peer.on('call', (call) => {
        const callerName = call.metadata ? call.metadata.callerName : "Partner";
        call.answer(localStream); 
        
        remoteNameTag.innerText = callerName + " joined";
        call.on('stream', (remoteStream) => {
            document.getElementById('remoteVideo').srcObject = remoteStream;
        });
    });
};

function connectToExistingRoom(hostRoomId) {
    peer = new Peer({
        config: {'iceServers': [{ url: 'stun:stun.l.google.com:19302' }]}
    });

    peer.on('open', () => {
        switchToCallScreen();
        remoteNameTag.innerText = "Ringing...";

        dataConnection = peer.connect(hostRoomId);
        dataConnection.on('open', () => {
            dataConnection.on('data', handleIncomingData);
        });

        const call = peer.call(hostRoomId, localStream, {
            metadata: { callerName: myName }
        });

        call.on('stream', (remoteStream) => {
            document.getElementById('remoteVideo').srcObject = remoteStream;
            remoteNameTag.innerText = "Connected!";
        });
    });
}

function switchToCallScreen() {
    loginScreen.style.display = "none";
    callScreen.style.display = "block";
    localNameTag.innerText = myName;
}

// বাটন কন্ট্রোল 
window.toggleMic = function() {
    if (localStream && localStream.getAudioTracks().length > 0) {
        isMicOn = !isMicOn;
        localStream.getAudioTracks()[0].enabled = isMicOn; 
        
        if (dataConnection) {
            dataConnection.send({ action: 'mute', status: !isMicOn });
        }
        
        if (isMicOn) {
            micBtn.innerText = "🎤 Mute";
            micBtn.classList.remove('off');
        } else {
            micBtn.innerText = "🔇 Unmute";
            micBtn.classList.add('off'); 
        }
    }
};

window.toggleCamera = function() {
    if (localStream && localStream.getVideoTracks().length > 0) {
        isCamOn = !isCamOn;
        localStream.getVideoTracks()[0].enabled = isCamOn; 
        
        if (dataConnection) {
            dataConnection.send({ action: 'cam', status: !isCamOn });
        }

        if (isCamOn) {
            camBtn.innerText = "📷 Cam Off";
            camBtn.classList.remove('off');
        } else {
            camBtn.innerText = "📸 Cam On";
            camBtn.classList.add('off'); 
        }
    }
};

window.endCall = function() {
    if (peer) peer.destroy();
    if (localStream) localStream.getTracks().forEach(track => track.stop());
    window.location.reload(); 
};
