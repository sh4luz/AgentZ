const { 
    default: makeWASocket, 
    useMultiFileAuthState, 
    DisconnectReason, 
    downloadMediaMessage,
    fetchLatestBaileysVersion
} = require('@whiskeysockets/baileys');

const pino = require('pino');
const fs = require('fs');
const cron = require('node-cron');
const Tesseract = require('tesseract.js'); 
const mongoose = require('mongoose'); // ✅ Koyeb සඳහා අලුතෙන් දැම්මා
const { useMongoDBAuthState } = require('./mongoAuth'); // ✅ MongoDB Session Logic

// ============================================================
// 📂 IMPORTS & MODULES
// ============================================================
const CONFIG = require('./config');
const mediaBot = require('./media_logic');
const aiAssistant = require('./ai_assistant');
const birthdayBot = require('./birthday_logic');
const healthCheck = require('./health_check');
const groupBot = require('./group_logic'); // 🔥 CONNECTED TO GROUP LOGIC
const stickerBot = require('./sticker_logic');
const Logger = require('./logger');
const movieBot = require('./movie_logic'); // 🎬 IMPORTED CORRECTLY

// ============================================================
// 🔥 ANTI-CRASH SYSTEM (Error Handling)
// ============================================================
process.on('uncaughtException', (err) => {
    console.error('❌ Critical Error (Uncaught):', err);
    Logger.log(`❌ Critical Error: ${err.message}`);
});

process.on('unhandledRejection', (err) => {
    console.error('❌ Unhandled Promise Rejection:', err);
    Logger.log(`❌ Unhandled Rejection: ${err.message}`);
});

// ============================================================
// 💾 DATABASE & VARIABLES
// ============================================================
let sock; 
let JOINED_USERS = new Set();
let GIRL_VIP = new Set(); 
let BANNED_USERS = {}; 
let BAD_WORDS = [];    

// 🔥 NEW: VIDEO USAGE DATABASE (FOR DAILY LIMITS)
let VIDEO_USAGE = {}; 

// 🔥 MASTER SETTINGS (Owner Controls)
let SETTINGS = { 
    system: true, 
    ai: true, 
    birthday: true, 
    media: true,
    movie: true,   // 🎬 MOVIE ON/OFF 
    
    // Media Sub-Switches
    song: true,     
    video: true,    
    tiktok: true,   
    fb: true,       
    spotify: true,  
    weather: true,  
    sticker: true,  

    // 🔥 NEW GROUP GLOBAL SWITCHES
    g_welcome: true, // Master Switch for Welcome/Bye
    g_games: true,   // Master Switch for Fun & Games
    g_rank: true,    // Master Switch for Ranking
    g_extras: true,  // Master Switch for AFK/Tools
    g_playlist: true,// Master Switch for YouTube Playlist
    
    master_code: "sha2008@" 
};

// Rate Limiting & Processing
let PROCESSED_MSGS = new Set(); 
let dynamicSecretCode = "WAITING";
let MESSAGE_QUEUE = [];
let ACTIVE_PROCESSES = 0;
const MAX_CONCURRENT = 3; 

// ============================================================
// 📂 FILE SYSTEM INITIALIZATION
// ============================================================
const initDirectories = () => {
    const dirs = [
        './database',
        CONFIG.FILES.mediaCacheDir,
        CONFIG.FILES.songCacheDir,
        CONFIG.FILES.videoCacheDir,
        CONFIG.FILES.stickerCacheDir,
        CONFIG.FILES.groupsDir 
    ];

    dirs.forEach(dir => {
        if (!fs.existsSync(dir)) {
            fs.mkdirSync(dir, { recursive: true });
            console.log(`📁 Created directory: ${dir}`);
        }
    });
};

initDirectories();



try { 
    BANNED_USERS = JSON.parse(fs.readFileSync(CONFIG.FILES.bannedUsers)); 
} catch(e) { 
    BANNED_USERS = {}; 
}

try { 
    BAD_WORDS = JSON.parse(fs.readFileSync(CONFIG.FILES.badWords)); 
} catch(e) { 
    BAD_WORDS = ["hutto", "ponnaya", "paka"]; 
}

try { 
    const saved = JSON.parse(fs.readFileSync(CONFIG.FILES.settings)); 
    SETTINGS = { ...SETTINGS, ...saved };
} catch(e) {}

// 🔥 LOAD VIDEO USAGE DATABASE
const USAGE_FILE = './database/video_usage.json';
try { 
    if (fs.existsSync(USAGE_FILE)) {
        VIDEO_USAGE = JSON.parse(fs.readFileSync(USAGE_FILE));
    } else {
        fs.writeFileSync(USAGE_FILE, JSON.stringify({}));
    }
} catch(e) { 
    VIDEO_USAGE = {}; 
    console.log("⚠️ Resetting Video Usage DB due to error.");
}



const saveBanned = () => {
    fs.writeFileSync(CONFIG.FILES.bannedUsers, JSON.stringify(BANNED_USERS));
};

const saveBadWords = () => {
    fs.writeFileSync(CONFIG.FILES.badWords, JSON.stringify(BAD_WORDS));
};

const saveSettings = () => {
    fs.writeFileSync(CONFIG.FILES.settings, JSON.stringify(SETTINGS)); 
};

// 🔥 SAVE USAGE FUNCTION
const saveUsage = () => {
    fs.writeFileSync(USAGE_FILE, JSON.stringify(VIDEO_USAGE));
};

