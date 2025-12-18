const fs = require('fs');
const path = require('path');
const CONFIG = require('./config');
const Media = require('./media_logic'); 
const yts = require('yt-search'); 
const axios = require('axios');

// ============================================================
// 📂 DATABASE & CONFIGURATION
// ============================================================
const GROUPS_DIR = CONFIG.FILES.groupsDir;
const GLOBAL_SETTINGS_FILE = CONFIG.FILES.settings;
const BAD_WORDS_FILE = CONFIG.FILES.badWords;

// 🖼️ IMAGE PATHS (මේ ෆොටෝ එක අනිවාර්යයෙන් PC එකේ තියෙන්න ඕන)
const DEFAULT_IMG_PATH = path.join(__dirname, 'assets', 'default.jpg'); 

// 🧠 MEMORY STORAGE (RAM only - Re-sets on restart)
let ACTIVE_MATH_GAMES = {}; 

// Ensure Directories Exist
if (!fs.existsSync(GROUPS_DIR)) fs.mkdirSync(GROUPS_DIR, { recursive: true });

// Load Bad Words
let BAD_WORDS = [];
try { 
    BAD_WORDS = JSON.parse(fs.readFileSync(BAD_WORDS_FILE)); 
} catch(e) { 
    BAD_WORDS = []; 
}

const saveBadWords = () => fs.writeFileSync(BAD_WORDS_FILE, JSON.stringify(BAD_WORDS, null, 2));

// Random Facts for .fact command
const FACTS = [
    "Honey never spoils.", 
    "Octopuses have three hearts.", 
    "Bananas are berries.", 
    "Water makes up about 60% of the human body.",
    "The Eiffel Tower can be 15 cm taller during the summer."
];

// ============================================================
// 🛠️ HELPER FUNCTIONS: DATABASE MANAGEMENT
// ============================================================

// 1. Load Group Data
function getGroupDB(jid) {
    const filePath = path.join(GROUPS_DIR, `${jid}.json`);
    
    if (fs.existsSync(filePath)) {
        return JSON.parse(fs.readFileSync(filePath));
    } else {
        // Default Data Structure if file doesn't exist
        const defaultData = {
            group_id: jid,
            settings: {
                // 🛡️ Security Settings
                antilink: false, 
                antibadword: false, 
                antifake: false, 
                antiviewonce: false, 
                antighost: true, // Anti-Spam Tag
                
                // 🎵 Media Settings
                autotiktok: true, 
                autofb: true, 
                autospotify: true, 
                autoplaylist: false,

                // ⚙️ Features
                welcome_sys: false, 
                games_sys: false, 
                rank_sys: false, 
                extras_sys: false,
                mood_detector: true,

                // 📝 Texts
                welcome_msg: "Welcome to the community! Please follow the rules.", 
                bye_msg: "Goodbye! We will miss you."
            },
            members: {}, 
            warnings: {}, 
            afk_users: {}, // Stores AFK status
            smart_stats: { 
                mood_score: { anger: 0, happy: 50, spam: 0 } 
            }
        };
        fs.writeFileSync(filePath, JSON.stringify(defaultData, null, 2));
        return defaultData;
    }
}

// 2. Save Group Data
function updateGroupDB(jid, data) {
    const filePath = path.join(GROUPS_DIR, `${jid}.json`);
    fs.writeFileSync(filePath, JSON.stringify(data, null, 2));
}

