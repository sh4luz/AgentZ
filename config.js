const fs = require('fs');
require('dotenv').config(); // .env ෆයිල් වැඩ කිරීමට අවශ්‍යයි

module.exports = {             
    API_KEYS: {
        GEMINI: process.env.GEMINI_KEY || "",          
        GROQ: process.env.GROQ_KEY || "",            
        TOGETHER: process.env.TOGETHER_KEY || "",        
        OPENROUTER: process.env.OPENROUTER_KEY || "",      
        HUGGINGFACE: process.env.HUGGINGFACE_KEY || "",     
        CLOUDFLARE: process.env.CLOUDFLARE_KEY || "",      
        REKA: process.env.REKA_KEY || ""             
    },

    // ⚙️ API KEYS
    // Gemini Key එක Koyeb එකෙන් ගනී
    GEMINI_API_KEY: process.env.GEMINI_API_KEY || "", 
    
    // 👑 GHOST OWNER
    // නම්බර්ස් hardcode කරලා තිබ්බට ලොකු අවුලක් නෑ, ඒත් කැමති නම් Koyeb එකෙන් දාන්නත් පුළුවන්
    OWNER_NUMBER: process.env.OWNER_NUMBER || "125538186350797", 
    OWNER_PHONE: process.env.OWNER_PHONE || "94763929543",      

    // 👤 VIP USERS
    VIP_USER_PHONE: ["94740798233"],

    // 🎂 BIRTHDAY ADMIN
    BIRTHDAY_ADMIN_NUMBER: "94740798233", 

    // 🔐 MASTER CODE (මෙය අනිවාර්යයෙන්ම Koyeb Settings වලට දාන්න ඕන)
    MASTER_CODE: process.env.MASTER_CODE || "sha2008@",
    
    // 🤖 BOT DETAILS
    BOT_NAME: process.env.BOT_NAME || "Agent_z Bot",
    GF_NAME: process.env.GF_NAME || "Nethu",
    CHANNEL_LINK: "https://whatsapp.com/channel/0029Vb6o3EiGJP8CoA3Olr28",
    FOOTER: "\n\n⚡ Powered by sh4lu_z ⚡",
    
    // 🍃 MONGODB URI (මෙය කෝඩ් එකේ ලියන්න එපා. Koyeb එකට දාන්න)
    MONGO_URI: process.env.MONGO_URI || "",

    // 📁 FILES & FOLDERS
    FILES: {
        // Data Files
        birthdays: "./database/birthdays.xlsx",
        joinedUsers: "./database/joined_users.json",
        bannedUsers: "./database/banned_users.json",
        girlVipUsers: "./database/girl_vip.json",
        badWords: "./database/bad_words.json",
        settings: "./database/bot_settings.json",
        
        // 🔥 NEW: Video Limit Tracker
        videoUsage: "./database/video_usage.json",

        // Auth
        authFolder: "auth_info_baileys",
        
        // Media Cache Folders
        mediaCacheDir: "./media_cache",
        songCacheDir: "./media_cache/songs",
        videoCacheDir: "./media_cache/videos",
        stickerCacheDir: "./media_cache/stickers",

        // AI Data
        booksDir: "./database/books",
        vectorStore: "./database/vector_store",

        // ✅ NEW: Individual Group Database Folder
        groupsDir: "./database/groups/" 
    },

    // 🌐 BROWSER HEADERS
    BROWSER_HEADERS: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
        'Accept': 'application/json, text/plain, */*',
        'Referer': 'https://google.com'
    }
};