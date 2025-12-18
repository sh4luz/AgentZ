const axios = require('axios');
const fs = require('fs');
const path = require('path');
const CONFIG = require('./config');
const Logger = require('./logger');

// Try Loading PDF Parser
let pdfParse;
try {
    pdfParse = require('pdf-parse');
} catch (e) {
    Logger.log("⚠️ PDF Parser not found. Using manual knowledge.");
}

// Memory & Knowledge Base
let chatHistory = {}; 
let rateLimit = {}; 
let KNOWLEDGE_BASE = []; 
const KNOWLEDGE_FILE = path.join(CONFIG.FILES.vectorStore, 'knowledge_data.json');
const MEMORY_LIMIT = 8; 

// Ensure Directories
if (!fs.existsSync(CONFIG.FILES.booksDir)) fs.mkdirSync(CONFIG.FILES.booksDir, { recursive: true });
if (!fs.existsSync(CONFIG.FILES.vectorStore)) fs.mkdirSync(CONFIG.FILES.vectorStore, { recursive: true });

// 🔥 SMART INGESTION
async function ingestBooks() {
    if (fs.existsSync(KNOWLEDGE_FILE)) {
        try {
            const rawData = fs.readFileSync(KNOWLEDGE_FILE);
            KNOWLEDGE_BASE = JSON.parse(rawData);
            Logger.log(`💾 System: Loaded ${KNOWLEDGE_BASE.length} knowledge chunks.`);
        } catch(e) { Logger.log("⚠️ Knowledge file error: " + e.message); }
    }
}
ingestBooks();

// 🔍 SMART SEARCH
function retrieveInfo(query) {
    if (!KNOWLEDGE_BASE.length) return "";
    const words = query.toLowerCase().split(/\s+/);
    let bestChunk = "";
    let maxScore = 0;

    for (const chunk of KNOWLEDGE_BASE) {
        let score = 0;
        const lowerChunk = chunk.toLowerCase();
        if (lowerChunk.includes(query.toLowerCase())) score += 5;
        words.forEach(w => { 
            if (w.length > 3) {
                if (lowerChunk.includes(w)) score += 2;
                if (lowerChunk.startsWith(w)) score += 1;
            }
        });
        if (score > maxScore) { maxScore = score; bestChunk = chunk; }
    }
    return maxScore > 0 ? bestChunk : "";
}

// 🛡️ FLOOD PROTECTION
function checkRateLimit(user) {
    const RATE_LIMIT_MAX = 15; 
    const RATE_LIMIT_TIME = 60000; 
    const now = Date.now();
    
    if (!rateLimit[user]) rateLimit[user] = { count: 0, timer: now };
    if (now - rateLimit[user].timer > RATE_LIMIT_TIME) {
        rateLimit[user] = { count: 1, timer: now }; 
        return true;
    }
    if (rateLimit[user].count >= RATE_LIMIT_MAX) return "⚠️ Too fast! Please wait.";
    rateLimit[user].count++;
    return true;
}

// 🤖 HUMANIZER
function humanizeReply(text) {
    const opens = ["හරි මචං,", "ඔකෙයි,", "බලන්න,", "ම්ම්,", "Ah,", "එල,"];
    const ends = ["😂", "🔥", "😅", "😉", "🤖", "✅"];
    
    if (text.startsWith("⚡EXEC") || text.length < 5) return text;
    
    let reply = text;
    if (Math.random() > 0.8) reply = `${opens[Math.floor(Math.random()*opens.length)]} ${reply}`;
    if (Math.random() > 0.8) reply = `${reply} ${ends[Math.floor(Math.random()*ends.length)]}`;
    
    return reply;
}

