const cron = require('node-cron');
const { MongoClient } = require('mongodb'); // මේක උඩින්ම දාන්න
const fs = require('fs');
const path = require('path'); // 🔥 FIX: Added path module
const CONFIG = require('./config');
const Logger = require('./logger');
const moment = require('moment-timezone');
 

let cachedBirthdays = [];
const WISHED_FILE = './database/wished_log.json';

async function loadBirthdays() {
    const client = new MongoClient(CONFIG.MONGO_URI);
    try {
        await client.connect();
        const db = client.db("BotDB");
        const collection = db.collection("Birthdays");
        cachedBirthdays = await collection.find({}).toArray();
        Logger.log(`🎂 Database එකෙන් contacts ${cachedBirthdays.length} ක් ලෝඩ් වුණා.`);
    } catch (e) { 
        Logger.log("Database Load Error: " + e.message); 
    } finally {
        await client.close();
    }
}

function hasWishedToday(number) {
    try {
        if (!fs.existsSync(WISHED_FILE)) return false;
        const log = JSON.parse(fs.readFileSync(WISHED_FILE));
        const todayDate = moment().tz("Asia/Colombo").format('YYYY-MM-DD');
        return log[todayDate] && log[todayDate].includes(number);
    } catch (e) { return false; }
}

function markAsWished(number) {
    try {
        let log = {};
        if (fs.existsSync(WISHED_FILE)) log = JSON.parse(fs.readFileSync(WISHED_FILE));
        const todayDate = moment().tz("Asia/Colombo").format('YYYY-MM-DD');
        Object.keys(log).forEach(date => { if (date !== todayDate) delete log[date]; });
        if (!log[todayDate]) log[todayDate] = [];
        if (!log[todayDate].includes(number)) {
            log[todayDate].push(number);
            fs.writeFileSync(WISHED_FILE, JSON.stringify(log));
        }
    } catch (e) { }
}

const cleanNum = (num) => {
    if (!num) return "";
    let cleaned = String(num).replace(/[^0-9]/g, "");
    if (cleaned.length === 10 && cleaned.startsWith('0')) cleaned = '94' + cleaned.substring(1);
    if (cleaned.length === 9 && cleaned.startsWith('7')) cleaned = '94' + cleaned;
    return cleaned;
};

function excelDateToJSDate(serial) {
   const utc_days  = Math.floor(serial - 25569);
   const utc_value = utc_days * 86400;                                        
   return new Date(utc_value * 1000);
}

async function runBirthdayWisher(sock) {
    loadBirthdays();
    const now = moment().tz("Asia/Colombo");
    const cMonth = now.month() + 1; 
    const cDay = now.date(); 
    
    Logger.log(`🎂 Checking for: ${cMonth}/${cDay}`);

    for (const p of cachedBirthdays) {
        try {
            let rawNum = p.Number || p.number || "";
            let finalNum = cleanNum(rawNum);
            if (!finalNum) continue;

            if (hasWishedToday(finalNum)) continue;

            let bMonth = 0;
            let bDay = 0;

            if (typeof p.birthday === 'string') {
                const parts = p.birthday.split(/[/-]/);
                if(parts.length >= 2) { bMonth = parseInt(parts[0]); bDay = parseInt(parts[1]); }
            } else if (typeof p.birthday === 'number') {
                let d = excelDateToJSDate(p.birthday);
                bMonth = d.getUTCMonth() + 1;
                bDay = d.getUTCDate();
            }

            if (bMonth === cMonth && bDay === cDay) {
                let image;
                const imgFolder = './database/birthday_images';
                if (fs.existsSync(imgFolder)) {
                    const files = fs.readdirSync(imgFolder);
                    const validImages = files.filter(file => /\.(jpg|jpeg|png)$/i.test(file));
                    if (validImages.length > 0) {
                        const randomFile = validImages[Math.floor(Math.random() * validImages.length)];
                        image = fs.readFileSync(path.join(imgFolder, randomFile));
                    }
                }
                if (!image) image = { url: "https://raw.githubusercontent.com/Guru322/api/main/bot/hbd.jpg" };

                await sock.sendMessage(finalNum + "@s.whatsapp.net", { 
                    image: image, 
                    caption: `🎂 Happy Birthday ${p.Name} ! 🍰❤️\nstay happy and take care always 🎉\n\n${CONFIG.FOOTER}` 
                });
                
                if(CONFIG.BIRTHDAY_ADMIN_NUMBER) {
                    const adminJid = cleanNum(CONFIG.BIRTHDAY_ADMIN_NUMBER) + "@s.whatsapp.net";
                    await sock.sendMessage(adminJid, { text: `🎂 *WISHED:* ${p.Name} (${finalNum})` });
                }
                Logger.log(`✅ Wished: ${p.Name}`);
                markAsWished(finalNum);
            }
        } catch (e) { Logger.log(`❌ Birthday Error: ${e.message}`); }
    }
}