// ============================================================
// 🛠️ HELPER FUNCTIONS
// ============================================================
const cleanNum = (num) => {
    return num ? num.toString().replace(/:\d+/, '').replace(/@.+/, '').replace(/[^0-9]/g, "") : "";
};

const formatJid = (num) => {
    return num ? (cleanNum(num) + "@s.whatsapp.net") : null;
};

const getQuotedUser = (msg) => {
    if (msg.message.extendedTextMessage?.contextInfo?.participant) {
        return cleanNum(msg.message.extendedTextMessage.contextInfo.participant);
    }
    return null;
};

const sendAdminCode = async () => {
    if (!sock) return;

    // 1. කලින් වගේම Code එක හදාගන්නවා
    dynamicSecretCode = Math.random().toString(36).slice(-6).toUpperCase();
    Logger.log(`🔐SECURITY CODE: ${dynamicSecretCode}`);

    // 2. Owner ව හොයාගන්නවා
    const ownerJid = formatJid(CONFIG.OWNER_PHONE); 

    if (ownerJid) {
        // 3. TRY...CATCH එකක් දානවා මැසේජ් එක යවද්දී ලෙඩ දුන්නොත් බොට් බේරගන්න
        try {
            await sock.sendMessage(ownerJid, { 
                text: `✅ *AgentZ Connected Successfully!*\n\n🔐 *Your Security Code:* ${dynamicSecretCode}\n\n⚠️ බොට් දැන් ස්ථාවරයි. විනාඩියක් පමණ යනතුරු වෙනත් විධානයන් ලබාදීමෙන් වළකින්න.` 
            });
        } catch (e) {
            // මැසේජ් එක ගියේ නැත්නම් මෙතනින් නවතිනවා, බොට් Restart වෙන්නේ නැහැ
            console.log("❌ Admin Code එක යවන්න බැරි වුණා, ඒත් බොට් දිගටම වැඩ කරයි.");
        }
    }
};

// ============================================================
// 🚀 QUEUE PROCESSOR
// ============================================================
async function processQueue() {
    if (MESSAGE_QUEUE.length === 0 || ACTIVE_PROCESSES >= MAX_CONCURRENT) return;
    const task = MESSAGE_QUEUE.shift();
    ACTIVE_PROCESSES++;
    try { 
        await task.run(); 
    } catch (e) { 
        console.error("Queue Task Error:", e); 
        Logger.log(`⚠️ Queue Error: ${e.message}`);
    } finally { 
        ACTIVE_PROCESSES--; 
        processQueue(); 
    }
}

function addToQueue(sock, from, isPriority, taskFunction) {
    const task = { run: taskFunction };
    if (isPriority) { 
        MESSAGE_QUEUE.unshift(task); // VIPs go first
    } else { 
        MESSAGE_QUEUE.push(task);
    }
    processQueue();
}