// ============================================================
// 👋 EVENT HANDLER: WELCOME & GOODBYE (WITH DP LOGIC)
// ============================================================
async function handleGroupEvent(sock, update) {
    const { id, participants, action } = update;
    
    // Check Global Master Switch
    let GLOBAL_SETTINGS = {};
    try { GLOBAL_SETTINGS = JSON.parse(fs.readFileSync(GLOBAL_SETTINGS_FILE)); } catch(e) {}
    if (GLOBAL_SETTINGS.g_welcome === false) return; 

    // Check Group Settings
    let db = getGroupDB(id);
    if (!db.settings.welcome_sys) return; 

    // Get Group Metadata (Name, Desc)
    let groupMeta;
    try { 
        groupMeta = await sock.groupMetadata(id); 
    } catch(e) { 
        groupMeta = { subject: 'Community', participants: [] }; 
    }

    // Process each participant (usually one at a time)
    for (const participant of participants) {
        const user = participant.id || String(participant);
        if (!user.includes('@')) continue;
        const userName = user.split('@')[0];

        // 🖼️ 1. GET PROFILE PICTURE (DP)
        let ppUrl;
        try { 
            ppUrl = await sock.profilePictureUrl(user, 'image'); 
        } catch (e) { 
            ppUrl = null; // No DP or Privacy restricted
        }
        
        // 🖼️ 2. DECIDE IMAGE SOURCE
        // If DP exists -> Use URL. If not -> Use Local Default File
        const imageMessage = ppUrl 
            ? { url: ppUrl } 
            : (fs.existsSync(DEFAULT_IMG_PATH) ? fs.readFileSync(DEFAULT_IMG_PATH) : null);
        
        // 🕒 3. TIME & DATE
        const date = new Date().toLocaleDateString('en-GB');
        const time = new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });

        // 👋 HANDLE ADD (WELCOME)
        if (action === 'add') {
            const welcomeCaption = `
╭━━━〔 𝐖𝐄𝐋𝐂𝐎𝐌𝐄 〕━━━┈
┃ 👤 *User:* @${userName}
┃ 🏠 *Group:* ${groupMeta.subject}
┃ 👥 *Member:* #${groupMeta.participants.length}
┃ 📅 *Date:* ${date}
┃ ⌚ *Time:* ${time}
╰━━━━━━━━━━━━━━━━━━┈
✨ *Hello there!* We are thrilled to have you here. 
Please verify the group rules and enjoy your stay!

_${db.settings.welcome_msg}_
            `.trim();

            if (imageMessage) {
                await sock.sendMessage(id, { image: imageMessage, caption: welcomeCaption, mentions: [user] });
            } else {
                await sock.sendMessage(id, { text: welcomeCaption, mentions: [user] });
            }

        // 👋 HANDLE REMOVE (GOODBYE)
        } else if (action === 'remove') {
            const byeCaption = `
╭━━━〔 𝐆𝐎𝐎𝐃𝐁𝐘𝐄 〕━━━┈
┃ 👤 *User:* @${userName}
┃ 🏠 *Left:* ${groupMeta.subject}
┃ 📉 *Remaining:* ${groupMeta.participants.length - 1}
╰━━━━━━━━━━━━━━━━━━┈
🥀 We are sad to see you go. Good luck on your journey!

_${db.settings.bye_msg}_
            `.trim();

            if (imageMessage) {
                await sock.sendMessage(id, { image: imageMessage, caption: byeCaption, mentions: [user] });
            } else {
                await sock.sendMessage(id, { text: byeCaption, mentions: [user] });
            }
        }
    }
}