async function addBirthday(sock, arg, from) {
    if(!arg) return sock.sendMessage(from, {text: "❌ Format: Name | Number (| Date)"});
    const parts = arg.split('|');
    if(parts.length < 2) return sock.sendMessage(from, {text: "❌ Need at least Name & Number"});
    
    const name = parts[0].trim();
    const num = cleanNum(parts[1].trim());
    const bday = (parts[2] && parts[2].trim()) ? parts[2].trim() : "N/A";

    if (num.length < 9) return sock.sendMessage(from, { text: "❌ Invalid Phone Number." });
    
    const existingIndex = cachedBirthdays.findIndex(p => cleanNum(p.Number) === num);
    let msg = "";
    if(existingIndex > -1) {
        cachedBirthdays[existingIndex].Name = name;
        if(bday !== "N/A") cachedBirthdays[existingIndex].birthday = bday;
        msg = "✅ Updated!";
    } else {
        cachedBirthdays.push({ "Name": name, "Number": num, "birthday": bday });
        msg = "✅ Added!";
    }

    if(safeWriteExcel(cachedBirthdays)) {
        await sock.sendMessage(from, { text: `${msg}\n👤 ${name}\n📞 ${num}\n🎂 ${bday}` });
    } else {
        await sock.sendMessage(from, { text: "❌ Failed! Is Excel file open?" });
    }
}

function safeWriteExcel(data) {
    try {
        let wb = XLSX.utils.book_new();
        const newSheet = XLSX.utils.json_to_sheet(data);
        XLSX.utils.book_append_sheet(wb, newSheet, "Sheet1");
        XLSX.writeFile(wb, CONFIG.FILES.birthdays);
        return true;
    } catch (e) { return false; }
}

async function removeBirthday(sock, arg, from) {
    if(!arg) return sock.sendMessage(from, { text: "❌ Format: .cmd remove <Number>" });
    const targetNum = cleanNum(arg); 
    const initialLength = cachedBirthdays.length;
    cachedBirthdays = cachedBirthdays.filter(p => cleanNum(p.Number) !== targetNum);
    if (cachedBirthdays.length < initialLength) {
        if(safeWriteExcel(cachedBirthdays)) await sock.sendMessage(from, { text: `✅ Removed: ${targetNum}` });
    } else {
        await sock.sendMessage(from, { text: "❌ Number not found." });
    }
}

async function listBirthdays(sock, from) {
    if (cachedBirthdays.length === 0) return sock.sendMessage(from, { text: "📂 List is empty." });
    let msg = "🎂 *CONTACT LIST* 🎂\n\n";
    cachedBirthdays.forEach((p, i) => { 
        let d = p.birthday;
        if(typeof d === 'number') {
             let dateObj = excelDateToJSDate(d);
             d = `${dateObj.getUTCMonth()+1}/${dateObj.getUTCDate()}`;
        }
        msg += `${i+1}. ${p.Name} (${d || "N/A"})\n`; 
    });
    await sock.sendMessage(from, { text: msg });
}

// Find Command
async function findUser(sock, arg, from) {
    if(!arg) return sock.sendMessage(from, { text: "❌ Type number." });
    const target = cleanNum(arg);
    const found = cachedBirthdays.find(p => cleanNum(p.Number).includes(target));
    if(found) {
         let d = found.birthday;
         if(typeof d === 'number') {
             let dateObj = excelDateToJSDate(d);
             d = `${dateObj.getUTCMonth()+1}/${dateObj.getUTCDate()}`;
         }
         sock.sendMessage(from, { text: `🔍 Found:\nName: ${found.Name}\nNum: ${found.Number}\nBday: ${d}` });
    } else sock.sendMessage(from, { text: "❌ Not found." });
}

module.exports = { loadBirthdays, addBirthday, removeBirthday, listBirthdays, runBirthdayWisher, findUser };