// ============================================================
// 🧠 MAIN SMART REPLY FUNCTION (2025 DECEMBER LIST)
// ============================================================
async function getSmartReply(text, userId) {
    const senderNum = userId ? userId.split('@')[0] : "User";
    
    const limitStatus = checkRateLimit(senderNum);
    if (limitStatus === false) return "⚠️ මචං පොඩ්ඩක් හිටපන්, AI එක Busy. (Rate Limit Hit)";
    if (typeof limitStatus === 'string') return limitStatus;

    const safeText = text.replace(/[{}<>]/g, "");
    const bookInfo = retrieveInfo(safeText);
    const contextData = bookInfo ? `\n📚 EXTRA INFO:\n"${bookInfo}"\n` : "";

    if (!chatHistory[senderNum]) chatHistory[senderNum] = [];
    chatHistory[senderNum].push(safeText);
    if (chatHistory[senderNum].length > MEMORY_LIMIT) {
        chatHistory[senderNum] = chatHistory[senderNum].slice(-MEMORY_LIMIT);
    }
    const conversationContext = chatHistory[senderNum].join(" | ");

    // 🔥🔥🔥 CUSTOM PROMPT (As requested) 🔥🔥🔥
    const prompt = `
    ROLE: You are "Agent_z Bot", a WhatsApp Assistant powered by sh4lu_z.
    PERSONALITY: Slight humor, always calm, doesn’t talk too long.
    RULE: NEVER be rude. Always sound like a real human.
    LANGUAGE: Reply in the SAME language as User (Sinhala/English).

    🛑 CRITICAL INSTRUCTION (READ FIRST):
    If the user asks for MEDIA (Song, Video), WEATHER, or STICKER, you MUST output a command string starting with "⚡EXEC:".
    DO NOT chat. DO NOT say "I will check". JUST SEND THE COMMAND.

    👇 STRICT COMMAND PATTERNS (Use these EXACTLY):
    
    1. SONG (.ss) -> Works Everywhere
       User: "Mata lelena sinduwa oni"
       You: ⚡EXEC:.ss lelena
       User: "Download Manike Mage Hithe"
       You: ⚡EXEC:.ss Manike Mage Hithe

    2. VIDEO (.sv) -> Inbox Only (Limit 5/Day)
       User: "Mata funny cat video ekak danna"
       You: ⚡EXEC:.sv funny cat

    3. WEATHER (.weather) -> MUST EXECUTE
       User: "Colombo weather eka kiyada?"
       You: ⚡EXEC:.weather Colombo

    4. STICKER (.sticker)
       User: "Meka sticker karanna" (Reply)
       You: ⚡EXEC:.sticker

    5. ADMIN HELP / GENERAL CHAT:
       Just chat normally. Be friendly.

    --- INPUT ---
    Recent Chat: ${conversationContext}
    Extra Info: ${contextData}
    User Says: "${safeText}"

    YOUR ANSWER (If it's a command request, start with ⚡EXEC:):
    `;

    const keys = CONFIG.API_KEYS || {};

    // 🚀 THE ULTIMATE 2025 API LIST (Best -> Lowest)
    const providers = [
        
        // 1. Blackbox.ai (DeepSeek-V3) - ❌ NO KEY - 🔥 BEST FOR SINHALA
        async () => {
            const res = await axios.post('https://api.blackbox.ai/api/chat', { 
                messages: [{ content: prompt, role: "user" }], 
                model: "deepseek-ai/DeepSeek-V3", max_tokens: 400
            });
            return res.data.replace(/\$@\$.*?\$@\$/g, '').trim();
        },

        // 2. Google AI Studio (Gemini 2.0 Flash) - ✔️ FREE KEY
        async () => {
            if (!keys.GEMINI) throw new Error("No Key");
            const res = await axios.post(`https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key=${keys.GEMINI}`, {
                contents: [{ parts: [{ text: prompt }] }]
            });
            return res.data.candidates[0].content.parts[0].text;
        },

        // 3. Pollinations AI - ❌ NO KEY - 🚀 FAST
        async () => (await axios.get(`https://text.pollinations.ai/${encodeURIComponent(prompt)}?model=openai`)).data,

        // 4. Groq (Llama-3 Lightning) - ✔️ FREE KEY
        async () => {
            if (!keys.GROQ) throw new Error("No Key");
            const res = await axios.post('https://api.groq.com/openai/v1/chat/completions', {
                model: "llama3-8b-8192", messages: [{ role: "user", content: prompt }]
            }, { headers: { Authorization: `Bearer ${keys.GROQ}` } });
            return res.data.choices[0].message.content;
        },

        // 5. Yasiya Free AI (Sri Lankan) - ❌ NO KEY
        async () => (await axios.get(`https://api.dark-yasiya-api.site/ai/chatgpt?text=${encodeURIComponent(prompt)}`)).data.result,

        // 6. DeepSeek Free Mirror (XiaoAI) - ❌ NO KEY
        async () => {
            const res = await axios.post('https://api.deepseek.xiaoaiapi.com/v1/chat/completions', {
                messages: [{ role: "user", content: prompt }]
            });
            return res.data.choices[0].message.content;
        },

        // 7. DuckDuckGo Chat (Proxy) - ❌ NO KEY
        async () => (await axios.get(`https://ddg-api.herokuapp.com/chat?q=${encodeURIComponent(prompt)}`)).data.response,

        // 8. Naga API - ✔️ FREE KEY (Optional, usually works without)
        async () => (await axios.get(`https://naga-apis.vercel.app/api/ai?model=gpt&q=${encodeURIComponent(prompt)}`)).data.response,

        // 9. BK9 Gemini (Reliable Backup) - ❌ NO KEY
        async () => {
            const res = await axios.get(`https://bk9.fun/ai/gemini?q=${encodeURIComponent(prompt)}`);
            if (res.data.status && res.data.BK9) return res.data.BK9;
            throw new Error("BK9 Fail");
        },

        // 10. Together.ai - ✔️ FREE KEY
        async () => {
            if (!keys.TOGETHER) throw new Error("No Key");
            const res = await axios.post('https://api.together.xyz/v1/chat/completions', {
                model: "meta-llama/Llama-3-8b-chat-hf", messages: [{ role: "user", content: prompt }]
            }, { headers: { Authorization: `Bearer ${keys.TOGETHER}` } });
            return res.data.choices[0].message.content;
        },

        // 11. Mistral-7B Free - ❌ NO KEY
        async () => {
            const res = await axios.post('https://mistral.freeapi.app/chat', { message: prompt });
            return res.data.reply;
        },

        // 12. Llama-3.1 Free Mirrors - ❌ NO KEY
        async () => {
            const res = await axios.post('https://free.llama-api.com/v1/chat', { message: prompt });
            return res.data.response;
        },

        // 13. HuggingFace Inference - ✔️ FREE KEY
        async () => {
            if (!keys.HUGGINGFACE) throw new Error("No Key");
            const res = await axios.post('https://api-inference.huggingface.co/models/google/gemma-7b', 
                { inputs: prompt }, { headers: { Authorization: `Bearer ${keys.HUGGINGFACE}` } }
            );
            return res.data[0].generated_text;
        },

        // 14. Acytoo Free AI - ❌ NO KEY
        async () => {
            const res = await axios.post('https://api.acytoo.com/api/ai', { prompt: prompt });
            return res.data.response;
        },

        // 15. OpenRouter Free Models - ✔️ FREE KEY
        async () => {
            if (!keys.OPENROUTER) throw new Error("No Key");
            const res = await axios.post('https://openrouter.ai/api/v1/chat/completions', {
                model: "mistralai/mistral-7b-instruct:free", messages: [{ role: "user", content: prompt }]
            }, { headers: { Authorization: `Bearer ${keys.OPENROUTER}` } });
            return res.data.choices[0].message.content;
        },

        // 16. Gemma Free Mirrors - ❌ NO KEY
        async () => (await axios.get(`https://free-gemma-api.vercel.app/api?q=${encodeURIComponent(prompt)}`)).data.reply,

        // 17. OctoAI - ✔️ FREE KEY
        async () => {
            const res = await axios.post('https://text.octoai.run/v1/chat/completions', { messages: [{role: "user", content: prompt}] });
            return res.data.choices[0].message.content;
        },

        // 18. Reka AI - ✔️ FREE KEY
        async () => {
            if (!keys.REKA) throw new Error("No Key");
            const res = await axios.post('https://api.reka.ai/v1/chat/completions', { messages: [{role: "user", content: prompt}] }, { headers: {Authorization: `Bearer ${keys.REKA}`} });
            return res.data.choices[0].message.content;
        },

        // 19. Perplexity Online (Unofficial) - ❌ NO KEY
        async () => (await axios.get(`https://pplx-api.freebuffer.workers.dev?q=${encodeURIComponent(prompt)}`)).data.response,

        // 20. OpenHermes (Unofficial) - ❌ NO KEY
        async () => (await axios.get(`https://hermes.ngrok.io/api/chat?q=${encodeURIComponent(prompt)}`)).data.reply,

        // 21. Widipe (Backup)
        async () => (await axios.get(`https://api.widipe.com.pl/ai/gpt?text=${encodeURIComponent(prompt)}`)).data.result
    ];

    for (let i = 0; i < providers.length; i++) {
        try {
            const reply = await providers[i]();
            
            // 🛑 Quality Filter
            if (!reply || reply.length < 2) continue;
            if (typeof reply !== 'string') continue;
            if (reply.includes("Unauthorized") || reply.includes("Rate limit") || reply.includes("Error")) continue;

            if (reply.length > 1) {
                Logger.log(`🤖 AI Success (Provider ${i+1}): ${reply.substring(0, 50)}...`);
                return humanizeReply(String(reply).replace(/^"|"$/g, '').trim());
            }
        } catch (e) {
            // console.log(`Provider ${i+1} Failed`);
        }
    }

    return "Server busy machan, try again later 😅";
}

async function handleAssistantRequest(sock, from, text) {
    const reply = await getSmartReply(text, from);
    if (!reply.startsWith("⚡EXEC:")) {
        await new Promise(r => setTimeout(r, 600 + Math.random()*500));
    }
    await sock.sendMessage(from, { text: reply });
}

module.exports = { getSmartReply, handleAssistantRequest, reloadKnowledge: ingestBooks };