// ============================================================
// ⚙️ MAIN LOGIC HANDLER (ALL COMMANDS & CHECKS)
// ============================================================
async function handleGroupLogic(sock, msg, text, sender, from, isOwner) {
    // Only work in Groups
    if (!from.endsWith('@g.us')) return; 

    // Load Global Settings
    let GLOBAL_SETTINGS = { tiktok: true, fb: true, spotify: true, media: true, g_welcome: true, g_games: true, g_rank: true, g_extras: true, g_playlist: true }; 
    try { GLOBAL_SETTINGS = JSON.parse(fs.readFileSync(GLOBAL_SETTINGS_FILE)); } catch(e) {}

    // Load Group DB
    let db = getGroupDB(from);
    let settings = db.settings; 
    let saveNeeded = false;      

    // Get Participant Info
    let participants = [];
    try { participants = (await sock.groupMetadata(from)).participants; } catch(e) {}

    const senderNum = sender.split('@')[0];
    const isSenderAdmin = isOwner || participants.some(p => p.id.includes(senderNum) && (p.admin === 'admin' || p.admin === 'superadmin'));
    
    const botNum = sock.user.id.split(':')[0];
    const isBotAdmin = participants.some(p => p.id.includes(botNum) && (p.admin === 'admin' || p.admin === 'superadmin'));
    
    const mentions = msg.message.extendedTextMessage?.contextInfo?.mentionedJid || [];
    
    // --- 👇 මෙන්න මෙතනට මේ කෑල්ල ඇතුළත් කරන්න ---
    let reactionEmoji = "";

    if (isOwner) {
        reactionEmoji = "👑"; // ඔයා මැසේජ් එකක් දැම්මොත්
    } else if (isSenderAdmin) {
        reactionEmoji = "👮"; // ඇඩ්මින් කෙනෙක් මැසේජ් එකක් දැම්මොත්
    } else {
        reactionEmoji = "👤"; // සාමාන්‍ය මෙම්බර් කෙනෙක් මැසේජ් එකක් දැම්මොත්
    }

    if (reactionEmoji) {
        await sock.sendMessage(from, { 
            react: { text: reactionEmoji, key: msg.key } 
        });
    }

    // ============================================================
    // 🧠 1. MATH GAME ANSWER CHECKER (PRIORITY 1)
    // ============================================================
    // This must run before commands to catch numbers
    if (ACTIVE_MATH_GAMES[from]) {
        let answer = parseInt(text.trim());
        if (!isNaN(answer) && answer === ACTIVE_MATH_GAMES[from].answer) {
            const duration = (Date.now() - ACTIVE_MATH_GAMES[from].time) / 1000;
            await sock.sendMessage(from, { text: `✅ *Correct Answer!* \n🎉 Winner: @${senderNum}\n⏱️ Time: ${duration.toFixed(1)}s`, mentions: [sender] }, { quoted: msg });
            delete ACTIVE_MATH_GAMES[from];
            return; // Stop processing further
        }
    }

    // ============================================================
    // 💤 2. AFK SYSTEM (Auto-Reply & Remove)
    // ============================================================
    // A. Check if sender was AFK -> Remove AFK
    if (db.afk_users && db.afk_users[sender]) {
        const afkTime = db.afk_users[sender].time;
        const duration = Math.floor((Date.now() - afkTime) / 1000 / 60); // minutes
        delete db.afk_users[sender];
        saveNeeded = true;
        await sock.sendMessage(from, { text: `👋 *Welcome Back* @${senderNum}!\nYou were AFK for ${duration} mins.`, mentions: [sender] }, { quoted: msg });
    }

    // B. Check if mentioned user is AFK -> Notify Sender
    if (mentions.length > 0 && db.afk_users) {
        for (let m of mentions) {
            if (db.afk_users[m]) {
                const info = db.afk_users[m];
                await sock.sendMessage(from, { text: `🤫 *Shh!* @${m.split('@')[0]} is AFK.\n📝 Reason: ${info.reason}\n🕒 Since: ${new Date(info.time).toLocaleTimeString()}`, mentions: [m] }, { quoted: msg });
            }
        }
    }

    // ============================================================
    // 🛡️ 3. SECURITY CHECKS (AUTO MODERATION)
    // ============================================================
    
    // A. Anti-Fake (Foreign Numbers)
    if (settings.antifake && !isSenderAdmin) {
        if (senderNum.startsWith('212') || senderNum.startsWith('92') || senderNum.startsWith('1')) {
            if (isBotAdmin) { 
                await sock.sendMessage(from, { text: "🚫 *Fake/Foreign Number Detected.* Banned." }); 
                await sock.groupParticipantsUpdate(from, [sender], "remove"); 
            }
            return;
        }
    }

    // B. Anti-Link (Smart Whitelist)
    if (settings.antilink && !isSenderAdmin) {
        const links = text.match(/(https?:\/\/[^\s]+)/g);
        if (links) {
            // Allowed Sites
            const whitelist = ['google.com', 'youtube.com', 'youtu.be', 'facebook.com', 'instagram.com', 'twitter.com', 'tiktok.com', 'spotify.com'];
            
            // Check if link is NOT in whitelist
            const isBadLink = links.some(link => !whitelist.some(w => link.includes(w))); 
            // Specifically block WhatsApp Group Links even if whitelisted (logic priority)
            const isGroupLink = links.some(l => l.includes('chat.whatsapp.com'));

            if (isBadLink || isGroupLink) {
                if (isBotAdmin) { 
                    await sock.sendMessage(from, { delete: msg.key }); 
                    await sock.sendMessage(from, { text: `⚠️ *Link Removed!* @${senderNum}`, mentions: [sender] });
                } else {
                    await sock.sendMessage(from, { text: `⚠️ *Links are not allowed!*` });
                }
                return;
            }
        }
    }

    // C. Anti-Ghost / Spam (Mass Mention)
    if (settings.antighost && !isSenderAdmin && mentions.length > 5) {
        if (isBotAdmin) await sock.sendMessage(from, { delete: msg.key });
        await sock.sendMessage(from, { text: `🚫 *Anti-Spam:* Do not tag so many people!` });
        return;
    }

    // D. Anti-Badword
    if (settings.antibadword && !isSenderAdmin && BAD_WORDS.length > 0) {
        if (BAD_WORDS.some(w => text.toLowerCase().includes(w.toLowerCase()))) {
            if (isBotAdmin) await sock.sendMessage(from, { delete: msg.key });
            await sock.sendMessage(from, { text: `⚠️ *Bad Word Detected!*` });
            return;
        }
    }

    // E. Anti-ViewOnce (Anti-VO)
    if (settings.antiviewonce && msg.message?.viewOnceMessageV2) {
        const vo = msg.message.viewOnceMessageV2.message;
        const type = Object.keys(vo)[0];
        const media = await sock.downloadMediaMessage(msg, 'buffer', {}, { reuploadRequest: sock.updateMediaMessage });
        
        let caption = `👁️ *Anti-ViewOnce Detected*\n👤 User: @${senderNum}`;
        if (vo[type].caption) caption += `\n📝 Caption: ${vo[type].caption}`;

        await sock.sendMessage(from, { [type === 'imageMessage' ? 'image' : 'video']: media, caption: caption, mentions: [sender] });
        return;
    }

    // ============================================================
    // 🔗 4. AUTO MEDIA DOWNLOADERS
    // ============================================================
    if (!text.startsWith('.')) {
        if (GLOBAL_SETTINGS.media) {
            // TikTok
            if (settings.autotiktok && GLOBAL_SETTINGS.tiktok && text.includes('tiktok.com')) {
                await Media.downloadTikTok(text, sock, from);
            }
            // Facebook
            if (settings.autofb && GLOBAL_SETTINGS.fb && (text.includes('facebook.com') || text.includes('fb.watch'))) {
                await Media.downloadFB(text, sock, from);
            }
            // Spotify
            if (settings.autospotify && GLOBAL_SETTINGS.spotify && (text.includes('open.spotify.com') || text.includes('spotify.link'))) {
                await Media.downloadSpotify(text, sock, from);
            }
            // Playlist (YouTube)
            if (settings.autoplaylist && GLOBAL_SETTINGS.g_playlist && text.includes('youtube.com/playlist')) {
                 await sock.sendMessage(from, { text: "🔄 *Playlist Processing...* (Check logic in media_logic.js)" });
                 // Call external playlist logic here if implemented
            }
        }
        return;
    }

    // ============================================================
    // 🚀 5. COMMAND HANDLING
    // ============================================================
    const parts = text.trim().split(' ');
    const rawCmd = parts[0].toLowerCase();
    const args = parts.slice(1);
    const argText = args.join(" ");

    // 🔥 SHORT COMMAND MAP (Shortcuts -> Full Commands)
    const cmdMap = {
        // Admin Panel
        '.admin': '.panel', 
        '.menu': '.panel',
        
        // Actions
        '.k': '.kick', 
        '.remove': '.kick',
        '.a': '.add',
        '.p': '.promote',
        '.d': '.demote',
        '.w': '.warn',
        '.mt': '.mute',
        '.umt': '.unmute',
        '.h': '.hidetag',
        '.del': '.delete',
        
        // Toggles
        '.wel': '.welcome',
        '.gm': '.games',
        '.rnk': '.rank',
        '.ex': '.extras',
        
        // Security Toggles
        '.alink': '.antilink',
        '.abw': '.antibadword',
        '.afake': '.antifake',
        '.avo': '.antiviewonce',
        
        // Auto-Down Toggles
        '.att': '.autotiktok',
        '.afb': '.autofb',
        '.asp': '.autospotify',
        
        // Utils
        '.g': '.google',
        '.s': '.sticker',
        '.afk': '.setafk',
        '.dic': '.define'
    };
    
    // Resolve Command
    const cmd = cmdMap[rawCmd] || rawCmd;

    // ---------------------------------------------------
    // 🔥 ADMIN PANEL (INBOX + IMAGE)
    // ---------------------------------------------------
    if (cmd === '.panel') {
        if (!isSenderAdmin) return sock.sendMessage(from, { text: "🚫 *Access Denied:* Admins only!" });
        
        const s = (v) => v ? '🟢' : '🔴'; // Green = On, Red = Off
        
        const menuText = `
╭━━━〔 🛡️ 𝐀𝐃𝐌𝐈𝐍 𝐏𝐀𝐍𝐄𝐋 〕━━━┈
┃ 👤 *Admin:* @${senderNum}
┃ 🏠 *Group:* ${from.split('@')[0]}
╰━━━━━━━━━━━━━━━━━━┈

⚙️ *MAIN FEATURES*
┃ .wel ${s(settings.welcome_sys)} ➠ Welcome Msg
┃ .gm  ${s(settings.games_sys)} ➠ Games (Math/Ship)
┃ .rnk ${s(settings.rank_sys)} ➠ Rank System
┃ .ex  ${s(settings.extras_sys)} ➠ Extra Tools

🔒 *SECURITY SYSTEM*
┃ .alink ${s(settings.antilink)} ➠ Anti-Link
┃ .afake ${s(settings.antifake)} ➠ Anti-Fake
┃ .avo   ${s(settings.antiviewonce)} ➠ Anti-ViewOnce
┃ .abw   ${s(settings.antibadword)} ➠ Anti-BadWord

🎵 *AUTO DOWNLOAD*
┃ .att ${s(settings.autotiktok)} ➠ TikTok
┃ .afb ${s(settings.autofb)} ➠ Facebook
┃ .asp ${s(settings.autospotify)} ➠ Spotify

⚡ *QUICK ACTIONS*
┃ .k @user  ➠ Kick User
┃ .a @user  ➠ Add User
┃ .p @user  ➠ Promote
┃ .d @user  ➠ Demote
┃ .mt / .umt ➠ Mute / Unmute
┃ .h <text> ➠ Hidetag
┃ .del      ➠ Delete Msg

📝 _Reply to this message with commands_
`;

        // Load Image
        const panelImage = fs.existsSync(DEFAULT_IMG_PATH) ? fs.readFileSync(DEFAULT_IMG_PATH) : null;

        // Send to INBOX (Private)
        if (panelImage) {
            await sock.sendMessage(sender, { image: panelImage, caption: menuText });
        } else {
            await sock.sendMessage(sender, { text: menuText });
        }

        // Notify Group
        await sock.sendMessage(from, { text: "📩 *Dashboard Sent!* Check your inbox." });
    }

    // ---------------------------------------------------
    // 🌍 PUBLIC COMMANDS
    // ---------------------------------------------------
    if (cmd === '.google') {
        if (!argText) return sock.sendMessage(from, { text: "🔎 Please type a search query." });
        await sock.sendMessage(from, { text: `
🔎 *GOOGLE SEARCH*
Query: _${argText}_

👇 Click below to view results:
https://www.google.com/search?q=${args.join("+")}
        ` });
    }

    if (cmd === '.ss') await Media.handleSong(sock, from, text);
    if (cmd === '.weather') await Media.handleWeather(sock, from, text);
    if (cmd === '.ping') await sock.sendMessage(from, { text: `Pong! ⚡` });
    
    // Sticker (Placeholder)
    if (cmd === '.sticker') {
        // Sticker Logic would go here (requires ffmpeg usually)
        await sock.sendMessage(from, { text: "♻️ *Sticker:* Reply to an image/video (Logic handled in media file)." });
    }

    // AFK Set
    if (cmd === '.setafk') {
        if (!db.afk_users) db.afk_users = {};
        db.afk_users[sender] = { reason: argText || "Busy", time: Date.now() };
        saveNeeded = true;
        await sock.sendMessage(from, { text: `💤 *AFK Enabled*\nI will notify anyone who tags you.` });
    }

    // Dictionary
    if (cmd === '.define') {
        try {
            const res = await axios.get(`https://api.dictionaryapi.dev/api/v2/entries/en/${args[0]}`);
            const def = res.data[0].meanings[0].definitions[0].definition;
            await sock.sendMessage(from, { text: `📚 *${args[0].toUpperCase()}*: ${def}` });
        } catch {
            await sock.sendMessage(from, { text: "❌ Word not found." });
        }
    }

    // ---------------------------------------------------
    // 🎮 GAMES
    // ---------------------------------------------------
    if (settings.games_sys && GLOBAL_SETTINGS.g_games !== false) {
        if (cmd === '.math') {
            const a = Math.floor(Math.random() * 50) + 1;
            const b = Math.floor(Math.random() * 50) + 1;
            ACTIVE_MATH_GAMES[from] = { answer: a + b, time: Date.now() };
            await sock.sendMessage(from, { text: `🧠 *Math Quiz*\nCalculate: ${a} + ${b} = ?` });
        }
        if (cmd === '.ship') {
            const p = Math.floor(Math.random() * 100);
            await sock.sendMessage(from, { text: `💘 *Love Match*\nMatch: ${p}%`, mentions: [sender, mentions[0] || sender] });
        }
        if (cmd === '.rank') {
             await sock.sendMessage(from, { text: `📊 *Rank:* feature coming soon! (Database needs XP logic)` });
        }
    }

    // ---------------------------------------------------
    // 👮 ADMIN ACTIONS
    // ---------------------------------------------------
    if (isSenderAdmin) {
        
        // --- 1. TOGGLE SWITCHES (ON/OFF) ---
        const toggle = async (k, n) => { 
            // If user typed 'on' -> true, 'off' -> false, else -> flip current state
            settings[k] = args[0] === 'on' ? true : (args[0] === 'off' ? false : !settings[k]); 
            saveNeeded = true; 
            await sock.sendMessage(from, { text: `${n}: ${settings[k] ? '✅ ON' : '🔴 OFF'}` }); 
        };
        
        if (cmd === '.welcome') await toggle('welcome_sys', 'Welcome Msg');
        if (cmd === '.games') await toggle('games_sys', 'Games');
        if (cmd === '.rank') await toggle('rank_sys', 'Rank System');
        if (cmd === '.extras') await toggle('extras_sys', 'Extras');
        
        if (cmd === '.antilink') await toggle('antilink', 'Anti-Link');
        if (cmd === '.antibadword') await toggle('antibadword', 'Anti-Badword');
        if (cmd === '.antifake') await toggle('antifake', 'Anti-Fake');
        if (cmd === '.antiviewonce') await toggle('antiviewonce', 'Anti-ViewOnce');
        
        if (cmd === '.autotiktok') await toggle('autotiktok', 'Auto TikTok');
        if (cmd === '.autofb') await toggle('autofb', 'Auto FB');
        if (cmd === '.autospotify') await toggle('autospotify', 'Auto Spotify');

        // --- 2. GROUP MANAGEMENT ACTIONS ---
        
        // Helper for Mass Actions
        const doAct = async (act, usrs) => {
            if (!isBotAdmin) return sock.sendMessage(from, { text: "❌ *Error:* Bot is not Admin!" });
            if (!usrs.length) return sock.sendMessage(from, { text: "⚠️ Tag someone first!" });
            
            await sock.sendMessage(from, { text: `⏳ Processing ${usrs.length} users...` });
            for (const u of usrs) { 
                try { 
                    await sock.groupParticipantsUpdate(from, [u], act); 
                    await new Promise(r=>setTimeout(r,500)); // Delay to prevent spam kick ban
                } catch(e) {
                    console.log("Action failed for " + u);
                } 
            }
            await sock.sendMessage(from, { text: "✅ Action Completed." });
        };
        
        if (cmd === '.kick') await doAct("remove", mentions);
        if (cmd === '.add') await doAct("add", mentions);
        if (cmd === '.promote') await doAct("promote", mentions);
        if (cmd === '.demote') await doAct("demote", mentions);
        
        if (cmd === '.mute') { 
            await sock.groupSettingUpdate(from, 'announcement'); 
            await sock.sendMessage(from, { text: "🔒 *Group Muted* (Only Admins can send messages)" }); 
        }
        if (cmd === '.unmute') { 
            await sock.groupSettingUpdate(from, 'not_announcement'); 
            await sock.sendMessage(from, { text: "🔓 *Group Unmuted* (Everyone can speak)" }); 
        }
        
        if (cmd === '.hidetag') {
            await sock.sendMessage(from, { text: argText || "📢 *Announcement!*", mentions: participants.map(p=>p.id) });
        }
        
        if (cmd === '.tagall') {
             let txt = `📢 *EVERYONE*\n${argText}\n\n`;
             for (let p of participants) txt += `➥ @${p.id.split('@')[0]}\n`;
             await sock.sendMessage(from, { text: txt, mentions: participants.map(p=>p.id) });
        }
        
        // Delete Message
        if (cmd === '.delete') {
            if (msg.message.extendedTextMessage?.contextInfo?.stanzaId) {
                const key = { 
                    remoteJid: from, 
                    id: msg.message.extendedTextMessage.contextInfo.stanzaId, 
                    participant: msg.message.extendedTextMessage.contextInfo.participant 
                };
                await sock.sendMessage(from, { delete: key });
            } else {
                await sock.sendMessage(from, { text: "⚠️ Reply to a message to delete it!" });
            }
        }
        
        // Custom Text Setters
        if (cmd === '.setwelcome') { 
            settings.welcome_msg = argText; saveNeeded = true; 
            await sock.sendMessage(from, { text: "✅ Welcome message updated!" }); 
        }
        if (cmd === '.setbye') { 
            settings.bye_msg = argText; saveNeeded = true; 
            await sock.sendMessage(from, { text: "✅ Goodbye message updated!" }); 
        }
        if (cmd === '.setname') { 
            await sock.groupUpdateSubject(from, argText); 
        }
        if (cmd === '.setdesc') { 
            await sock.groupUpdateDescription(from, argText); 
        }
        
        // Bad Words Management
        if (cmd === '.addbadword' && args[0]) { 
            BAD_WORDS.push(args[0]); saveBadWords(); 
            sock.sendMessage(from, { text: `✅ Added "${args[0]}" to forbidden list.` }); 
        }
        
        // Reset Group Config
        if (cmd === '.resetgroup') { 
            try { 
                fs.unlinkSync(path.join(GROUPS_DIR, `${from}.json`)); 
                sock.sendMessage(from, { text: "⚠️ Group Config Reset to Default." }); 
            } catch{} 
        }
    }

    // Save Database if changes made
    if (saveNeeded) updateGroupDB(from, db);
}

module.exports = { handleGroupLogic, handleGroupEvent };