// ============================================================
// 🤖 MAIN BOT START FUNCTION (FINAL FIXED VERSION)
// ============================================================
async function startBot() {
    
    // 1. Database Connection
    const MONGO_URI = process.env.MONGO_URI; 
    if (mongoose.connection.readyState !== 1) {
        if (MONGO_URI) {
            await mongoose.connect(MONGO_URI).catch(err => console.error("❌ DB Error:", err));
            console.log("🛢️ DB Connected!");
        } else {
            console.log("⚠️ No MONGO_URI found!");
        }
    }
    // 2. Session එක MongoDB හරහා ගැනීම 
    // 2. Session Management (MongoDB)
    // ✅ මෙන්න මෙතන තමයි අපි අර Upload කළ නම දෙන්නේ: 'auth_info_baileys'
    // Koyeb එකෙන් නම ගන්නවා, නැත්නම් අපි Upload කරපු නම (auth_info_baileys) ගන්නවා
// 2. Session Load
    const sessionName = process.env.SESSION_ID || 'auth_info_baileys';
    const { state, saveCreds } = await useMongoDBAuthState(sessionName);
    
    console.log(`🔄 Initializing WhatsApp Connection...`);

    const { version } = await fetchLatestBaileysVersion();

    sock = makeWASocket({
        version,
        auth: state,
        logger: pino({ level: 'silent' }), 
        browser: ["Ubuntu", "Chrome", "20.0.04"], 
        printQRInTerminal: false,
        markOnlineOnConnect: true, 
        generateHighQualityLinkPreview: true,
        connectTimeoutMs: 60000,
        retryRequestDelayMs: 5000,
        syncFullHistory: false 
    });

    // 🔴 PAIRING CODE LOGIC (Added Back)
    if (!sock.authState.creds.registered) {
        // 👇 ඔයාගේ නම්බර් එක මෙතනට දාන්න (උදා: "947xxxxxx")
        const phoneNumber = "94761358233"; 
        
        console.log("⏳ Waiting for Pairing Code...");
        setTimeout(async () => {
            try {
                let code = await sock.requestPairingCode(phoneNumber);
                code = code?.match(/.{1,4}/g)?.join("-") || code;
                console.log("\n==================================================");
                console.log("🔐 YOUR PAIRING CODE:  " + code);
                console.log("==================================================\n");
            } catch (err) {
                console.log("❌ Pairing Code Error: ", err);
            }
        }, 5000);
    }

    // Proxy (Anti-Ban)
    const silentSock = new Proxy(sock, {
        get: function(target, prop) {
            if (prop === 'sendPresenceUpdate' || prop === 'readMessages' || prop === 'sendReadReceipt') return async () => { }; 
            return target[prop];
        }
    });

    // Logger
    const originalSendMessage = sock.sendMessage;
    sock.sendMessage = async (jid, content, options) => {
        try {
            let logText = content.text || "[Media Message]";
            if (!logText.includes("🔐")) {
                console.log(`📤 BOT REPLY to ${jid.split('@')[0]}: ${logText.substring(0, 60)}`);
            }
        } catch (e) {}
        return await originalSendMessage.call(sock, jid, content, options);
    };

    // ✅ FULL DASHBOARD MENU (ඔයාගේ පරණ එකමයි)
    const getDashboardMenu = () => {
        let dash = `🌐 *Agent_z Bot DASHBOARD* 🌐\n\n`;
        dash += `✅ *Verification Success!* Welcome to the bot.\n\n`;
        dash += `📡 *System Status*\n`;
        dash += `AI Engine: ${SETTINGS.ai ? '🟢 Online' : '🔴 Offline'}\n`;
        dash += `Media Engine: ${SETTINGS.media ? '🟢 Online' : '🔴 Offline'}\n`;
        dash += `💾 Session: MongoDB Secured 🟢\n\n`;
        
        dash += `🎬 *Movie Downloader* (New!)\n`;
        dash += `> .movie [Name] - Download Movies 🎥\n`;

        dash += `🎵 *Media Tools (Group Only)*\n`;
        dash += `> .ss [Name] - Download Songs 🎧\n`;
        dash += `> .weather [City] - Check Weather 🌤️\n`;
        dash += `> .sticker - Create Sticker (Reply) 🖼️\n`;
        
        dash += `\n🚫 *Restricted Tools (Inbox Only)*\n`;
        dash += `> .sv [Name] - Video Downloading 🎬\n`;
        dash += `\n${CONFIG.FOOTER}`;
        return dash;
    };
    
    // ============================================================
    // 📞 ANTI-CALL SYSTEM (Call Rejecter)
    // ============================================================
    sock.ev.on('call', async (node) => {
        const { id, from, status } = node[0];
        if (status === 'offer') {
            console.log(`📞 Rejected Call from ${from.split('@')[0]}`);
            await sock.rejectCall(id, from);
            
            // Busy මැසේජ් එකක් යවනවා (Audio එකක් තියෙනවා නම්)
            if (fs.existsSync('./busy.mp3')) {
                await sock.sendMessage(from, { 
                    audio: fs.readFileSync('./busy.mp3'), 
                    mimetype: 'audio/mp4', 
                    ptt: false 
                });
            } else {
               await sock.sendMessage(from, { text: "⚠️ *Calls are not allowed!* Please text me. \n calls-94740798222" });
            }
        }
    });
    
    sock.ev.on('creds.update', saveCreds);

// Connection Handler
    sock.ev.on('connection.update', (update) => {
        const { connection, lastDisconnect } = update;
        
        if(connection === 'close') {
            const statusCode = lastDisconnect?.error?.output?.statusCode;
            console.log("❌ Connection Closed. Reason:", statusCode);
            
            if (statusCode === 405) {
                console.log("⛔ IP BLOCKED (405). Restarting...");
                process.exit(0); 
            } else {
                const shouldReconnect = statusCode !== DisconnectReason.loggedOut;
                if(shouldReconnect) {
                    console.log("⏳ Reconnecting in 5s...");
                    setTimeout(startBot, 15000);
                } else {
                    console.log("❌ Logged Out. Cleared Session.");
                    process.exit(1);
                }
            }
        } else if(connection === 'open') {
            console.log('✅ Bot Connected Successfully!');
            sendAdminCode();
            if (SETTINGS.birthday) setTimeout(() => birthdayBot.runBirthdayWisher(sock), 120000);
            healthCheck.checkServers(sock);
            aiAssistant.reloadKnowledge();
        }
    });
    // ============================================================
// 👋 GROUP PARTICIPANTS UPDATE (Welcome/Bye)
// ============================================================
    sock.ev.on('group-participants.update', async (update) => {
        if (!SETTINGS.g_welcome) return;

        try {
            await groupBot.handleGroupEvent(sock, update); 
        } catch (err) {
            console.error('Error in Group Participants Update:', err);
        }
    });

// ============================================================
// 📩 MESSAGE HANDLER (The Core)
// ============================================================
    sock.ev.on('messages.upsert', async m => {
        const msg = m.messages[0];
        if (!msg.message) return;

        // 🛑 1. බොට් තමන්ම යවන මැසේජ් (Bot Reply) ආයේ කියවන්නේ නෑ
        if (msg.key.fromMe) return; 

        // 🛑 2. System / Protocol Messages අතහරිනවා (මේක තමයි වැදගත්ම එක)
        // (ඔයාගේ Personal නම්බර් එකෙන් History Sync වෙද්දී එන මැසේජ් මේකෙන් අහුවෙනවා. එතකොට Loop වෙන්නේ නෑ)
        if (msg.message.protocolMessage || msg.message.senderKeyDistributionMessage) return;

        // 🛑 3. Status (WhatsApp Status) බලන ඒවා අතහරිනවා
        if (msg.key.remoteJid === "status@broadcast") return;
        
        // 🛑 4. Newsletter (Channels) වලින් එන ඒවා අතහරිනවා
        if (msg.key.remoteJid.includes("@newsletter")) return;

        // ... මෙතනින් පල්ලෙහාට ඔයාගේ අනිත් කෝඩ් (Text හදාගන්න ඒවා) තියන්න ...
        const from = msg.key.remoteJid;

        // ✅ මම මේ කොටස උඩට ගත්තා (නැත්නම් isOwner Error එනවා)
        const senderJid = msg.key.participant || from;
        const senderNum = cleanNum(senderJid.split('@')[0]);
        
        // Owner / VIP Checks
        const ownerNumbers = [cleanNum(CONFIG.OWNER_NUMBER), cleanNum(CONFIG.OWNER_PHONE)];
        const isOwner = ownerNumbers.includes(senderNum);
        
        const vipNumbers = Array.isArray(CONFIG.VIP_USER_PHONE) ? CONFIG.VIP_USER_PHONE : [CONFIG.VIP_USER_PHONE];
        const isVip = vipNumbers.map(v => cleanNum(v)).includes(senderNum);


        if (from.endsWith('@g.us')) {
            const msgTime = msg.messageTimestamp;
            const nowTime = Math.floor(Date.now() / 1000); 
            const diff = nowTime - msgTime;

            if (diff > 120) { 
                return; 
            }
        }

        // --- Inbox Auto React ---
        // ගෘප් නොවන (Inbox) සහ Owner නොවන මැසේජ් වලට විතරක් රිඇට් කරයි
        // (දැන් isOwner උඩින් හැදුන නිසා මේකෙ අවුලක් යන්නෙ නෑ)
        if (!from.endsWith('@g.us') && !isOwner) {
            await sock.sendMessage(from, { 
                react: { 
                    text: "🌐", // ඔයාට ඕන Emoji එකක් මෙතනට දාන්න
                    key: msg.key 
                } 
            });
        }

        // Message Deduplication
        if (PROCESSED_MSGS.has(msg.key.id)) return;
        PROCESSED_MSGS.add(msg.key.id);
        setTimeout(() => PROCESSED_MSGS.delete(msg.key.id), 5000);

        let text = msg.message.conversation || msg.message.extendedTextMessage?.text || msg.message.imageMessage?.caption || '';
        const isMedia = (msg.message.imageMessage || msg.message.videoMessage);
        if (!text.trim() && !isMedia) return;

        if (msg.key.fromMe) return; 
        if (text.includes("🔐 CODE:")) return;

        Logger.log(`📩 [${senderNum} @ ${from.endsWith('@g.us') ? 'Group' : 'DM'}]: ${text}`);

        
        // ============================================================
        // 2. OWNER COMMANDS PANEL (UPDATED - FULL VERSION)
        // ============================================================
        if (text.startsWith('.cmd')) {
            const parts = text.trim().split(/\s+/);
            let authorized = isOwner || parts[1] === SETTINGS.master_code;
            
            if (authorized) {
                // --- MENU DISPLAY ---
                if (text.trim() === '.cmd' || (parts.length === 2 && parts[1] === SETTINGS.master_code)) {
                    let menu = `👑 *OWNER COMMANDS PANEL* 👑\n\n`;
                    menu += `⚙️ *SYSTEM*\n`;
                    menu += `• .cmd system on/off\n• .cmd ai on/off\n• .cmd media on/off\n• .cmd movie on/off [${SETTINGS.movie ? '✅':'❌'}]\n• .cmd setcode [new]\n\n`;
                    
                    menu += `🌍 *GROUP GLOBAL SWITCHES* (NEW)\n`; 
                    menu += `• .cmd group (Open Group Settings)\n\n`;

                    menu += `🎵 *MASTER MEDIA SWITCHES*\n`;
                    menu += `• .cmd song on/off [${SETTINGS.song ? '✅':'❌'}]\n`;
                    menu += `• .cmd video on/off [${SETTINGS.video ? '✅':'❌'}]\n`;
                    menu += `• .cmd tiktok on/off [${SETTINGS.tiktok ? '✅':'❌'}]\n`;
                    menu += `• .cmd fb on/off [${SETTINGS.fb ? '✅':'❌'}]\n`;
                    menu += `• .cmd spotify on/off [${SETTINGS.spotify ? '✅':'❌'}]\n`;
                    menu += `• .cmd weather on/off [${SETTINGS.weather ? '✅':'❌'}]\n`;
                    menu += `• .cmd sticker on/off [${SETTINGS.sticker ? '✅':'❌'}]\n\n`;
                    
                    menu += `🛡️ *USER & GROUP*\n`;
                    menu += `• .cmd ban/unban [No]\n\n`;
                    menu += `📚 *DATA & BIRTHDAY*\n`;
                    menu += `• .cmd learn (Reload AI)\n• .cmd logs\n• .cmd add/remove/list/find (Birthdays)\n\n`;
                    menu += `⚡ *Status:* AI:${SETTINGS.ai ? '✅':'❌'} | Sys:${SETTINGS.system ? '✅':'❌'}`;
                    return sock.sendMessage(from, { text: menu });
                }

                // --- 🔥 NEW: GROUP GLOBAL PANEL ---
                if (parts[1] === 'group' || parts[2] === 'group') {
                     let subCmd = isOwner ? parts[2] : parts[3];
                     let subArg = isOwner ? parts[3] : parts[4];

                     if (!subCmd) {
                        let gMenu = `🏢 *GROUP GLOBAL SETTINGS* 🏢\n\n`;
                        gMenu += `> NOTE: Turning these OFF will disable features for ALL groups, even if admins enable them.\n\n`;
                        gMenu += `👋 Welcome/Bye: ${SETTINGS.g_welcome ? '✅' : '❌'} (.cmd group welcome on/off)\n`;
                        gMenu += `🎮 Fun & Games: ${SETTINGS.g_games ? '✅' : '❌'} (.cmd group games on/off)\n`;
                        gMenu += `📊 Ranking Sys: ${SETTINGS.g_rank ? '✅' : '❌'} (.cmd group rank on/off)\n`;
                        gMenu += `🛠️ Extra Tools: ${SETTINGS.g_extras ? '✅' : '❌'} (.cmd group extras on/off)\n`;
                        gMenu += `🎵 Playlist: ${SETTINGS.g_playlist ? '✅' : '❌'} (.cmd group playlist on/off)\n`;
                        return sock.sendMessage(from, { text: gMenu });
                     }

                     if (subCmd === 'welcome') { 
                        SETTINGS.g_welcome = subArg === 'on'; 
                        saveSettings(); 
                        sock.sendMessage(from, {text: `👋 Global Welcome: ${SETTINGS.g_welcome}`}); 
                     }
                     if (subCmd === 'games') { 
                        SETTINGS.g_games = subArg === 'on'; 
                        saveSettings(); 
                        sock.sendMessage(from, {text: `🎮 Global Games: ${SETTINGS.g_games}`}); 
                     }
                     if (subCmd === 'rank') { 
                        SETTINGS.g_rank = subArg === 'on'; 
                        saveSettings(); 
                        sock.sendMessage(from, {text: `📊 Global Rank: ${SETTINGS.g_rank}`}); 
                     }
                     if (subCmd === 'extras') { 
                        SETTINGS.g_extras = subArg === 'on'; 
                        saveSettings(); 
                        sock.sendMessage(from, {text: `🛠️ Global Extras: ${SETTINGS.g_extras}`}); 
                     }
                     if (subCmd === 'playlist') { 
                        SETTINGS.g_playlist = subArg === 'on'; 
                        saveSettings(); 
                        sock.sendMessage(from, {text: `🎵 Global Playlist: ${SETTINGS.g_playlist}`}); 
                     }
                     return;
                }

                // --- STANDARD COMMANDS ---
                let cmd = isOwner ? parts[1] : parts[2];
                let arg = isOwner ? parts[2] : parts[3];
                let fullArg = isOwner ? parts.slice(2).join(' ') : parts.slice(3).join(' ');

                // System Toggles
                if (cmd === 'system') { 
                    SETTINGS.system = arg === 'on'; 
                    saveSettings(); 
                    sock.sendMessage(from, {text: `🔴 System: ${SETTINGS.system}`}); 
                }
                if (cmd === 'ai') { 
                    SETTINGS.ai = arg === 'on'; 
                    saveSettings(); 
                    sock.sendMessage(from, {text: `🤖 AI: ${SETTINGS.ai}`}); 
                }
                
                
                if (cmd === 'media') { 
                    SETTINGS.media = arg === 'on'; 
                    saveSettings(); 
                    sock.sendMessage(from, {text: `🎵 Media (Master): ${SETTINGS.media}`}); 
                }
                
                // Specific Media Toggles (Added)
                if (cmd === 'song') { 
                    SETTINGS.song = arg === 'on'; 
                    saveSettings(); 
                    sock.sendMessage(from, {text: `🎧 Song Download: ${SETTINGS.song}`}); 
                }
                if (cmd === 'video') { 
                    SETTINGS.video = arg === 'on'; 
                    saveSettings(); 
                    sock.sendMessage(from, {text: `🎬 Video Download: ${SETTINGS.video}`}); 
                }
                if (cmd === 'movie') { 
                    SETTINGS.movie = arg === 'on'; 
                    saveSettings(); 
                    sock.sendMessage(from, {text: `🎬 Movie Download: ${SETTINGS.movie}`}); 
                }
                if (cmd === 'tiktok') { 
                    SETTINGS.tiktok = arg === 'on'; 
                    saveSettings(); 
                    sock.sendMessage(from, {text: `📱 TikTok: ${SETTINGS.tiktok}`}); 
                }
                if (cmd === 'fb') { 
                    SETTINGS.fb = arg === 'on'; 
                    saveSettings(); 
                    sock.sendMessage(from, {text: `📘 FB: ${SETTINGS.fb}`}); 
                }
                if (cmd === 'spotify') { 
                    SETTINGS.spotify = arg === 'on'; 
                    saveSettings(); 
                    sock.sendMessage(from, {text: `🟢 Spotify: ${SETTINGS.spotify}`}); 
                }
                if (cmd === 'weather') { 
                    SETTINGS.weather = arg === 'on'; 
                    saveSettings(); 
                    sock.sendMessage(from, {text: `🌤️ Weather: ${SETTINGS.weather}`}); 
                }
                if (cmd === 'sticker') { 
                    SETTINGS.sticker = arg === 'on'; 
                    saveSettings(); 
                    sock.sendMessage(from, {text: `🖼️ Sticker: ${SETTINGS.sticker}`}); 
                }

                if (cmd === 'setcode' && isOwner) { 
                    if(arg) { 
                        SETTINGS.master_code = arg; 
                        saveSettings(); 
                        sock.sendMessage(from, {text: `✅ New Code Set`}); 
                    } 
                }

                // User Management
                
                
                if (cmd === 'ban') { 
                    BANNED_USERS[formatJid(arg)] = true; 
                    saveBanned(); 
                    sock.sendMessage(from, {text: `⛔ Banned: ${arg}`}); 
                }
                
                if (cmd === 'unban') { 
                    delete BANNED_USERS[formatJid(arg)]; 
                    saveBanned(); 
                    sock.sendMessage(from, {text: `✅ Unbanned: ${arg}`}); 
                }
                
                // Birthday Management
                if (cmd === 'add') birthdayBot.addBirthday(sock, fullArg, from);
                if (cmd === 'remove') birthdayBot.removeBirthday(sock, arg, from);
                if (cmd === 'list') birthdayBot.listBirthdays(sock, from);
                if (cmd === 'find') birthdayBot.findUser(sock, arg, from);

                // Utilities
                if (cmd === 'logs') sock.sendMessage(from, { text: Logger.getLogs() });
                if (cmd === 'learn') { 
                    await aiAssistant.reloadKnowledge(); 
                    sock.sendMessage(from, { text: "📚 Knowledge Base Reloaded" }); 
                }
            }
            return; // Stop here if it's an owner command
        }

        // .menu command එක (හැමෝටම පෙනෙන ලෙස)
if (text.trim().toLowerCase() === '.menu') {
    return await sock.sendMessage(from, { text: getDashboardMenu() });
}

        // ============================================================
        // 3. GLOBAL SECURITY CHECKS
        // ============================================================
        if (from.includes(CONFIG.BIRTHDAY_ADMIN_NUMBER)) return;
        if (!SETTINGS.system && !isOwner && !isVip) return;
        if (BANNED_USERS[formatJid(senderNum)]) return;

        // Bad Word Filter
        if (!isOwner && text) {
            const bad = BAD_WORDS.find(w => new RegExp(`\\b${w}\\b`, 'i').test(text));
            if (bad) {
                BANNED_USERS[formatJid(senderNum)] = true; 
                saveBanned();
                sock.sendMessage(from, { text: `🚫 *BANNED FOR BAD LANGUAGE* \nWord: ${bad}` });
                const alertNum = formatJid(CONFIG.OWNER_PHONE);
                if(alertNum) {
                    sock.sendMessage(alertNum, { text: `🚨 SECURITY ALERT\nUser: ${senderNum}\nWord: ${bad}` });
                }
                return;
            }
        }

        

        // ============================================================
        // 🔥 NEW GROUP LOGIC CONNECTION
        // ============================================================
        if (from.endsWith('@g.us')) {
            // Passing silentSock here ensuring Ghost Mode in Group Logic too
            await groupBot.handleGroupLogic(silentSock, msg, text, senderJid, from, isOwner);
        }

        // ============================================================
        // 🚀 QUEUE & INBOX TASKS (UPDATED)
        // ============================================================
        const queueTask = async () => {

            // ====================================================
            // 🎬 MOVIE DOWNLOADER LOGIC (START)
            // ====================================================
            const isMovieCmd = text.toLowerCase().startsWith('.movie');
            // Check for number reply
            const isNumReply = text.match(/^\d+$/) && msg.message.extendedTextMessage?.contextInfo?.quotedMessage;

            if (isMovieCmd || isNumReply) {
                 if (SETTINGS.movie) {
                     // Pass 'silentSock' because the rest of the bot uses it
                     await movieBot.handleMovie(silentSock, from, text, senderNum); 
                     
                     // Stop processing if it was a command
                     if (isMovieCmd) return; 
                 } else {
                     if (isMovieCmd) return sock.sendMessage(from, { text: "⚠️ *Feature Disabled:* Movie Downloading is currently turned OFF by Owner." });
                 }
            }
            // ====================================================
            // 🎬 MOVIE DOWNLOADER LOGIC (END)
            // ====================================================

            
            // --- A. STICKER (Allowed Everywhere) ---
            const isSticker = text.toLowerCase().startsWith('.sticker') || (msg.message.imageMessage && text.toLowerCase().includes('sticker'));
            
            if (isSticker) { 
                if (SETTINGS.sticker) {
                    return await stickerBot.handleSticker(silentSock, msg, from, senderNum);
                } else {
                    // 🔥 SILENT FAILURE FIX: Feature Disabled Message
                    return await sock.sendMessage(from, { text: "⚠️ *Feature Disabled:* Sticker feature is currently turned OFF by Owner." });
                }
            }

            // --- B. MEDIA HANDLING (Inbox Only - Group is handled by group_logic now) ---
            if (!from.endsWith('@g.us')) {
                // Check for Video Command (.sv)
                const isVideoRequest = /^\.?\s*sv\b/i.test(text);
                
                // Other Media Commands (.ss, tiktok, fb, weather, spotify)
                const isSongRequest = /^\.?\s*ss\b/i.test(text);
                const isWeatherRequest = /^\.?\s*weather\b/i.test(text);
                
                // Link Detection
                const isTiktokLink = text.includes('tiktok.com');
                const isFbLink = text.includes('facebook.com') || text.includes('fb.watch');
                const isSpotifyLink = text.includes('http') && text.includes('spotify');

                // ✅ Execute Allowed Media with Specific Switches (WITH ELSE BLOCKS)
                
                // 1. SONG LOGIC
                if (isSongRequest) {
                    if (SETTINGS.media && SETTINGS.song) {
                        return await mediaBot.handleSong(silentSock, from, text);
                    } else {
                        return await sock.sendMessage(from, { text: "⚠️ *Feature Disabled:* Song downloading is currently turned OFF by Owner." });
                    }
                }

                // 2. VIDEO LOGIC (WITH DAILY LIMIT FOR NORMAL USERS)
                if (isVideoRequest) {
                    if (SETTINGS.media && SETTINGS.video) {
                        // 🔥 CHECK LIMIT
                        if (!isVip && !isOwner) {
                            const todayUsage = VIDEO_USAGE[senderNum] || 0;
                            if (todayUsage >= 5) {
                                return await sock.sendMessage(from, { 
                                    text: `⛔ *Daily Limit Exceeded*\n\nඔබ අද දිනට අදාළ වීඩියෝ 5 ලබාගෙන ඇත. හෙට නැවත උත්සාහ කරන්න.\n\n(VIP අයට Limit නැත).` 
                                });
                            }
                            // Increment Usage
                            VIDEO_USAGE[senderNum] = todayUsage + 1;
                            saveUsage();
                        }
                        // Proceed to Download
                        return await mediaBot.handleVideo(silentSock, from, text, isVip);
                    } else {
                        return await sock.sendMessage(from, { text: "⚠️ *Feature Disabled:* Video downloading is currently turned OFF by Owner." });
                    }
                }

                // 3. WEATHER LOGIC
                if (isWeatherRequest) {
                    if (SETTINGS.weather) {
                        return await mediaBot.handleWeather(silentSock, from, text);
                    } else {
                        return await sock.sendMessage(from, { text: "⚠️ *Feature Disabled:* Weather feature is currently turned OFF by Owner." });
                    }
                }
                
                // 4. AUTO LINK - TIKTOK
                if (isTiktokLink) {
                    if (SETTINGS.media && SETTINGS.tiktok) {
                        return await mediaBot.downloadTikTok(text, silentSock, from);
                    } else {
                        return await sock.sendMessage(from, { text: "⚠️ *Feature Disabled:* TikTok downloading is currently turned OFF by Owner." });
                    }
                }

                // 5. AUTO LINK - FACEBOOK
                if (isFbLink) {
                    if (SETTINGS.media && SETTINGS.fb) {
                        return await mediaBot.downloadFB(text, silentSock, from);
                    } else {
                        return await sock.sendMessage(from, { text: "⚠️ *Feature Disabled:* Facebook downloading is currently turned OFF by Owner." });
                    }
                }

                // 6. AUTO LINK - SPOTIFY
                if (isSpotifyLink) {
                    if (SETTINGS.media && SETTINGS.spotify) {
                        return await mediaBot.downloadSpotify(text, silentSock, from);
                    } else {
                        return await sock.sendMessage(from, { text: "⚠️ *Feature Disabled:* Spotify downloading is currently turned OFF by Owner." });
                    }
                }
            }

            // =======================================================
            // 🛑 GHOST MODE / OWNER BLOCK FOR AI
            // =======================================================
            if (isOwner) return; 
            if (from.endsWith('@g.us')) return;

            // --- C. AI ASSISTANT (SMART COMMAND & REPLY CONTEXT) ---
            if (!text.startsWith('.') && SETTINGS.ai) {
                
                // Girl Mode Check
                if (SETTINGS.girlmode && GIRL_VIP.has(senderNum)) {
                    await aiGirlfriend.handleGirlfriendRequest(sock, from, text);
                    return;
                }

                try {
                    // 🔥 NEW: Check for Quoted Message (Reply Context)
                    // මේ කෑල්ලෙන් තමයි රිප්ලයි කරපු එක අල්ලගන්නේ
                    let fullContext = text;
                    const quotedMsg = msg.message.extendedTextMessage?.contextInfo?.quotedMessage;
                    if (quotedMsg) {
                        const quotedText = quotedMsg.conversation || quotedMsg.extendedTextMessage?.text || quotedMsg.imageMessage?.caption || "";
                        if (quotedText) {
                            // අපි AI එකට කියනවා මේකට තමයි රිප්ලයි කරේ කියලා
                            fullContext = `${text}\n\n[User also replied to this message]: "${quotedText}"`;
                        }
                    }

                    // 1. AI එකෙන් උත්තරේ ගන්නවා (fullContext යවනවා)
                    let aiResponse = await aiAssistant.getSmartReply(fullContext); 

                    // 2. බලනවා මේක කමාන්ඩ් එකක්ද කියලා (⚡EXEC: තිබුනොත්)
                    if (aiResponse && aiResponse.startsWith('⚡EXEC:')) {
                        let newCommand = aiResponse.replace('⚡EXEC:', '').trim();
                        Logger.log(`🤖 AI Triggered Command: ${newCommand}`);

                        // 3.1 SONG DETECTED (.ss)
                        if (newCommand.startsWith('.ss')) {
                            return await mediaBot.handleSong(silentSock, from, newCommand);
                        }

                        // 3.2 VIDEO DETECTED (.sv) - Limit Check එකත් එක්කම
                        if (newCommand.startsWith('.sv')) {
                            if (!isVip && !isOwner) {
                                const todayUsage = VIDEO_USAGE[senderNum] || 0;
                                if (todayUsage >= 5) {
                                    return await sock.sendMessage(from, { text: "⛔ *Daily Limit Exceeded*\nඔයාගේ දවසේ ලිමිට් එක ඉවරයි. හෙට ට්‍රයි කරන්න." });
                                }
                                VIDEO_USAGE[senderNum] = todayUsage + 1;
                                saveUsage(); 
                            }
                            return await mediaBot.handleVideo(silentSock, from, newCommand, isVip);
                        }

                        // 3.3 WEATHER DETECTED (.weather)
                        if (newCommand.startsWith('.weather')) {
                            return await mediaBot.handleWeather(silentSock, from, newCommand);
                        }
                        
                        // 3.4 MOVIE DETECTED (.movie) - AI එකට පුළුවන් මේක Trigger කරන්න
                        if (newCommand.startsWith('.movie')) {
                            return await movieBot.handleMovie(silentSock, from, newCommand, senderNum);
                        }

                        // 3.5 STICKER DETECTED (.sticker)
                        if (newCommand.startsWith('.sticker')) {
                            return await stickerBot.handleSticker(silentSock, msg, from, senderNum);
                        }

                    } else {
                        // 4. කමාන්ඩ් එකක් නෙවෙයි නම්, සාමාන්‍ය විදිහට චැට් එක යවනවා
                        if (aiResponse) await sock.sendMessage(from, { text: aiResponse });
                    }

                } catch (e) {
                    console.error("AI Assistant Error:", e);
                }
            }
        };

        addToQueue(sock, from, isVip, queueTask);
    });
}

// ============================================================
// ⏰ SCHEDULED TASKS
// ============================================================
cron.schedule('0 * * * *', () => { 
    if(sock) healthCheck.checkServers(sock); 
}, { scheduled: true, timezone: "Asia/Colombo" });

cron.schedule('0 6 * * *', () => {
    sendAdminCode();
}, { scheduled: true, timezone: "Asia/Colombo" });

cron.schedule('0 0 * * *', () => { 
    if(sock && SETTINGS.birthday) {
        birthdayBot.runBirthdayWisher(sock); 
    }
}, { scheduled: true, timezone: "Asia/Colombo" });

// 🔥 VIDEO LIMIT RESET (AT 11 PM / 23:00)
cron.schedule('0 23 * * *', () => { 
    VIDEO_USAGE = {}; 
    saveUsage();
    Logger.log("♻️ Daily Video Usage Reset (11 PM)");
}, { scheduled: true, timezone: "Asia/Colombo" });

// ============================================================
// ⏰ AUTO COMMAND TRIGGER (REMOTE CONTROL)
// ============================================================

// ⚠️ පහත IDs වෙනුවට ඔයාගේ Group වල ඇත්ත JID දාන්න
const GROUP_BG_ID = "1234567890@g.us";   // Background Video Group ID
const GROUP_FUN_ID = "0987654321@g.us";  // Fun Video Group ID

// 1. උදේ 06:00 -> Fun Group එකට 'upload fun' යවන්න
cron.schedule('0 6 * * *', async () => {
    if(sock) {
        console.log("⏰ Sending Trigger: Morning Fun");
        await sock.sendMessage(GROUP_FUN_ID, { text: "upload fun" });
    }
}, { scheduled: true, timezone: "Asia/Colombo" });

// 2. උදේ 08:00 -> BG Group එකට 'upload bg' යවන්න
cron.schedule('0 8 * * *', async () => {
    if(sock) {
        console.log("⏰ Sending Trigger: Morning BG");
        await sock.sendMessage(GROUP_BG_ID, { text: "upload bg" });
    }
}, { scheduled: true, timezone: "Asia/Colombo" });

// 3. දවල් 02:30 -> Fun Group එකට 'upload fun' යවන්න
cron.schedule('30 14 * * *', async () => {
    if(sock) {
        console.log("⏰ Sending Trigger: Afternoon Fun");
        await sock.sendMessage(GROUP_FUN_ID, { text: "upload fun" });
    }
}, { scheduled: true, timezone: "Asia/Colombo" });

// 4. හවස 05:00 -> BG Group එකට 'upload bg' යවන්න
cron.schedule('0 17 * * *', async () => {
    if(sock) {
        console.log("⏰ Sending Trigger: Evening BG");
        await sock.sendMessage(GROUP_BG_ID, { text: "upload bg" });
    }
}, { scheduled: true, timezone: "Asia/Colombo" });


// ============================================================
// 🧹 AUTO CACHE CLEANER (EVERY 2 HOURS)
// ============================================================
const clearFolder = (folderPath) => {
    try {
        if (!fs.existsSync(folderPath)) return;
        
        const files = fs.readdirSync(folderPath);
        const now = Date.now();

        files.forEach(file => {
            const filePath = path.join(folderPath, file);
            const stats = fs.statSync(filePath);
            
            // විනාඩි 60 කට (3600000 ms) වඩා පරණ ෆයිල් මකනවා
            if (now - stats.mtimeMs > 3600000) {
                fs.unlinkSync(filePath);
                // console.log(`🗑️ Deleted: ${file}`);
            }
        });
    } catch (e) {
        console.log("⚠️ Cache Clean Error:", e.message);
    }
};

cron.schedule('0 */2 * * *', () => {
    console.log("♻️ System: Cleaning Old Media Cache...");
    clearFolder(CONFIG.FILES.songCacheDir);
    clearFolder(CONFIG.FILES.videoCacheDir);
    clearFolder(CONFIG.FILES.stickerCacheDir);
}, { scheduled: true, timezone: "Asia/Colombo" });

// Start
startBot();

// --- KOYEB SERVER ---
const http = require('http');
const port = process.env.PORT || 8000;

const server = http.createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/plain' });
    res.end('Agent Z Bot is Running! 🚀\n');
});

server.listen(port, () => {
    console.log(`Server running on port ${port}`);
});

// --------------------



